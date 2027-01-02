import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { SESSION_COOKIE_NAME, hashSessionToken, setSessionCookie } from "@/lib/auth/session";
import { getSessionTtlDays } from "@/lib/env";
import { checkRateLimit } from "@/lib/security/rate-limit";

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Please enter your current password."),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "New password is too long."),
  signOutOthers: z.boolean().optional().default(true),
});

export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`change-pw:${user.id}`, 8, 15 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many password change attempts. Please wait and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const body = await readJsonBody(request);
    const parsed = ChangePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          code: "INVALID_PASSWORD",
          error: parsed.error.issues[0]?.message ?? "Invalid password update.",
        },
        { status: 400 },
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, passwordHash: true },
    });
    if (!dbUser) {
      return NextResponse.json(
        { code: "ACCOUNT_NOT_FOUND", error: "Account not found." },
        { status: 404 },
      );
    }

    const ok = await verifyPassword(parsed.data.currentPassword, dbUser.passwordHash);
    if (!ok) {
      return NextResponse.json(
        {
          code: "CURRENT_PASSWORD_INCORRECT",
          error: "Current password is incorrect.",
        },
        { status: 400 },
      );
    }

    if (parsed.data.newPassword === parsed.data.currentPassword) {
      return NextResponse.json(
        {
          code: "PASSWORD_SAME_AS_CURRENT",
          error: "New password must be different from your current password.",
        },
        { status: 400 },
      );
    }

    const nextHash = await hashPassword(parsed.data.newPassword);
    const store = await cookies();
    const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
    const currentHash = rawToken ? hashSessionToken(rawToken) : null;

    const nextToken = crypto.randomBytes(32).toString("base64url");
    const nextTokenHash = hashSessionToken(nextToken);
    const ttlMs = getSessionTtlDays() * 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + ttlMs);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: nextHash },
      });
      await tx.authToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });
      if (parsed.data.signOutOthers) {
        await tx.session.deleteMany({ where: { userId: user.id } });
      } else if (currentHash) {
        await tx.session.deleteMany({
          where: { userId: user.id, tokenHash: currentHash },
        });
      }
      await tx.session.create({
        data: {
          tokenHash: nextTokenHash,
          userId: user.id,
          expiresAt,
        },
      });
    });

    await setSessionCookie(nextToken, expiresAt);

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
