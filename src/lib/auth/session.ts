import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { getSessionTtlDays, isCookieSecure } from "@/lib/env";
import { isSmtpConfigured } from "@/lib/email/mailer";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const SESSION_COOKIE_NAME = "vibelms_session";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "TEACHER" | "STUDENT";
  avatarColor: string;
  avatarFileId: string | null;
  emailVerifiedAt: string | null;
  isActive: boolean;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  await ensureSqlitePragmas();
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const ttlMs = getSessionTtlDays() * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  await prisma.session.create({
    data: { tokenHash, userId, expiresAt },
  });

  return { token, expiresAt };
}

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(),
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(),
    path: "/",
    maxAge: 0,
  });
}

export async function deleteSessionByToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await prisma.session.deleteMany({ where: { tokenHash } });
}

export async function cleanupExpiredSessions(): Promise<number> {
  try {
    const res = await prisma.session.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    return res.count;
  } catch {
    return 0;
  }
}

export const getCurrentUser = cache(async function getCurrentUser(): Promise<SessionUser | null> {
  await ensureSqlitePragmas();
  const store = await cookies();
  const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          avatarColor: true,
          avatarFileId: true,
          emailVerifiedAt: true,
          isActive: true,
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now() || !session.user.isActive) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    return null;
  }

  return {
    ...session.user,
    role: session.user.role as SessionUser["role"],
    emailVerifiedAt: session.user.emailVerifiedAt
      ? session.user.emailVerifiedAt.toISOString()
      : null,
  };
});

/**
 * Returns true if the given authenticated user is blocked by strict email verification
 * (unverified STUDENT while SMTP is configured and Admin selected `emailVerificationMode === "strict"`).
 */
export async function requiresStrictEmailVerification(user: SessionUser): Promise<boolean> {
  if (user.role !== "STUDENT" || user.emailVerifiedAt) return false;
  if (!isSmtpConfigured()) return false;
  const settings = await getSiteSettings();
  return settings.emailVerificationMode === "strict";
}

export function isStrictEmailVerificationExemptPath(pathname: string): boolean {
  return pathname.startsWith("/api/auth/") || pathname === "/api/health";
}
