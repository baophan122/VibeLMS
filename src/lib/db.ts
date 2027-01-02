import "server-only";
import fs from "node:fs";
import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { getDatabaseFilePath, getDatabaseUrl } from "@/lib/env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  __vibeSqlitePragmaPromises?: WeakMap<PrismaClient, Promise<void>>;
};

function createPrismaClient(): PrismaClient {
  const dbPath = getDatabaseFilePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const adapter = new PrismaBetterSqlite3({
    url: getDatabaseUrl(),
  });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();
globalForPrisma.prisma = prisma;

const pragmaPromises =
  globalForPrisma.__vibeSqlitePragmaPromises ??
  (globalForPrisma.__vibeSqlitePragmaPromises = new WeakMap<PrismaClient, Promise<void>>());

/**
 * Applies SQLite performance and integrity PRAGMAs once per PrismaClient instance.
 * Concurrent callers await the same in-flight promise so no query runs before
 * `foreign_keys = ON` and `busy_timeout` are active. Failures clear the entry so
 * subsequent calls can retry.
 */
export function ensureSqlitePragmas(client: PrismaClient = prisma): Promise<void> {
  const existing = pragmaPromises.get(client);
  if (existing) return existing;

  const initPromise = (async () => {
    await client.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
    await client.$queryRawUnsafe("PRAGMA synchronous = NORMAL;");
    await client.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
    await client.$queryRawUnsafe("PRAGMA foreign_keys = ON;");
    await client.$queryRawUnsafe("PRAGMA cache_size = -64000;");
    await client.$queryRawUnsafe("PRAGMA temp_store = MEMORY;");
    await client.$queryRawUnsafe("PRAGMA mmap_size = 268435456;");
  })().catch((err) => {
    pragmaPromises.delete(client);
    throw err;
  });

  pragmaPromises.set(client, initPromise);
  return initPromise;
}

/**
 * Node.js runtime startup and graceful-shutdown lifecycle hooks.
 * Invoked once on server boot from `src/instrumentation.ts`.
 */
export async function registerNodeRuntimeLifecycle(): Promise<void> {
  const g = globalThis as typeof globalThis & {
    __vibeInstrumentationRegistered?: boolean;
  };
  if (g.__vibeInstrumentationRegistered) {
    return;
  }
  g.__vibeInstrumentationRegistered = true;

  const [
    { phononPool, recoverOrphanedAsrJobs },
    { sweepStaleAsrTempFiles },
    { sweepStaleUploadTmpFiles },
    { sweepStalePreviewTmpFiles, stopDocumentPreviewWorkers },
    { abortAllDriveUploadSessions },
    { sweepStaleBackupTmpFiles, sweepStaleShadowingTmpFiles },
    { kokoroPool },
    { sweepStaleTtsTmpFiles },
  ] = await Promise.all([
    import("@/lib/asr/phonon-pool"),
    import("@/lib/asr/file-materializer"),
    import("@/lib/storage/local"),
    import("@/lib/storage/document-preview"),
    import("@/lib/storage/drive-upload-sessions"),
    import("@/lib/storage/cleanup"),
    import("@/lib/vocab/kokoro-pool"),
    import("@/lib/vocab/tts-prewarm"),
  ]);

  try {
    await ensureSqlitePragmas();
  } catch (err) {
    console.error("[Instrumentation] Failed to initialize SQLite PRAGMAs:", err);
  }

  // Recover orphaned QUEUED/PROCESSING ASR jobs left behind by an unclean restart
  // and sweep any stale temporary files without blocking server startup.
  void Promise.allSettled([
    recoverOrphanedAsrJobs().catch((err) => {
      console.error("[Instrumentation] Failed to recover orphaned ASR jobs:", err);
    }),
    sweepStaleAsrTempFiles(5_000),
    sweepStaleShadowingTmpFiles(5_000),
    sweepStaleBackupTmpFiles(5_000),
    sweepStaleUploadTmpFiles(5 * 60_000),
    sweepStalePreviewTmpFiles(5 * 60_000),
    sweepStaleTtsTmpFiles(5 * 60_000),
  ]);

  let shuttingDown = false;
  const handleShutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const reason = new Error(`Server shutting down (${signal})`);
    try {
      phononPool.stop(reason);
    } catch {}
    try {
      kokoroPool.stop(reason);
    } catch {}
    try {
      stopDocumentPreviewWorkers();
    } catch {}
    try {
      abortAllDriveUploadSessions();
    } catch {}
    // Do NOT call prisma.$disconnect() eagerly at t=0: Next.js handles SIGTERM/SIGINT by
    // calling server.close() to drain in-flight HTTP requests, and disconnecting Prisma
    // immediately cancels active SQLite transactions. WAL mode preserves DB crash safety.
  };

  process.once("SIGTERM", () => handleShutdown("SIGTERM"));
  process.once("SIGINT", () => handleShutdown("SIGINT"));
}
