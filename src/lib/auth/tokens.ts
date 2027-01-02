import crypto from "node:crypto";
import { prisma } from "@/lib/db";

export type AuthTokenType = "EMAIL_VERIFY" | "PASSWORD_RESET";

export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (256-bit link token)
export const EMAIL_VERIFY_CODE_TTL_MS = 30 * 60 * 1000; // 30 minutes (6-digit code)
export const MAX_VERIFY_CODE_ATTEMPTS = 5;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds

export function hashAuthSecret(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function generateRawToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function generateSixDigitCode(): string {
  const num = crypto.randomInt(0, 1_000_000);
  return String(num).padStart(6, "0");
}

export function normalizeSixDigitCode(input: string): string {
  return input.replace(/\D/g, "").slice(0, 6);
}

/**
 * Creates a fresh auth token for this user, invalidating prior unused tokens of
 * the same type by default (pass `invalidatePrior: false` to defer invalidation
 * until email delivery succeeds).
 */
export async function issueAuthToken(
  userId: string,
  type: AuthTokenType,
  options?: { invalidatePrior?: boolean },
): Promise<{
  id: string;
  token: string;
  code: string | null;
  expiresAt: Date;
}> {
  const invalidatePrior = options?.invalidatePrior ?? true;
  const rawToken = generateRawToken();
  const rawCode = type === "EMAIL_VERIFY" ? generateSixDigitCode() : null;
  const ttlMs = type === "EMAIL_VERIFY" ? EMAIL_VERIFY_TTL_MS : PASSWORD_RESET_TTL_MS;
  const expiresAt = new Date(Date.now() + ttlMs);

  const tokenHash = hashAuthSecret(rawToken);
  const codeHash = rawCode ? hashAuthSecret(`${userId}:${rawCode}`) : null;

  const created = await prisma.$transaction(async (tx) => {
    if (invalidatePrior) {
      await tx.authToken.updateMany({
        where: { userId, type, usedAt: null },
        data: { usedAt: new Date() },
      });
    }
    return tx.authToken.create({
      data: {
        userId,
        type,
        tokenHash,
        codeHash,
        expiresAt,
      },
      select: { id: true },
    });
  });

  return { id: created.id, token: rawToken, code: rawCode, expiresAt };
}

/**
 * Returns remaining cooldown seconds if an unused token of this type was issued recently.
 */
export async function getTokenResendCooldownSec(
  userId: string,
  type: AuthTokenType,
): Promise<number> {
  const latest = await prisma.authToken.findFirst({
    where: { userId, type },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (!latest) return 0;
  const elapsed = Date.now() - latest.createdAt.getTime();
  if (elapsed >= RESEND_COOLDOWN_MS) return 0;
  return Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
}

/**
 * Finds an active (unused, unexpired) AuthToken by raw token string.
 */
export async function findActiveAuthToken(rawToken: string, type: AuthTokenType) {
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length < 16) return null;
  const tokenHash = hashAuthSecret(trimmed);
  const row = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: { id: true, email: true, name: true, isActive: true, emailVerifiedAt: true },
      },
    },
  });
  if (!row || row.type !== type || row.usedAt || row.expiresAt.getTime() <= Date.now()) {
    return null;
  }
  return row;
}

/**
 * Checks whether a raw EMAIL_VERIFY link token was already consumed for a user
 * whose email is now verified (and the token itself has not expired).
 * Used to give an idempotent "already verified" UX when a link is opened in two tabs
 * without minting a new session from a previously used token.
 */
export async function findUsedVerifiedEmailToken(rawToken: string) {
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length < 16) return null;
  const tokenHash = hashAuthSecret(trimmed);
  const row = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: { id: true, email: true, isActive: true, emailVerifiedAt: true },
      },
    },
  });
  if (
    !row ||
    row.type !== "EMAIL_VERIFY" ||
    !row.usedAt ||
    row.expiresAt.getTime() <= Date.now() ||
    !row.user.isActive ||
    !row.user.emailVerifiedAt
  ) {
    return null;
  }
  return row;
}

/**
 * Finds an active EMAIL_VERIFY token matching a user's 6-digit code, enforcing
 * a 30-minute code TTL and locking/invalidating the token after MAX_VERIFY_CODE_ATTEMPTS
 * failed guesses.
 */
export async function findActiveEmailVerifyByCode(userId: string, rawCode: string) {
  const digits = normalizeSixDigitCode(rawCode);
  if (digits.length !== 6) return null;

  const now = new Date();
  const codeHash = hashAuthSecret(`${userId}:${digits}`);

  return prisma.$transaction(async (tx) => {
    const latest = await tx.authToken.findFirst({
      where: {
        userId,
        type: "EMAIL_VERIFY",
        usedAt: null,
        expiresAt: { gt: now },
        failedAttempts: { lt: MAX_VERIFY_CODE_ATTEMPTS },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!latest || !latest.codeHash) return null;

    const codeExpired = now.getTime() - latest.createdAt.getTime() > EMAIL_VERIFY_CODE_TTL_MS;
    if (codeExpired) {
      return null;
    }

    const a = Buffer.from(latest.codeHash, "utf8");
    const b = Buffer.from(codeHash, "utf8");
    const matched = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (matched) {
      return latest;
    }

    const incremented = await tx.authToken.updateMany({
      where: {
        id: latest.id,
        usedAt: null,
        failedAttempts: { lt: MAX_VERIFY_CODE_ATTEMPTS },
      },
      data: {
        failedAttempts: { increment: 1 },
      },
    });
    if (incremented.count > 0) {
      const updated = await tx.authToken.findUnique({
        where: { id: latest.id },
        select: { failedAttempts: true },
      });
      if (updated && updated.failedAttempts >= MAX_VERIFY_CODE_ATTEMPTS) {
        await tx.authToken.updateMany({
          where: { id: latest.id, usedAt: null },
          data: { usedAt: now },
        });
      }
    }
    return null;
  });
}

/**
 * Prunes expired auth tokens via the covering `AuthToken_expiresAt_idx` index.
 * Max AuthToken TTL is 24h (`EMAIL_VERIFY_TTL_MS`), so `expiresAt < now` subsumes
 * stale used tokens older than 24h without forcing a full table scan on `usedAt`.
 */
export async function cleanupExpiredAuthTokens(): Promise<number> {
  try {
    const now = new Date();
    const res = await prisma.authToken.deleteMany({
      where: { expiresAt: { lt: now } },
    });
    return res.count;
  } catch {
    return 0;
  }
}
