import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  let tmpPath = "";
  let streamingStarted = false;
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    tmpPath = path.join(os.tmpdir(), `vibelms-backup-${stamp}-${crypto.randomUUID().slice(0, 8)}.db`);
    const safeSqlPath = tmpPath.replace(/'/g, "''");

    // VACUUM INTO creates a clean, consistent single-file snapshot even in WAL mode
    await prisma.$executeRawUnsafe(`VACUUM INTO '${safeSqlPath}';`);
    const stats = await fsp.stat(tmpPath);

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
    if (tmpPath && !streamingStarted) {
      await fsp.unlink(tmpPath).catch(() => {});
    }
    return handleApiError(error);
  }
}
