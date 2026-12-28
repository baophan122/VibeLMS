import "dotenv/config";
import { prisma, ensureSqlitePragmas } from "../src/lib/db";

async function main() {
  await ensureSqlitePragmas();
  const res = await prisma.session.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  console.log(`[cleanup-sessions] Deleted ${res.count} expired session(s).`);
}

main()
  .catch((err) => {
    console.error("[cleanup-sessions] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
