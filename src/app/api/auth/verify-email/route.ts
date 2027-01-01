import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { createSession, getCurrentUser, setSessionCookie } from "@/lib/auth/session";
import {
  findActiveAuthToken,
  findActiveEmailVerifyByCode,
  findUsedVerifiedEmailToken,
  normalizeSixDigitCode,
} from "@/lib/auth/tokens";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const VerifyEmailSchema = z.object({
  token: z.string().trim().optional(),
  code: z.string().trim().optional(),
  email: z.string().trim().email().toLowerCase().optional(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`verify-email:${ip}`, 15, 15 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many verification attempts. Please wait and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = VerifyEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ code: "VERIFY_INVALID_REQUEST", error: "Invalid verification request." }, { status: 400 });
    }

    await ensureSqlitePragmas();
    const sessionUser = await getCurrentUser();
    let targetUserId: string | null = null;
    let targetEmail: string | null = null;
    let tokenId: string | null = null;
    let targetIsActive = true;
    let verifiedViaLinkToken = false;

    if (parsed.data.token) {
      const tokenRow = await findActiveAuthToken(parsed.data.token, "EMAIL_VERIFY");
      if (!tokenRow) {
        const usedVerified = await findUsedVerifiedEmailToken(parsed.data.token);
        if (usedVerified) {
          return NextResponse.json({
            ok: true,
            alreadyVerified: true,
            signedIn: sessionUser?.id === usedVerified.userId,
            email: usedVerified.user.email,
          });
        }
        return NextResponse.json(
          { code: "VERIFY_LINK_INVALID", error: "This verification link is invalid or has expired." },
          { status: 400 },
        );
      }
      targetUserId = tokenRow.userId;
      targetEmail = tokenRow.user.email;
      tokenId = tokenRow.id;
      targetIsActive = tokenRow.user.isActive;
      verifiedViaLinkToken = true;
    } else if (parsed.data.code) {
      if (sessionUser?.emailVerifiedAt) {
        return NextResponse.json({
          ok: true,
          alreadyVerified: true,
          signedIn: true,
          email: sessionUser.email,
        });
      }
      const digits = normalizeSixDigitCode(parsed.data.code);
      if (digits.length !== 6) {
        return NextResponse.json(
          { code: "VERIFY_CODE_FORMAT", error: "Please enter the 6-digit verification code." },
          { status: 400 },
        );
      }
      let lookupUserId = sessionUser?.id ?? null;
      let lookupEmail = sessionUser?.email ?? null;
      if (!lookupUserId && parsed.data.email) {
        const u = await prisma.user.findUnique({
          where: { email: parsed.data.email },
          select: { id: true, email: true, isActive: true },
        });
        if (u) {
          lookupUserId = u.id;
          lookupEmail = u.email;
          targetIsActive = u.isActive;
        }
      }
      if (!lookupUserId) {
        return NextResponse.json(
          { code: "VERIFY_CODE_INVALID", error: "Invalid or expired verification code." },
          { status: 400 },
        );
      }
      const userLimit = checkRateLimit(`verify-email:user:${lookupUserId}`, 10, 15 * 60_000);
      if (!userLimit.allowed) {
        return NextResponse.json(
          { code: "RATE_LIMITED", error: "Too many verification attempts. Please request a new code." },
          { status: 429, headers: { "Retry-After": String(userLimit.retryAfterSec) } },
        );
      }
      const codeRow = await findActiveEmailVerifyByCode(lookupUserId, digits);
      if (!codeRow) {
        return NextResponse.json(
          { code: "VERIFY_CODE_INVALID", error: "Invalid or expired verification code." },
          { status: 400 },
        );
      }
      targetUserId = lookupUserId;
      targetEmail = lookupEmail;
      tokenId = codeRow.id;
    } else {
      return NextResponse.json(
        { code: "VERIFY_MISSING_INPUT", error: "Please provide a verification link token or 6-digit code." },
        { status: 400 },
      );
    }

    if (!targetIsActive) {
      return NextResponse.json({ code: "ACCOUNT_INACTIVE", error: "Account is inactive." }, { status: 403 });
    }

    const now = new Date();
    const verified = await prisma.$transaction(async (tx) => {
      const claim = await tx.authToken.updateMany({
        where: { id: tokenId!, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claim.count === 0) return false;
      await tx.user.update({
        where: { id: targetUserId! },
        data: { emailVerifiedAt: now, lastSeenAt: now },
      });
      return true;
    });

    if (!verified) {
      const currentUserRow = await prisma.user.findUnique({
        where: { id: targetUserId! },
        select: { email: true, emailVerifiedAt: true },
      });
      if (currentUserRow?.emailVerifiedAt) {
        return NextResponse.json({
          ok: true,
          alreadyVerified: true,
          signedIn: sessionUser?.id === targetUserId,
          email: currentUserRow.email,
        });
      }
      return NextResponse.json(
        { code: "VERIFY_CODE_USED", error: "This verification code has already been used." },
        { status: 400 },
      );
    }

    // Only auto-mint a session when verifying via the 256-bit link token (never via 6-digit code)
    // and only when no user is currently signed into the browser.
    let signedIn = Boolean(sessionUser && sessionUser.id === targetUserId);
    if (!sessionUser && verifiedViaLinkToken) {
      const { token, expiresAt } = await createSession(targetUserId);
      await setSessionCookie(token, expiresAt);
      signedIn = true;
    }

    return NextResponse.json({ ok: true, signedIn, email: targetEmail });
  } catch (err) {
    console.error("[Verify Email Error]", err);
    return NextResponse.json({ code: "VERIFY_SERVER_ERROR", error: "Unable to verify email right now." }, { status: 500 });
  }
}
