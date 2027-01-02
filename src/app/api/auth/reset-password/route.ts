import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { AuthError, readJsonBody } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { findActiveAuthToken } from "@/lib/auth/tokens";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const ResetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Reset link is invalid or expired."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`reset-pw:${ip}`, 10, 15 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many reset attempts. Please wait and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const body = await readJsonBody(request);
    const parsed = ResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { code: "INVALID_RESET_DETAILS", error: parsed.error.issues[0]?.message ?? "Invalid password reset details" },
        { status: 400 },
      );
    }

    await ensureSqlitePragmas();
    const tokenRow = await findActiveAuthToken(parsed.data.token, "PASSWORD_RESET");
    if (!tokenRow || !tokenRow.user.isActive) {
      return NextResponse.json(
        { code: "RESET_TOKEN_INVALID", error: "This password reset link is invalid or has expired. Please request a new one." },
        { status: 400 },
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const now = new Date();

    const applied = await prisma.$transaction(async (tx) => {
      const claim = await tx.authToken.updateMany({
        where: { id: tokenRow.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claim.count === 0) return false;

      await tx.user.update({
        where: { id: tokenRow.userId },
        data: {
          passwordHash,
          ...(tokenRow.user.emailVerifiedAt ? {} : { emailVerifiedAt: now }),
        },
      });
      // Revoke all remaining unused AuthTokens (e.g., pending EMAIL_VERIFY / PASSWORD_RESET links)
      await tx.authToken.updateMany({
        where: { userId: tokenRow.userId, usedAt: null },
        data: { usedAt: now },
      });
      // Revoke all active sessions on password recovery
      await tx.session.deleteMany({ where: { userId: tokenRow.userId } });
      return true;
    });

    if (!applied) {
      return NextResponse.json(
        { code: "RESET_TOKEN_USED", error: "This password reset link has already been used." },
        { status: 400 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { code: err.code ?? "INVALID_BODY", error: err.message },
        { status: err.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error("[Reset Password Error]", err);
    return NextResponse.json(
      { code: "RESET_SERVER_ERROR", error: "Unable to reset password right now." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
