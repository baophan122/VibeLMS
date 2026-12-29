import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { offlineTimestamp } from "@/lib/auth/presence";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  deleteSessionByToken,
  getCurrentUser,
} from "@/lib/auth/session";

export async function POST() {
  const user = await getCurrentUser();
  const store = await cookies();
  const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
  if (user) {
    await prisma.user
      .update({
        where: { id: user.id },
        data: { lastSeenAt: offlineTimestamp() },
      })
      .catch(() => undefined);
  }
  await deleteSessionByToken(rawToken);
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
