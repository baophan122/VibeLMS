import fs from "node:fs";
import { NextResponse } from "next/server";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { cleanupExpiredSessions, getCurrentUser } from "@/lib/auth/session";
import { cleanupExpiredAuthTokens } from "@/lib/auth/tokens";
import {
  cleanupStaleUnattachedFileAssets,
  sweepStaleBackupTmpFiles,
  sweepStaleShadowingTmpFiles,
} from "@/lib/storage/cleanup";
import { sweepStaleUploadTmpFiles } from "@/lib/storage/local";
import { sweepStalePreviewTmpFiles } from "@/lib/storage/document-preview";
import { sweepStaleTtsTmpFiles } from "@/lib/vocab/tts-prewarm";
import { sweepStaleAsrTempFiles } from "@/lib/asr/file-materializer";
import { getUploadDir } from "@/lib/env";
import { APP_BUILD_TIME, APP_GIT_SHA, APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

const CLEANUP_INTERVAL_MS = 6 * 3600_000;

interface HealthMaintenanceState {
  lastCleanupAt: number;
  inFlight: boolean;
}

const globalForHealth = globalThis as typeof globalThis & {
  __vibeHealthMaintenance?: HealthMaintenanceState;
};

function getMaintenanceState(): HealthMaintenanceState {
  if (!globalForHealth.__vibeHealthMaintenance) {
    globalForHealth.__vibeHealthMaintenance = {
      lastCleanupAt: 0,
      inFlight: false,
    };
  }
  return globalForHealth.__vibeHealthMaintenance;
}

function triggerBackgroundMaintenanceIfDue(): void {
  const state = getMaintenanceState();
  const now = Date.now();
  if (state.inFlight || now - state.lastCleanupAt < CLEANUP_INTERVAL_MS) {
    return;
  }
  state.inFlight = true;
  state.lastCleanupAt = now;
  void Promise.allSettled([
    cleanupExpiredSessions(),
    cleanupExpiredAuthTokens(),
    cleanupStaleUnattachedFileAssets(),
    sweepStaleUploadTmpFiles(),
    sweepStalePreviewTmpFiles(),
    sweepStaleBackupTmpFiles(),
    sweepStaleShadowingTmpFiles(),
    sweepStaleTtsTmpFiles(),
    sweepStaleAsrTempFiles(),
  ])
    .catch(() => {})
    .finally(() => {
      state.inFlight = false;
    });
}

export async function GET() {
  try {
    await ensureSqlitePragmas();
    await prisma.$queryRawUnsafe("SELECT 1;");

    // Run periodic cleanup completely off the request path so healthchecks stay fast (<200ms)
    triggerBackgroundMaintenanceIfDue();

    const user = await getCurrentUser().catch(() => null);
    if (user?.role !== "ADMIN") {
      return NextResponse.json(
        { ok: true, db: "ok" },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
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
