import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { AuthError, readJsonBody } from "@/lib/auth/guards";
import { issueAuthToken } from "@/lib/auth/tokens";
import { getAppBaseUrl, isSmtpConfigured, sendMail } from "@/lib/email/mailer";
import { buildPasswordResetMessage } from "@/lib/email/templates";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = checkRateLimit(`forgot-ip:${ip}`, 8, 15 * 60_000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many requests. Please wait a few minutes and try again." },
        { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSec) } },
      );
    }

    if (process.env.NODE_ENV === "production" && !isSmtpConfigured()) {
      return NextResponse.json(
        {
          code: "SMTP_NOT_CONFIGURED",
          error:
            "Password recovery email is not configured on this server yet. Please contact your teacher or administrator to reset your password.",
        },
        { status: 503 },
      );
    }

    const body = await readJsonBody(request);
    const parsed = ForgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { code: "INVALID_EMAIL", error: parsed.error.issues[0]?.message ?? "Invalid email address" },
        { status: 400 },
      );
    }

    const email = parsed.data.email;
    const emailLimit = checkRateLimit(`forgot-email:${email}`, 4, 15 * 60_000);
    if (!emailLimit.allowed) {
      // Return generic success to avoid leaking whether the account exists
      return NextResponse.json({ ok: true });
    }

    await ensureSqlitePragmas();
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, isActive: true },
    });

    if (user && user.isActive) {
      const [{ token }, settings, { locale }] = await Promise.all([
        issueAuthToken(user.id, "PASSWORD_RESET"),
        getSiteSettings(),
        getServerMessages(),
      ]);
      const resetUrl = `${getAppBaseUrl(request)}/reset-password?token=${encodeURIComponent(token)}`;
      const msg = buildPasswordResetMessage({
        brandName: settings.brandName,
        primaryColor: settings.primaryColor,
        locale,
        recipientName: user.name,
        resetUrl,
        customTemplatesJson: settings.emailTemplatesJson,
      });
      try {
        await sendMail({ to: user.email, ...msg });
      } catch (mailErr) {
        console.error("[Forgot Password Mail Error]", mailErr);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { code: err.code ?? "INVALID_BODY", error: err.message },
        { status: err.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error("[Forgot Password Error]", err);
    return NextResponse.json(
      { code: "FORGOT_SERVER_ERROR", error: "Unable to process request right now." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
