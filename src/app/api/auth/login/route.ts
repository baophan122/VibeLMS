import { NextResponse } from "next/server";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { LoginSchema } from "@/lib/schemas";
import { AuthError, readJsonBody } from "@/lib/auth/guards";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { isSmtpConfigured } from "@/lib/email/mailer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

// Constant-time bcrypt dummy hash (cost 12) so unknown emails match valid-user timing.
const DUMMY_PASSWORD_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKcEeO1u2t0tW8G9mJ3F8qJ9L7V3qP2rS8tW.";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`login:${ip}`, 15, 15 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many login attempts. Please wait and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    await ensureSqlitePragmas();
    const body = await readJsonBody(request);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ code: "INVALID_BODY", error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { code: "INVALID_CREDENTIALS", error: parsed.error.issues[0]?.message ?? "Invalid credentials" },
        { status: 400 },
      );
    }

    const emailLimit = checkRateLimit(`login-email:${parsed.data.email}`, 10, 15 * 60_000);
    if (!emailLimit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many login attempts. Please wait and try again." },
        { status: 429, headers: { "Retry-After": String(emailLimit.retryAfterSec) } },
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatarColor: true,
        isActive: true,
        emailVerifiedAt: true,
        passwordHash: true,
      },
    });

    if (!user || !user.isActive) {
      await verifyPassword(parsed.data.password, DUMMY_PASSWORD_HASH).catch(() => false);
      return NextResponse.json({ code: "INVALID_CREDENTIALS", error: "Invalid email or password" }, { status: 401 });
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      return NextResponse.json({ code: "INVALID_CREDENTIALS", error: "Invalid email or password" }, { status: 401 });
    }

    if (user.role === "STUDENT" && !user.emailVerifiedAt && isSmtpConfigured()) {
      const settings = await getSiteSettings();
      if (settings.emailVerificationMode === "strict") {
        return NextResponse.json(
          {
            code: "EMAIL_NOT_VERIFIED",
            email: user.email,
            error: "Please verify your email address before signing in.",
          },
          { status: 403 },
        );
      }
    }

    const { token, expiresAt } = await createSession(user.id);
    await Promise.all([
      setSessionCookie(token, expiresAt),
      prisma.user.update({
        where: { id: user.id },
        data: { lastSeenAt: new Date() },
      }),
    ]);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatarColor: user.avatarColor,
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { code: err.code ?? "INVALID_BODY", error: err.message },
        { status: err.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error("[Login Error]", err);
    return NextResponse.json(
      { code: "LOGIN_SERVER_ERROR", error: "Unable to sign in right now" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
