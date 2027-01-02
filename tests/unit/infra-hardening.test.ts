import { execFileSync } from "node:child_process";
import fs from "node:fs";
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

  describe("Docker pinning, Kokoro checksums & runner slimming (#28)", () => {
    const repoRoot = process.cwd();

    it("pins Caddy and Gotenberg tags in docker-compose.yml", async () => {
      const compose = await fsp.readFile(path.join(repoRoot, "docker-compose.yml"), "utf8");
      expect(compose).toContain("image: caddy:2.11-alpine");
      expect(compose).not.toMatch(/image:\s*caddy:2-alpine\b/);
      expect(compose).toContain("image: gotenberg/gotenberg:8.38");
      expect(compose).not.toMatch(/image:\s*gotenberg\/gotenberg:8\s*$/m);
    });

    it("verifies Kokoro model SHA-256 checksums and cleans corrupt temp files in Dockerfile and setup-kokoro.sh", async () => {
      const dockerfile = await fsp.readFile(path.join(repoRoot, "Dockerfile"), "utf8");
      const setupKokoro = await fsp.readFile(path.join(repoRoot, "scripts", "setup-kokoro.sh"), "utf8");

      const onnxSha = "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb";
      const voicesSha = "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d";

      expect(dockerfile).toContain(onnxSha);
      expect(dockerfile).toContain(voicesSha);
      expect(dockerfile).toContain("sha256sum -c -");
      expect(dockerfile).toContain(".tmp");

      expect(setupKokoro).toContain(onnxSha);
      expect(setupKokoro).toContain(voicesSha);
      expect(setupKokoro).toContain("sha256sum");
      expect(setupKokoro).toContain("shasum -a 256");
      expect(setupKokoro).toContain('rm -f "$ACTIVE_TMP"');
    });

    it("preserves npm ci, src/lib copy, and prunes devDependencies in Dockerfile runner", async () => {
      const dockerfile = await fsp.readFile(path.join(repoRoot, "Dockerfile"), "utf8");
      expect(dockerfile).toContain("npm ci --legacy-peer-deps");
      expect(dockerfile).toContain("npm prune --omit=dev --legacy-peer-deps");
      expect(dockerfile).toContain("COPY --from=build /app/src/lib ./src/lib");
    });

    it("keeps all shell scripts in LF line endings and includes verify-backup-restore.sh in CI syntax check", async () => {
      const scriptsDir = path.join(repoRoot, "scripts");
      const entries = await fsp.readdir(scriptsDir);
      const shFiles = entries.filter((name) => name.endsWith(".sh"));
      expect(shFiles).toContain("backup-db.sh");
      expect(shFiles).toContain("verify-backup-restore.sh");
      expect(shFiles).toContain("setup-kokoro.sh");

      for (const file of shFiles) {
        const content = await fsp.readFile(path.join(scriptsDir, file), "utf8");
        expect(content, `${file} must use LF line endings`).not.toContain("\r\n");
      }

      const workflow = await fsp.readFile(
        path.join(repoRoot, ".github", "workflows", "ci-deploy.yml"),
        "utf8",
      );
      expect(workflow).toContain("scripts/verify-backup-restore.sh");
    });
  });

  describe("Off-host encrypted backups & restore verification (#31)", () => {
    const repoRoot = process.cwd();

    function findBashBinary(): string | null {
      const candidates =
        process.platform === "win32"
          ? ["C:\\Program Files\\Git\\bin\\bash.exe", "C:\\Program Files\\Git\\usr\\bin\\bash.exe"]
          : ["/usr/bin/bash", "/bin/bash"];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
      }
      try {
        const found = execFileSync(process.platform === "win32" ? "where" : "which", ["bash"], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        })
          .trim()
          .split(/\r?\n/)[0];
        if (found && fs.existsSync(found)) return found;
      } catch {
        // bash unavailable
      }
      return null;
    }

    function bashHasTools(bashBin: string, tools: string[]): boolean {
      try {
        execFileSync(
          bashBin,
          ["-c", tools.map((t) => `command -v ${t} >/dev/null 2>&1`).join(" && ")],
          { stdio: "ignore" },
        );
        return true;
      } catch {
        return false;
      }
    }

    it("documents off-host rclone/GPG variables and restore drill in .env.example and DEPLOYMENT.md", async () => {
      const envExample = await fsp.readFile(path.join(repoRoot, ".env.example"), "utf8");
      const deploymentMd = await fsp.readFile(path.join(repoRoot, "DEPLOYMENT.md"), "utf8");

      for (const doc of [envExample, deploymentMd]) {
        expect(doc).toContain("BACKUP_OFFHOST_ENABLED");
        expect(doc).toContain("RCLONE_REMOTE");
        expect(doc).toContain("BACKUP_ENCRYPT_PASSPHRASE_FILE");
      }

      expect(deploymentMd).toContain("rclone crypt");
      expect(deploymentMd).toContain("data/.secret-key");
      expect(deploymentMd).toContain("DRIVE_ENCRYPTION_KEY");
      expect(deploymentMd).toContain("verify-backup-restore.sh");
    });

    it("passes bash -n / sh -n syntax checks when bash is available", () => {
      const bashBin = findBashBinary();
      if (!bashBin) return;

      execFileSync(
        bashBin,
        [
          "-c",
          "sh -n scripts/docker-entrypoint.sh && bash -n scripts/deploy.sh scripts/backup-db.sh scripts/setup-kokoro.sh scripts/verify-backup-restore.sh",
        ],
        { cwd: repoRoot, stdio: "pipe" },
      );
    });

    it("runs encrypted off-host backup sync and restores/verifies via verify-backup-restore.sh", async () => {
      const bashBin = findBashBinary();
      if (!bashBin || !bashHasTools(bashBin, ["sqlite3", "gzip"])) return;

      const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-m6-backup-"));
      try {
        const appDir = path.join(tmpRoot, "app");
        const dataDir = path.join(appDir, "data");
        const backupDir = path.join(appDir, "backups");
        const uploadsDir = path.join(dataDir, "uploads");
        const remoteRoot = path.join(tmpRoot, "mock-remote");
        const mockBinDir = path.join(tmpRoot, "mock-bin");
        const passphraseFile = path.join(tmpRoot, "passphrase.txt");
        const gnupgHome = path.join(tmpRoot, "gnupg");
        const rcloneLogFile = path.join(tmpRoot, "rclone-calls.log");

        await fsp.mkdir(path.join(uploadsDir, "tts"), { recursive: true });
        await fsp.mkdir(path.join(uploadsDir, "previews"), { recursive: true });
        await fsp.mkdir(path.join(uploadsDir, ".tmp"), { recursive: true });
        await fsp.mkdir(path.join(uploadsDir, ".drive-sessions"), { recursive: true });
        await fsp.mkdir(backupDir, { recursive: true });
        await fsp.mkdir(remoteRoot, { recursive: true });
        await fsp.mkdir(mockBinDir, { recursive: true });
        await fsp.mkdir(gnupgHome, { recursive: true, mode: 0o700 });

        await fsp.writeFile(path.join(dataDir, ".secret-key"), "super-secret-drive-key-material", "utf8");
        await fsp.writeFile(path.join(uploadsDir, "lesson.txt"), "keep-me", "utf8");
        await fsp.writeFile(path.join(uploadsDir, "tts", "skip.mp3"), "tts-cache", "utf8");
        await fsp.writeFile(path.join(uploadsDir, "previews", "skip.pdf"), "preview-cache", "utf8");
        await fsp.writeFile(path.join(uploadsDir, ".tmp", "skip.tmp"), "temp-upload", "utf8");
        await fsp.writeFile(path.join(uploadsDir, ".drive-sessions", "s1.json"), "{}", "utf8");
        await fsp.writeFile(passphraseFile, "test-passphrase-123\n", "utf8");

        const dbPath = path.join(dataDir, "vibelms.db").replace(/\\/g, "/");
        execFileSync(
          bashBin,
          [
            "-c",
            `sqlite3 "${dbPath}" "CREATE TABLE User (id TEXT PRIMARY KEY, email TEXT NOT NULL); INSERT INTO User VALUES ('u1', 'admin@example.com');"`,
          ],
          { stdio: "pipe" },
        );

        // Deterministic mock flock & rclone; use real gpg if available, else mock gpg
        await fsp.writeFile(
          path.join(mockBinDir, "flock"),
          "#!/usr/bin/env bash\nexit 0\n",
          "utf8",
        );
        const hasRealGpg = bashHasTools(bashBin, ["gpg"]);
        if (!hasRealGpg) {
          await fsp.writeFile(
            path.join(mockBinDir, "gpg"),
            `#!/usr/bin/env bash
set -euo pipefail
mode=""
out=""
passfile=""
input=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --symmetric) mode="enc"; shift ;;
    --decrypt) mode="dec"; shift ;;
    --batch|--yes) shift ;;
    --cipher-algo|--pinentry-mode) shift 2 ;;
    --passphrase-file) passfile="$2"; shift 2 ;;
    -o) out="$2"; shift 2 ;;
    *) input="$1"; shift ;;
  esac
done
[ -s "$passfile" ] || exit 2
if [ "$mode" = "enc" ]; then
  { printf 'VIBE_GPG_V1:'; cat "$input"; } > "$out"
elif [ "$mode" = "dec" ]; then
  head_bytes=$(dd if="$input" bs=12 count=1 2>/dev/null || true)
  [ "$head_bytes" = "VIBE_GPG_V1:" ] || exit 3
  dd if="$input" bs=12 skip=1 of="$out" 2>/dev/null
else
  exit 4
fi
`,
            "utf8",
          );
        }
        const remoteRootPosix = remoteRoot.replace(/\\/g, "/");
        const rcloneLogPosix = rcloneLogFile.replace(/\\/g, "/");
        await fsp.writeFile(
          path.join(mockBinDir, "rclone"),
          `#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob dotglob
echo "$*" >> "${rcloneLogPosix}"
cmd="$1"
shift
resolve_dest() {
  local raw="$1"
  local rel="\${raw#mockremote:vibelms-backups}"
  rel="\${rel#/}"
  echo "${remoteRootPosix}/\${rel}"
}
case "$cmd" in
  copy)
    src="$1"; dest=$(resolve_dest "$2"); shift 2
    mkdir -p "$dest"
    if [ -f "$src" ]; then
      cp -f "$src" "$dest/"
    elif [ -d "$src" ]; then
      for f in "$src"/*; do
        if [ -f "$f" ]; then
          cp -f "$f" "$dest/"
        fi
      done
    fi
    ;;
  copyto)
    src=$(resolve_dest "$1"); dest="$2"
    cp -f "$src" "$dest"
    ;;
  sync)
    src="$1"; dest=$(resolve_dest "$2")
    mkdir -p "$dest"
    if [ -f "$src/lesson.txt" ]; then
      cp -f "$src/lesson.txt" "$dest/"
    fi
    ;;
  lsf)
    target=$(resolve_dest "$1")
    if [ -d "$target" ]; then
      ls -1 "$target"
    fi
    ;;
  *)
    exit 5
    ;;
esac
`,
          "utf8",
        );

        if (process.platform !== "win32") {
          for (const bin of hasRealGpg ? ["flock", "rclone"] : ["flock", "gpg", "rclone"]) {
            await fsp.chmod(path.join(mockBinDir, bin), 0o755);
          }
        }

        const mockBinPosix = mockBinDir.replace(/\\/g, "/");
        const appDirPosix = appDir.replace(/\\/g, "/");
        const dataDirPosix = dataDir.replace(/\\/g, "/");
        const backupDirPosix = backupDir.replace(/\\/g, "/");
        const passphrasePosix = passphraseFile.replace(/\\/g, "/");
        const gnupgHomePosix =
          process.platform === "win32"
            ? gnupgHome.replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`).replace(/\\/g, "/")
            : gnupgHome;

        const env = {
          ...process.env,
          PATH: `${mockBinPosix}${path.delimiter}${process.env.PATH ?? ""}`,
          GNUPGHOME: gnupgHomePosix,
          APP_DIR: appDirPosix,
          DATA_DIR: dataDirPosix,
          BACKUP_DIR: backupDirPosix,
          COMPOSE_FILE: path.join(appDir, "nonexistent-compose.yml").replace(/\\/g, "/"),
          BACKUP_OFFHOST_ENABLED: "true",
          RCLONE_REMOTE: "mockremote:vibelms-backups",
          BACKUP_ENCRYPT_PASSPHRASE_FILE: passphrasePosix,
        };

        // 1. Run backup-db.sh with off-host GPG encryption + rclone sync
        execFileSync(bashBin, ["scripts/backup-db.sh"], {
          cwd: repoRoot,
          env,
          stdio: "pipe",
        });

        const localBackups = (await fsp.readdir(backupDir)).filter((f) => f.endsWith(".db.gz"));
        expect(localBackups).toHaveLength(1);

        const remoteDbFiles = await fsp.readdir(path.join(remoteRoot, "db"));
        expect(remoteDbFiles).toEqual([`${localBackups[0]}.gpg`]);
        const remoteSecretFiles = await fsp.readdir(path.join(remoteRoot, "secrets"));
        expect(remoteSecretFiles).toEqual([".secret-key.gpg"]);

        const rcloneLog = await fsp.readFile(rcloneLogFile, "utf8");
        expect(rcloneLog).toContain('--exclude tts/**');
        expect(rcloneLog).toContain('--exclude previews/**');
        expect(rcloneLog).toContain('--exclude .tmp/**');
        expect(rcloneLog).toContain('--exclude .drive-sessions/**');
        expect(rcloneLog).toContain("--fast-list");

        // 2. Verify latest local .db.gz restore
        const localVerifyOut = execFileSync(bashBin, ["scripts/verify-backup-restore.sh"], {
          cwd: repoRoot,
          env,
          encoding: "utf8",
        });
        expect(localVerifyOut).toContain("passed PRAGMA integrity_check and schema verification");

        // 3. Verify explicit file restore
        const explicitPathPosix = path.join(backupDir, localBackups[0]).replace(/\\/g, "/");
        const explicitOut = execFileSync(
          bashBin,
          ["scripts/verify-backup-restore.sh", explicitPathPosix],
          { cwd: repoRoot, env, encoding: "utf8" },
        );
        expect(explicitOut).toContain("passed PRAGMA integrity_check and schema verification");

        // 4. Verify --from-remote encrypted .gpg restore
        const remoteVerifyOut = execFileSync(
          bashBin,
          ["scripts/verify-backup-restore.sh", "--from-remote"],
          { cwd: repoRoot, env, encoding: "utf8" },
        );
        expect(remoteVerifyOut).toContain("passed PRAGMA integrity_check and schema verification");

        // 5. Verify missing User table fails non-zero
        const badDb = path.join(tmpRoot, "no-user.db").replace(/\\/g, "/");
        const badGz = path.join(tmpRoot, "vibelms-bad.db.gz");
        execFileSync(
          bashBin,
          [
            "-c",
            `sqlite3 "${badDb}" "CREATE TABLE Other (id TEXT);" && gzip -c "${badDb}" > "${badGz.replace(/\\/g, "/")}"`,
          ],
          { stdio: "pipe" },
        );
        expect(() =>
          execFileSync(
            bashBin,
            ["scripts/verify-backup-restore.sh", badGz.replace(/\\/g, "/")],
            { cwd: repoRoot, env, stdio: "pipe" },
          ),
        ).toThrow();
      } finally {
        await fsp.rm(tmpRoot, { recursive: true, force: true });
      }
    }, 20_000);

    it("loads backup variables from APP_DIR/.env when unset while preserving explicit caller env overrides", async () => {
      const bashBin = findBashBinary();
      if (!bashBin || !bashHasTools(bashBin, ["sqlite3", "gzip"])) return;

      const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-m6-dotenv-"));
      try {
        const appDir = path.join(tmpRoot, "app");
        const dataDir = path.join(appDir, "data");
        const backupDir = path.join(appDir, "backups");
        const uploadsDir = path.join(dataDir, "uploads");
        const remoteRoot = path.join(tmpRoot, "mock-remote");
        const overrideRemoteRoot = path.join(tmpRoot, "override-remote");
        const mockBinDir = path.join(tmpRoot, "mock-bin");
        const injectedMarker = path.join(tmpRoot, "should-not-exist");

        await fsp.mkdir(uploadsDir, { recursive: true });
        await fsp.mkdir(backupDir, { recursive: true });
        await fsp.mkdir(remoteRoot, { recursive: true });
        await fsp.mkdir(overrideRemoteRoot, { recursive: true });
        await fsp.mkdir(mockBinDir, { recursive: true });

        const dbPath = path.join(dataDir, "vibelms.db").replace(/\\/g, "/");
        execFileSync(
          bashBin,
          [
            "-c",
            `sqlite3 "${dbPath}" "CREATE TABLE User (id TEXT PRIMARY KEY); INSERT INTO User VALUES ('u1');"`,
          ],
          { stdio: "pipe" },
        );

        await fsp.writeFile(
          path.join(mockBinDir, "flock"),
          "#!/usr/bin/env bash\nexit 0\n",
          "utf8",
        );

        const remoteRootPosix = remoteRoot.replace(/\\/g, "/");
        const overrideRemoteRootPosix = overrideRemoteRoot.replace(/\\/g, "/");
        await fsp.writeFile(
          path.join(mockBinDir, "rclone"),
          `#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob dotglob
cmd="$1"; shift
resolve_dest() {
  local raw="$1"
  case "$raw" in
    mockremote:from-dotenv/*)
      echo "${remoteRootPosix}/\${raw#mockremote:from-dotenv/}"
      ;;
    mockremote:caller-override/*)
      echo "${overrideRemoteRootPosix}/\${raw#mockremote:caller-override/}"
      ;;
    *)
      exit 6
      ;;
  esac
}
case "$cmd" in
  copy)
    src="$1"; dest=$(resolve_dest "$2")
    mkdir -p "$dest"
    if [ -f "$src" ]; then
      cp -f "$src" "$dest/"
    elif [ -d "$src" ]; then
      for f in "$src"/*; do
        [ -f "$f" ] && cp -f "$f" "$dest/"
      done
    fi
    ;;
  copyto)
    src=$(resolve_dest "$1"); dest="$2"
    cp -f "$src" "$dest"
    ;;
  sync)
    mkdir -p "$(resolve_dest "$2")"
    ;;
  lsf)
    target=$(resolve_dest "$1")
    [ -d "$target" ] && ls -1 "$target"
    ;;
  *) exit 5 ;;
esac
`,
          "utf8",
        );

        if (process.platform !== "win32") {
          await fsp.chmod(path.join(mockBinDir, "flock"), 0o755);
          await fsp.chmod(path.join(mockBinDir, "rclone"), 0o755);
        }

        const envContent = [
          `# Backup config from .env`,
          `BACKUP_OFFHOST_ENABLED="true"`,
          `RCLONE_REMOTE='mockremote:from-dotenv'`,
          `UNRELATED_SECRET="$(touch ${injectedMarker.replace(/\\/g, "/")})"`,
          ``,
        ].join("\n");
        await fsp.writeFile(path.join(appDir, ".env"), envContent, "utf8");

        const baseEnv: NodeJS.ProcessEnv = { ...process.env };
        delete baseEnv.BACKUP_OFFHOST_ENABLED;
        delete baseEnv.RCLONE_REMOTE;
        delete baseEnv.BACKUP_ENCRYPT_PASSPHRASE_FILE;
        delete baseEnv.BACKUP_DIR;
        delete baseEnv.DATA_DIR;
        delete baseEnv.DB_PATH;
        delete baseEnv.DRIVE_ENCRYPTION_KEY;
        delete baseEnv.RETENTION_DAYS;

        const mockBinPosix = mockBinDir.replace(/\\/g, "/");
        const appDirPosix = appDir.replace(/\\/g, "/");

        // 1. Cron-style invocation: BACKUP_OFFHOST_ENABLED & RCLONE_REMOTE loaded from APP_DIR/.env
        execFileSync(bashBin, ["scripts/backup-db.sh"], {
          cwd: repoRoot,
          env: {
            ...baseEnv,
            PATH: `${mockBinPosix}${path.delimiter}${process.env.PATH ?? ""}`,
            APP_DIR: appDirPosix,
            COMPOSE_FILE: path.join(appDir, "nonexistent-compose.yml").replace(/\\/g, "/"),
          },
          stdio: "pipe",
        });

        expect(fs.existsSync(injectedMarker)).toBe(false);
        const dotenvRemoteFiles = await fsp.readdir(path.join(remoteRoot, "db"));
        expect(dotenvRemoteFiles.some((f) => f.endsWith(".db.gz"))).toBe(true);

        // verify-backup-restore.sh --from-remote without RCLONE_REMOTE in env reads APP_DIR/.env
        const dotenvVerifyOut = execFileSync(
          bashBin,
          ["scripts/verify-backup-restore.sh", "--from-remote"],
          {
            cwd: repoRoot,
            env: {
              ...baseEnv,
              PATH: `${mockBinPosix}${path.delimiter}${process.env.PATH ?? ""}`,
              APP_DIR: appDirPosix,
            },
            encoding: "utf8",
          },
        );
        expect(dotenvVerifyOut).toContain("passed PRAGMA integrity_check and schema verification");

        // 2. Explicit caller env override wins over APP_DIR/.env
        execFileSync(bashBin, ["scripts/backup-db.sh"], {
          cwd: repoRoot,
          env: {
            ...baseEnv,
            PATH: `${mockBinPosix}${path.delimiter}${process.env.PATH ?? ""}`,
            APP_DIR: appDirPosix,
            COMPOSE_FILE: path.join(appDir, "nonexistent-compose.yml").replace(/\\/g, "/"),
            RCLONE_REMOTE: "mockremote:caller-override",
          },
          stdio: "pipe",
        });

        const overrideRemoteFiles = await fsp.readdir(path.join(overrideRemoteRoot, "db"));
        expect(overrideRemoteFiles.some((f) => f.endsWith(".db.gz"))).toBe(true);
      } finally {
        await fsp.rm(tmpRoot, { recursive: true, force: true });
      }
    }, 20_000);
  });
});
