import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError } from "@/lib/auth/guards";

const HEARTBEAT_WRITE_THROTTLE_MS = 30_000;

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();
    const existing = await prisma.user.findUnique({
      where: { id: user.id },
      select: { lastSeenAt: true },
    });

    if (
      existing?.lastSeenAt &&
      now.getTime() - existing.lastSeenAt.getTime() < HEARTBEAT_WRITE_THROTTLE_MS
    ) {
      return NextResponse.json({
        ok: true,
        lastSeenAt: existing.lastSeenAt.toISOString(),
        throttled: true,
      });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastSeenAt: now },
    });

    return NextResponse.json({ ok: true, lastSeenAt: now.toISOString() });
  } catch (error) {
    return handleApiError(error);
  }
}
