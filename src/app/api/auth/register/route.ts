import { NextResponse } from "next/server";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { RegisterSchema } from "@/lib/schemas";
import { hashPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { canRunInitialSetup } from "@/lib/auth/setup";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { pickAvatarColor } from "@/lib/utils";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`register:${ip}`, 10, 60 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts from this IP. Try again later." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    await ensureSqlitePragmas();
    const userCount = await prisma.user.count();
    if (canRunInitialSetup(userCount)) {
      return NextResponse.json(
        { error: "Please complete initial administrator setup first." },
        { status: 409 },
      );
    }
    const settings = await getSiteSettings();
    if (!settings.allowSelfRegistration) {
      return NextResponse.json(
        { error: "Self-registration is currently disabled by your administrator." },
        { status: 403 },
      );
    }
    const body = await request.json();
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid registration details" },
        { status: 400 },
      );
    }

    const existing = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    // Public self-registration is strictly locked to STUDENT role.
    const user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        role: "STUDENT",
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

    const { token, expiresAt } = await createSession(user.id);
    await setSessionCookie(token, expiresAt);

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    console.error("[Register Error]", err);
    return NextResponse.json({ error: "Unable to create account" }, { status: 500 });
  }
}
