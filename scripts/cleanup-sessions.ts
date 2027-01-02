import "dotenv/config";
import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim();
  if (raw) return raw;
  return `file:${path.resolve(process.cwd(), "data", "vibelms.db")}`;
}

async function main() {
  const adapter = new PrismaBetterSqlite3({ url: resolveDatabaseUrl() });
  const prisma = new PrismaClient({ adapter });

  try {
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
    await prisma.$queryRawUnsafe("PRAGMA foreign_keys = ON;");

    const now = new Date();
    const usedTokenCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const [sessions, tokens] = await Promise.all([
      prisma.session.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
      prisma.authToken.deleteMany({
        where: {
          OR: [{ expiresAt: { lt: now } }, { usedAt: { lt: usedTokenCutoff } }],
        },
      }),
    ]);

    console.log(
      `[cleanup-sessions] Deleted ${sessions.count} expired session(s) and ${tokens.count} expired/used auth token(s).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[cleanup-sessions] Failed:", err);
  process.exit(1);
});
