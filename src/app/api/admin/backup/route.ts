import crypto from "node:crypto";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  let tmpPath = "";
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    tmpPath = path.join(os.tmpdir(), `vibelms-backup-${stamp}-${crypto.randomUUID().slice(0, 8)}.db`);
    const safeSqlPath = tmpPath.replace(/'/g, "''");

    // VACUUM INTO creates a clean, consistent single-file snapshot even in WAL mode
    await prisma.$executeRawUnsafe(`VACUUM INTO '${safeSqlPath}';`);
    const bytes = await fsp.readFile(tmpPath);

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "DB_BACKUP_DOWNLOADED",
      target: "vibelms.db",
      details: `${Math.round(bytes.length / 1024)} KB snapshot`,
    });

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="vibelms-backup-${stamp}.db"`,
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  } finally {
    if (tmpPath) {
      await fsp.unlink(tmpPath).catch(() => {});
    }
  }
}
