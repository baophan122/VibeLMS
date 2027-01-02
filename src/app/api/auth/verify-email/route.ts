import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { AuthError, readJsonBody } from "@/lib/auth/guards";
import { createSession, getCurrentUser, setSessionCookie } from "@/lib/auth/session";
import {
  findActiveAuthToken,
  findActiveEmailVerifyByCode,
  findUsedVerifiedEmailToken,
  MAX_VERIFY_CODE_ATTEMPTS,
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

    const body = await readJsonBody(request);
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
      if (!tokenRow.user.isActive) {
        return NextResponse.json(
          { code: "ACCOUNT_INACTIVE", error: "Account is inactive." },
          { status: 403 },
        );
      }
      if (tokenRow.user.emailVerifiedAt) {
        await prisma.authToken.updateMany({
          where: { id: tokenRow.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        return NextResponse.json({
          ok: true,
          alreadyVerified: true,
          signedIn: sessionUser?.id === tokenRow.userId,
          email: tokenRow.user.email,
        });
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
      if (lookupUserId) {
        const userLimit = checkRateLimit(`verify-email:user:${lookupUserId}`, 10, 15 * 60_000);
        if (!userLimit.allowed) {
          return NextResponse.json(
            { code: "RATE_LIMITED", error: "Too many verification attempts. Please request a new code." },
            { status: 429, headers: { "Retry-After": String(userLimit.retryAfterSec) } },
          );
        }
      } else if (parsed.data.email) {
        // Rate-limit by normalized email BEFORE checking DB existence so nonexistent emails follow
        // the exact same rate-limit curve (no email-enumeration oracle).
        const targetLimit = checkRateLimit(
          `verify-email:target:${parsed.data.email}`,
          10,
          15 * 60_000,
        );
        if (!targetLimit.allowed) {
          return NextResponse.json(
            { code: "RATE_LIMITED", error: "Too many verification attempts. Please request a new code." },
            { status: 429, headers: { "Retry-After": String(targetLimit.retryAfterSec) } },
          );
        }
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
    if (!targetUserId || !tokenId) {
      return NextResponse.json(
        { code: "VERIFY_INVALID_REQUEST", error: "Invalid verification request." },
        { status: 400 },
      );
    }
    const verifiedUserId = targetUserId;
    const verifiedTokenId = tokenId;

    const now = new Date();
    const txOutcome = await prisma.$transaction(async (tx) => {
      const claim = await tx.authToken.updateMany({
        where: {
          id: verifiedTokenId,
          usedAt: null,
          expiresAt: { gt: now },
          ...(verifiedViaLinkToken ? {} : { failedAttempts: { lt: MAX_VERIFY_CODE_ATTEMPTS } }),
        },
        data: { usedAt: now },
      });
      if (claim.count === 0) return { status: "ALREADY_USED" as const };

      const currentRow = await tx.user.findUnique({
        where: { id: verifiedUserId },
        select: { email: true, isActive: true, emailVerifiedAt: true },
      });
      if (!currentRow || !currentRow.isActive) {
        return { status: "INACTIVE" as const };
      }
      if (currentRow.emailVerifiedAt) {
        return { status: "ALREADY_VERIFIED" as const, email: currentRow.email };
      }

      await tx.user.update({
        where: { id: verifiedUserId },
        data: { emailVerifiedAt: now, lastSeenAt: now },
      });
      return { status: "VERIFIED" as const, email: currentRow.email };
    });

    if (txOutcome.status === "INACTIVE") {
      return NextResponse.json({ code: "ACCOUNT_INACTIVE", error: "Account is inactive." }, { status: 403 });
    }

    if (txOutcome.status === "ALREADY_VERIFIED") {
      return NextResponse.json({
        ok: true,
        alreadyVerified: true,
        signedIn: sessionUser?.id === verifiedUserId,
        email: txOutcome.email,
      });
    }

    if (txOutcome.status === "ALREADY_USED") {
      const currentUserRow = await prisma.user.findUnique({
        where: { id: verifiedUserId },
        select: { email: true, emailVerifiedAt: true },
      });
      if (currentUserRow?.emailVerifiedAt) {
        return NextResponse.json({
          ok: true,
          alreadyVerified: true,
          signedIn: sessionUser?.id === verifiedUserId,
          email: currentUserRow.email,
        });
      }
      return NextResponse.json(
        { code: "VERIFY_CODE_USED", error: "This verification code has already been used." },
        { status: 400 },
      );
    }

    // Only auto-mint a session when newly verifying via the 256-bit link token (never via 6-digit code,
    // never when emailVerifiedAt was already non-null, and only when no user is currently signed in).
    let signedIn = Boolean(sessionUser && sessionUser.id === verifiedUserId);
    if (!sessionUser && verifiedViaLinkToken) {
      const { token, expiresAt } = await createSession(verifiedUserId);
      await setSessionCookie(token, expiresAt);
      signedIn = true;
    }

    return NextResponse.json({ ok: true, signedIn, email: txOutcome.email ?? targetEmail });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { code: err.code ?? "VERIFY_INVALID_REQUEST", error: err.message },
        { status: err.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error("[Verify Email Error]", err);
    return NextResponse.json(
      { code: "VERIFY_SERVER_ERROR", error: "Unable to verify email right now." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
