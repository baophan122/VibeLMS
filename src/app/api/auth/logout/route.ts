import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApiError } from "@/lib/auth/guards";
import { offlineTimestamp } from "@/lib/auth/presence";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  deleteSessionByToken,
  getCurrentUser,
} from "@/lib/auth/session";

export async function POST() {
  try {
    const [user, store] = await Promise.all([
      getCurrentUser().catch(() => null),
      cookies(),
    ]);
    const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
    if (user) {
      await prisma.user
        .update({
          where: { id: user.id },
          data: { lastSeenAt: offlineTimestamp() },
        })
        .catch(() => undefined);
    }
    await deleteSessionByToken(rawToken).catch(() => undefined);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  } finally {
    await clearSessionCookie().catch(() => undefined);
  }
}
