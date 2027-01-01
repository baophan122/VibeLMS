import fs from "node:fs";
import { NextResponse } from "next/server";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { cleanupExpiredSessions } from "@/lib/auth/session";
import { cleanupExpiredAuthTokens } from "@/lib/auth/tokens";
import { cleanupStaleUnattachedFileAssets } from "@/lib/storage/cleanup";
import { getUploadDir } from "@/lib/env";
import { APP_BUILD_TIME, APP_GIT_SHA, APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

let lastSessionCleanupAt = 0;

export async function GET() {
  try {
    await ensureSqlitePragmas();
    await prisma.$queryRawUnsafe("SELECT 1;");

    // Opportunistically prune expired DB sessions, auth tokens, and stale unattached uploads every 6 hours
    const now = Date.now();
    let prunedSessions = 0;
    let prunedTokens = 0;
    let prunedOrphanFiles = 0;
    if (now - lastSessionCleanupAt > 6 * 3600_000) {
      lastSessionCleanupAt = now;
      [prunedSessions, prunedTokens, prunedOrphanFiles] = await Promise.all([
        cleanupExpiredSessions(),
        cleanupExpiredAuthTokens(),
        cleanupStaleUnattachedFileAssets(),
      ]);
    }

    let diskFreeMb: number | null = null;
    try {
      const uploadDir = getUploadDir();
      fs.mkdirSync(uploadDir, { recursive: true });
      const statfs = fs.statfsSync(uploadDir);
      diskFreeMb = Math.round((statfs.bavail * statfs.bsize) / (1024 * 1024));
    } catch {
      diskFreeMb = null;
    }

    return NextResponse.json(
      {
        ok: true,
        db: "ok",
        version: APP_VERSION,
        sha: APP_GIT_SHA,
        builtAt: APP_BUILD_TIME,
        uptimeSec: Math.round(process.uptime()),
        diskFreeMb,
        ...(prunedSessions > 0 ? { prunedSessions } : {}),
        ...(prunedTokens > 0 ? { prunedTokens } : {}),
        ...(prunedOrphanFiles > 0 ? { prunedOrphanFiles } : {}),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[Health Check Error]", err);
    return NextResponse.json(
      { ok: false, db: "error" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
