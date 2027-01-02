import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError } from "@/lib/auth/guards";

const HEARTBEAT_WRITE_THROTTLE_MS = 30_000;
const MAX_HEARTBEAT_THROTTLE_ENTRIES = 10_000;

const globalForHeartbeatThrottle = globalThis as typeof globalThis & {
  __vibeHeartbeatThrottle?: Map<string, number>;
};

function getHeartbeatThrottleMap(): Map<string, number> {
  if (!globalForHeartbeatThrottle.__vibeHeartbeatThrottle) {
    globalForHeartbeatThrottle.__vibeHeartbeatThrottle = new Map<string, number>();
  }
  return globalForHeartbeatThrottle.__vibeHeartbeatThrottle;
}

function recordHeartbeatThrottle(map: Map<string, number>, userId: string, nowMs: number): void {
  if (map.size >= MAX_HEARTBEAT_THROTTLE_ENTRIES && !map.has(userId)) {
    for (const [key, ts] of map.entries()) {
      if (nowMs - ts >= HEARTBEAT_WRITE_THROTTLE_MS) {
        map.delete(key);
      }
    }
    while (map.size >= MAX_HEARTBEAT_THROTTLE_ENTRIES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }
  map.delete(userId);
  map.set(userId, nowMs);
}

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();
    const nowMs = now.getTime();
    const throttleMap = getHeartbeatThrottleMap();
    const lastWriteMs = throttleMap.get(user.id);
    if (lastWriteMs !== undefined && nowMs - lastWriteMs < HEARTBEAT_WRITE_THROTTLE_MS) {
      return NextResponse.json({ ok: true, throttled: true });
    }

    const cutoff = new Date(nowMs - HEARTBEAT_WRITE_THROTTLE_MS);
    const result = await prisma.user.updateMany({
      where: {
        id: user.id,
        OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: cutoff } }],
      },
      data: { lastSeenAt: now },
    });

    recordHeartbeatThrottle(throttleMap, user.id, nowMs);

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
