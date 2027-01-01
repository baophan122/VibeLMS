import crypto from "node:crypto";
import { prisma } from "@/lib/db";

export type AuthTokenType = "EMAIL_VERIFY" | "PASSWORD_RESET";

export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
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
 * Invalidates prior unused tokens of the same type for this user, then creates a fresh one.
 */
export async function issueAuthToken(
  userId: string,
  type: AuthTokenType,
): Promise<{
  token: string;
  code: string | null;
  expiresAt: Date;
}> {
  const rawToken = generateRawToken();
  const rawCode = type === "EMAIL_VERIFY" ? generateSixDigitCode() : null;
  const ttlMs = type === "EMAIL_VERIFY" ? EMAIL_VERIFY_TTL_MS : PASSWORD_RESET_TTL_MS;
  const expiresAt = new Date(Date.now() + ttlMs);

  const tokenHash = hashAuthSecret(rawToken);
  const codeHash = rawCode ? hashAuthSecret(`${userId}:${rawCode}`) : null;

  await prisma.$transaction(async (tx) => {
    await tx.authToken.updateMany({
      where: { userId, type, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.authToken.create({
      data: {
        userId,
        type,
        tokenHash,
        codeHash,
        expiresAt,
      },
    });
  });

  return { token: rawToken, code: rawCode, expiresAt };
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
 * Finds an active EMAIL_VERIFY token matching a user's 6-digit code.
 */
export async function findActiveEmailVerifyByCode(userId: string, rawCode: string) {
  const digits = normalizeSixDigitCode(rawCode);
  if (digits.length !== 6) return null;
  const codeHash = hashAuthSecret(`${userId}:${digits}`);
  const row = await prisma.authToken.findFirst({
    where: {
      userId,
      type: "EMAIL_VERIFY",
      codeHash,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });
  return row;
}
