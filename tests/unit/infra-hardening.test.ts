import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { getDatabaseFilePath } from "@/lib/env";
import { resolveAppOrigin } from "@/lib/security/origin";
import {
  DEFAULT_KOKORO_IDLE_TIMEOUT_SEC,
  MIN_KOKORO_IDLE_TIMEOUT_SEC,
  parseKokoroIdleTimeoutMs,
} from "@/lib/vocab/kokoro-pool";
import {
  DEFAULT_TTS_CACHE_MAX_MB,
  MIN_TTS_CACHE_MAX_MB,
  parseTtsCacheMaxBytes,
} from "@/lib/vocab/tts-prewarm";
import { pruneCacheDirectory } from "@/lib/admin/storage-ops";
import { sweepStaleShadowingTmpFiles } from "@/lib/storage/cleanup";
import {
  abortAllDriveUploadSessions,
  createDriveUploadSession,
  getDriveUploadSession,
} from "@/lib/storage/drive-upload-sessions";
import { HEAD as backupHead } from "@/app/api/admin/backup/route";

describe("Infrastructure & runtime hardening", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("getDatabaseFilePath", () => {
    it("strips SQLite query parameters from file: DATABASE_URL values", () => {
      vi.stubEnv("DATABASE_URL", "file:./data/vibelms.db?mode=rwc&cache=shared");
      expect(getDatabaseFilePath()).toBe(path.resolve(process.cwd(), "./data/vibelms.db"));

      vi.stubEnv("DATABASE_URL", "file:/app/data/vibelms.db?connection_limit=1");
      expect(getDatabaseFilePath()).toBe(path.resolve(process.cwd(), "/app/data/vibelms.db"));

      vi.stubEnv("DATABASE_URL", "file:./data/plain.db");
      expect(getDatabaseFilePath()).toBe(path.resolve(process.cwd(), "./data/plain.db"));
    });
  });

  describe("resolveAppOrigin placeholder APP_URL handling", () => {
    it("ignores .env.example placeholder APP_URL when a real DOMAIN is configured", () => {
      vi.stubEnv("APP_URL", "https://lms.example.com");
      vi.stubEnv("DOMAIN", "lms.baophan.id.vn");
      expect(resolveAppOrigin(null, { strict: true })).toBe("https://lms.baophan.id.vn");

      vi.stubEnv("APP_URL", "http://lms.example.com/");
      vi.stubEnv("DOMAIN", "lms.school.edu.vn");
      expect(resolveAppOrigin(null, { strict: true })).toBe("https://lms.school.edu.vn");
    });

    it("still honors non-placeholder explicit APP_URL over DOMAIN", () => {
      vi.stubEnv("APP_URL", "https://portal.custom.org/");
      vi.stubEnv("DOMAIN", "other.custom.org");
      expect(resolveAppOrigin(null, { strict: true })).toBe("https://portal.custom.org");
    });

    it("still returns placeholder APP_URL when no real DOMAIN is set", () => {
      vi.stubEnv("APP_URL", "https://lms.example.com");
      vi.stubEnv("DOMAIN", "");
      expect(resolveAppOrigin(null, { strict: true })).toBe("https://lms.example.com");
    });
  });

  describe("Finite positive env-var parsing (tts-prewarm & kokoro-pool)", () => {
    it("rejects empty, non-numeric, zero, and negative TTS_CACHE_MAX_MB values", () => {
      const defaultBytes = DEFAULT_TTS_CACHE_MAX_MB * 1024 * 1024;
      expect(parseTtsCacheMaxBytes({})).toBe(defaultBytes);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "" })).toBe(defaultBytes);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "   " })).toBe(defaultBytes);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "abc" })).toBe(defaultBytes);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "1500mb" })).toBe(defaultBytes);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "-5" })).toBe(defaultBytes);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "0" })).toBe(defaultBytes);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "NaN" })).toBe(defaultBytes);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "Infinity" })).toBe(defaultBytes);
    });

    it("accepts valid TTS_CACHE_MAX_MB overrides and enforces minimum floor", () => {
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "1500" })).toBe(1500 * 1024 * 1024);
      expect(parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "10" })).toBe(
        MIN_TTS_CACHE_MAX_MB * 1024 * 1024,
      );
      expect(
        parseTtsCacheMaxBytes({ TTS_CACHE_MAX_MB: "", KOKORO_CACHE_MAX_MB: "1200" }),
      ).toBe(1200 * 1024 * 1024);
    });

    it("rejects empty, non-numeric, zero, and negative KOKORO_IDLE_TIMEOUT_SEC values", () => {
      const defaultMs = DEFAULT_KOKORO_IDLE_TIMEOUT_SEC * 1000;
      expect(parseKokoroIdleTimeoutMs(undefined)).toBe(defaultMs);
      expect(parseKokoroIdleTimeoutMs("")).toBe(defaultMs);
      expect(parseKokoroIdleTimeoutMs("abc")).toBe(defaultMs);
      expect(parseKokoroIdleTimeoutMs("-5")).toBe(defaultMs);
      expect(parseKokoroIdleTimeoutMs("0")).toBe(defaultMs);
      expect(parseKokoroIdleTimeoutMs("Infinity")).toBe(defaultMs);
    });

    it("accepts valid KOKORO_IDLE_TIMEOUT_SEC overrides and clamps to minimum", () => {
      expect(parseKokoroIdleTimeoutMs("900")).toBe(900_000);
      expect(parseKokoroIdleTimeoutMs("10")).toBe(MIN_KOKORO_IDLE_TIMEOUT_SEC * 1000);
    });
  });

  describe("pruneCacheDirectory active .tmp preservation", () => {
    it("deletes completed cache files and stale .tmp files while preserving fresh .tmp files", async () => {
      const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-prune-cache-"));
      try {
        const completedWav = path.join(tmpDir, "kokoro-gb-1234.wav");
        const freshTmp = path.join(tmpDir, "kokoro-gb-active.wav.tmp");
        const freshGsTmp = path.join(tmpDir, "doc-1.pdf.123.gs.tmp");
        const staleTmp = path.join(tmpDir, "kokoro-gb-orphan.wav.tmp");

        await fsp.writeFile(completedWav, "completed-audio-bytes");
        await fsp.writeFile(freshTmp, "in-flight-tts");
        await fsp.writeFile(freshGsTmp, "in-flight-gs");
        await fsp.writeFile(staleTmp, "abandoned-tmp");

        const tenMinutesAgo = new Date(Date.now() - 10 * 60_000);
        await fsp.utimes(staleTmp, tenMinutesAgo, tenMinutesAgo);

        const res = await pruneCacheDirectory(tmpDir);
        expect(res.deletedCount).toBe(2);
        expect(res.freedBytes).toBe("completed-audio-bytes".length + "abandoned-tmp".length);

        const remaining = (await fsp.readdir(tmpDir)).sort();
        expect(remaining).toEqual(["doc-1.pdf.123.gs.tmp", "kokoro-gb-active.wav.tmp"]);
      } finally {
        await fsp.rm(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe("Backup HEAD handler & cleanup helpers", () => {
    it("returns 405 Method Not Allowed with Allow: GET for HEAD /api/admin/backup", () => {
      const res = backupHead();
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toBe("GET");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    });

    it("sweeps stale shadowing and ASR wav temp files while keeping fresh ones", async () => {
      const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-shadow-sweep-"));
      try {
        const staleShadow = path.join(tmpDir, "vibelms-shadow-old.webm");
        const staleAsr = path.join(tmpDir, "vibelms-asr-old.wav");
        const freshShadow = path.join(tmpDir, "vibelms-shadow-new.webm");
        const unrelated = path.join(tmpDir, "other-file.tmp");

        await fsp.writeFile(staleShadow, "old");
        await fsp.writeFile(staleAsr, "old");
        await fsp.writeFile(freshShadow, "new");
        await fsp.writeFile(unrelated, "keep");

        const past = new Date(Date.now() - 60 * 60_000);
        await fsp.utimes(staleShadow, past, past);
        await fsp.utimes(staleAsr, past, past);
        await fsp.utimes(unrelated, past, past);

        const removed = await sweepStaleShadowingTmpFiles(30 * 60_000, tmpDir);
        expect(removed).toBe(2);
        const remaining = (await fsp.readdir(tmpDir)).sort();
        expect(remaining).toEqual(["other-file.tmp", "vibelms-shadow-new.webm"]);
      } finally {
        await fsp.rm(tmpDir, { recursive: true, force: true });
      }
    });

    it("abortAllDriveUploadSessions clears active upload sessions cleanly", () => {
      const session = createDriveUploadSession({
        userId: "shutdown-test-user",
        category: "VIDEO",
        originalName: "demo.mp4",
        safeExt: ".mp4",
        mimeType: "video/mp4",
        sizeBytes: 1024,
        folderId: "folder-abc",
        uploadUri: "https://example.invalid/upload/shutdown-test",
        expectedHeaderBytes: Buffer.from([0, 0, 0, 0x18]),
        materialMeta: null,
      });
      expect(getDriveUploadSession(session.id)).not.toBeNull();
      const aborted = abortAllDriveUploadSessions();
      expect(aborted).toBeGreaterThanOrEqual(1);
      expect(getDriveUploadSession(session.id)).toBeNull();
    });
  });
});
