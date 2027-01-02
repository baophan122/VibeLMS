import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { resolveBackupDir, sweepStaleBackupTmpFiles } from "@/lib/storage/cleanup";

export const dynamic = "force-dynamic";

const globalForBackup = globalThis as typeof globalThis & {
  __vibeAdminBackupInFlight?: boolean;
};

export function HEAD() {
  return new NextResponse(null, {
    status: 405,
    headers: {
      Allow: "GET",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function GET(request: Request) {
  let tmpPath = "";
  let streamingStarted = false;
  let acquiredLock = false;
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
    if (secFetchSite === "cross-site") {
      return NextResponse.json(
        { error: "Cross-site backup download requests are not allowed." },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const limit = checkRateLimit(`admin-backup:${admin.id}`, 5, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Backup rate limit reached. Please wait a few minutes before retrying." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    if (globalForBackup.__vibeAdminBackupInFlight) {
      return NextResponse.json(
        { error: "Another database backup is already in progress. Please try again shortly." },
        { status: 409 },
      );
    }
    globalForBackup.__vibeAdminBackupInFlight = true;
    acquiredLock = true;

    const backupDir = resolveBackupDir();
    await fsp.mkdir(backupDir, { recursive: true });
    void sweepStaleBackupTmpFiles().catch(() => {});
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    tmpPath = path.join(
      backupDir,
      `vibelms-download-${stamp}-${crypto.randomUUID().slice(0, 8)}.db.tmp`,
    );
    const safeSqlPath = tmpPath.replace(/'/g, "''");

    // VACUUM INTO creates a clean, consistent single-file snapshot even in WAL mode
    await prisma.$executeRawUnsafe(`VACUUM INTO '${safeSqlPath}';`);
    await fsp.chmod(tmpPath, 0o600).catch(() => {});
    const stats = await fsp.stat(tmpPath);

    // Release the SQLite snapshot lock once VACUUM INTO finishes so streaming does not hold it
    globalForBackup.__vibeAdminBackupInFlight = false;
    acquiredLock = false;

    if (request.signal.aborted) {
      await fsp.unlink(tmpPath).catch(() => {});
      return new NextResponse(null, { status: 499 });
    }

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "DB_BACKUP_DOWNLOADED",
      target: "vibelms.db",
      details: `${Math.round(stats.size / 1024)} KB snapshot`,
    });

    const filePathToCleanup = tmpPath;
    const nodeStream = fs.createReadStream(filePathToCleanup);
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      request.signal.removeEventListener("abort", onAbort);
      void fsp.unlink(filePathToCleanup).catch(() => {});
    };
    const onAbort = () => {
      nodeStream.destroy();
    };
    nodeStream.once("close", cleanup);
    nodeStream.once("error", () => {
      nodeStream.destroy();
      if (nodeStream.closed) cleanup();
    });
    if (request.signal.aborted) {
      onAbort();
    } else {
      request.signal.addEventListener("abort", onAbort, { once: true });
    }
    streamingStarted = true;

    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="vibelms-backup-${stamp}.db"`,
        "Content-Length": String(stats.size),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (acquiredLock) {
      globalForBackup.__vibeAdminBackupInFlight = false;
    }
    if (tmpPath && !streamingStarted) {
      await fsp.unlink(tmpPath).catch(() => {});
    }
    return handleApiError(error);
  }
}
