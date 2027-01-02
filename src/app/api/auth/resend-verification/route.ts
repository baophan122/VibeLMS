import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { AuthError, readOptionalJsonBody } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getTokenResendCooldownSec, issueAuthToken } from "@/lib/auth/tokens";
import { getAppBaseUrl, isSmtpConfigured, sendMail } from "@/lib/email/mailer";
import { buildVerifyEmailMessage } from "@/lib/email/templates";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const ResendSchema = z.object({
  email: z.string().trim().email().toLowerCase().optional(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`resend-verify:${ip}`, 8, 15 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many requests. Please wait before requesting another email." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    if (process.env.NODE_ENV === "production" && !isSmtpConfigured()) {
      return NextResponse.json(
        { code: "SMTP_NOT_CONFIGURED", error: "Email delivery is not configured on this server yet." },
        { status: 503 },
      );
    }

    const body = await readOptionalJsonBody(request);
    const parsed = ResendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { code: "INVALID_EMAIL", error: parsed.error.issues[0]?.message ?? "Invalid email address" },
        { status: 400 },
      );
    }

    await ensureSqlitePragmas();
    const sessionUser = await getCurrentUser();

    if (!sessionUser && !parsed.data.email) {
      return NextResponse.json(
        { code: "INVALID_EMAIL", error: "Please enter a valid email address." },
        { status: 400 },
      );
    }

    let target: { id: string; name: string; email: string; isActive: boolean; emailVerifiedAt: Date | null } | null =
      null;

    if (sessionUser) {
      target = await prisma.user.findUnique({
        where: { id: sessionUser.id },
        select: { id: true, name: true, email: true, isActive: true, emailVerifiedAt: true },
      });
    } else if (parsed.data.email) {
      const emailLimit = checkRateLimit(
        `resend-verify-email:${parsed.data.email}`,
        3,
        15 * 60_000,
      );
      if (!emailLimit.allowed) {
        return NextResponse.json({ ok: true });
      }
      target = await prisma.user.findUnique({
        where: { email: parsed.data.email },
        select: { id: true, name: true, email: true, isActive: true, emailVerifiedAt: true },
      });
    }

    if (!target || !target.isActive) {
      // Avoid enumerating unregistered or inactive accounts when unauthenticated
      return NextResponse.json({ ok: true });
    }

    if (target.emailVerifiedAt) {
      if (!sessionUser) {
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json({ ok: true, alreadyVerified: true });
    }

    const cooldown = await getTokenResendCooldownSec(target.id, "EMAIL_VERIFY");
    if (cooldown > 0) {
      if (!sessionUser) {
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json(
        {
          code: "RESEND_COOLDOWN",
          error: `Please wait ${cooldown}s before requesting another verification email.`,
          retryAfterSec: cooldown,
        },
        { status: 429, headers: { "Retry-After": String(cooldown) } },
      );
    }

    const [{ id: issuedTokenId, token, code }, settings, { locale }] = await Promise.all([
      issueAuthToken(target.id, "EMAIL_VERIFY", { invalidatePrior: false }),
      getSiteSettings(),
      getServerMessages(),
    ]);
    const verifyUrl = `${getAppBaseUrl(request)}/verify-email?token=${encodeURIComponent(token)}`;
    const msg = buildVerifyEmailMessage({
      brandName: settings.brandName,
      primaryColor: settings.primaryColor,
      locale,
      recipientName: target.name,
      verifyUrl,
      code: code ?? "000000",
      customTemplatesJson: settings.emailTemplatesJson,
    });

    try {
      await sendMail({ to: target.email, ...msg });
    } catch (mailErr) {
      await prisma.authToken.deleteMany({ where: { id: issuedTokenId } }).catch(() => undefined);
      console.error("[Resend Verification Mail Error]", mailErr);
      if (!sessionUser) {
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json(
        { code: "MAIL_DELIVERY_FAILED", error: "Unable to send verification email right now. Please try again." },
        { status: 502, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    await prisma.authToken
      .updateMany({
        where: {
          userId: target.id,
          type: "EMAIL_VERIFY",
          usedAt: null,
          id: { not: issuedTokenId },
        },
        data: { usedAt: new Date() },
      })
      .catch(() => undefined);

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { code: err.code ?? "INVALID_BODY", error: err.message },
        { status: err.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error("[Resend Verification Error]", err);
    return NextResponse.json(
      { code: "RESEND_SERVER_ERROR", error: "Unable to send verification email right now." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
