import { NextResponse } from "next/server";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { SetupSchema } from "@/lib/schemas";
import { AuthError, readJsonBody } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { canRunInitialSetup } from "@/lib/auth/setup";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { createKeyedAsyncLock } from "@/lib/server/async-lock";
import { pickAvatarColor } from "@/lib/utils";

const withSetupLock = createKeyedAsyncLock("auth-setup");

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`setup:${ip}`, 10, 60 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many setup attempts from this IP. Try again later." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    await ensureSqlitePragmas();

    const initialCount = await prisma.user.count();
    if (!canRunInitialSetup(initialCount)) {
      return NextResponse.json(
        { code: "SETUP_ALREADY_COMPLETED", error: "Initial setup has already been completed." },
        { status: 409 },
      );
    }

    const body = await readJsonBody(request);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ code: "INVALID_BODY", error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = SetupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { code: "INVALID_SETUP_DETAILS", error: parsed.error.issues[0]?.message ?? "Invalid administrator details" },
        { status: 400 },
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);

    // Serialize initial setup so concurrent SQLite DEFERRED transactions cannot mint two ADMINs.
    const user = await withSetupLock("singleton", () =>
      prisma.$transaction(async (tx) => {
        const count = await tx.user.count();
        if (!canRunInitialSetup(count)) {
          return null;
        }
        return tx.user.create({
          data: {
            name: parsed.data.name,
            email: parsed.data.email,
            passwordHash,
            role: "ADMIN",
            emailVerifiedAt: new Date(),
            avatarColor: pickAvatarColor(parsed.data.email),
          },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            avatarColor: true,
          },
        });
      }),
    );

    if (!user) {
      return NextResponse.json(
        { code: "SETUP_ALREADY_COMPLETED", error: "Initial setup has already been completed." },
        { status: 409 },
      );
    }

    const { token, expiresAt } = await createSession(user.id);
    await setSessionCookie(token, expiresAt);

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { code: err.code ?? "INVALID_BODY", error: err.message },
        { status: err.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error("[Setup Error]", err);
    return NextResponse.json({ code: "SETUP_SERVER_ERROR", error: "Unable to complete administrator setup" }, { status: 500 });
  }
}
