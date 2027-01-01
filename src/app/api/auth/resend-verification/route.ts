import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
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

    const body = await request.json().catch(() => ({}));
    const parsed = ResendSchema.safeParse(body);

    await ensureSqlitePragmas();
    const sessionUser = await getCurrentUser();

    let target: { id: string; name: string; email: string; isActive: boolean; emailVerifiedAt: Date | null } | null =
      null;

    if (sessionUser) {
      target = await prisma.user.findUnique({
        where: { id: sessionUser.id },
        select: { id: true, name: true, email: true, isActive: true, emailVerifiedAt: true },
      });
    } else if (parsed.success && parsed.data.email) {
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

    const [{ token, code }, settings, { locale }] = await Promise.all([
      issueAuthToken(target.id, "EMAIL_VERIFY"),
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

    await sendMail({ to: target.email, ...msg });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[Resend Verification Error]", err);
    return NextResponse.json(
      { code: "RESEND_SERVER_ERROR", error: "Unable to send verification email right now." },
      { status: 500 },
    );
  }
}
