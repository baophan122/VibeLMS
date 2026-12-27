import fs from "node:fs";
import { NextResponse } from "next/server";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { getUploadDir } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSqlitePragmas();
    await prisma.$queryRawUnsafe("SELECT 1;");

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
