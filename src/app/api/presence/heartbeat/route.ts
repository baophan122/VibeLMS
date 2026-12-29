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
    const cutoff = new Date(now.getTime() - HEARTBEAT_WRITE_THROTTLE_MS);
    const result = await prisma.user.updateMany({
      where: {
        id: user.id,
        OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: cutoff } }],
      },
      data: { lastSeenAt: now },
    });

    if (result.count === 0) {
      return NextResponse.json({
        ok: true,
        throttled: true,
      });
    }

    return NextResponse.json({ ok: true, lastSeenAt: now.toISOString() });
  } catch (error) {
    return handleApiError(error);
  }
}
