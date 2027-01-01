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

export const dynamic = "force-dynamic";

const globalForBackup = globalThis as typeof globalThis & {
  __vibeAdminBackupInFlight?: boolean;
};

function resolveBackupDir(): string {
  const envDir = process.env.BACKUP_DIR?.trim();
  if (envDir) return path.resolve(envDir);
  if (process.platform !== "win32" && fs.existsSync("/app/backups")) {
    return "/app/backups";
  }
  return path.resolve(process.cwd(), "backups");
}

export async function GET() {
  let tmpPath = "";
  let streamingStarted = false;
  let acquiredLock = false;
  try {
    const admin = await requireRoleApi(["ADMIN"]);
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
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    tmpPath = path.join(
      backupDir,
      `vibelms-download-${stamp}-${crypto.randomUUID().slice(0, 8)}.db.tmp`,
    );
    const safeSqlPath = tmpPath.replace(/'/g, "''");

    // VACUUM INTO creates a clean, consistent single-file snapshot even in WAL mode
    await prisma.$executeRawUnsafe(`VACUUM INTO '${safeSqlPath}';`);
    const stats = await fsp.stat(tmpPath);

    // Release the SQLite snapshot lock once VACUUM INTO finishes so streaming does not hold it
    globalForBackup.__vibeAdminBackupInFlight = false;
    acquiredLock = false;

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "DB_BACKUP_DOWNLOADED",
      target: "vibelms.db",
      details: `${Math.round(stats.size / 1024)} KB snapshot`,
    });

    const filePathToCleanup = tmpPath;
    const nodeStream = fs.createReadStream(filePathToCleanup);
    const cleanup = () => {
      void fsp.unlink(filePathToCleanup).catch(() => {});
    };
    nodeStream.once("close", cleanup);
    nodeStream.once("error", cleanup);
    streamingStarted = true;

    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="vibelms-backup-${stamp}.db"`,
        "Content-Length": String(stats.size),
        "Cache-Control": "no-store",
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
