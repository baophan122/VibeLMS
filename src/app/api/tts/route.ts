import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { spawn, type ChildProcess } from "node:child_process";
import { NextResponse } from "next/server";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import { getUploadDir } from "@/lib/env";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  buildTtsCacheFilename,
  findKokoroFiles,
  resolveKokoroVoice,
  type TtsAccent,
} from "@/lib/vocab/kokoro-config";

const PIPER_VOICES: Record<TtsAccent, string> = {
  gb: "en_GB-alba-medium.onnx",
  us: "en_US-lessac-medium.onnx",
};

const MAX_TTS_CACHE_BYTES =
  Math.max(50, Number(process.env.TTS_CACHE_MAX_MB ?? process.env.PIPER_CACHE_MAX_MB ?? "500")) *
  1024 *
  1024;
const KOKORO_IDLE_TIMEOUT_MS =
  Math.max(30, Number(process.env.KOKORO_IDLE_TIMEOUT_SEC ?? "300")) * 1000;

const inflight = new Map<string, Promise<{ wav: Buffer; engine: string }>>();
let lastCachePruneAt = 0;

function resolvePythonExecutable(): string {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  if (process.platform === "win32") {
    const winDefault = "C:\\Users\\Admin\\AppData\\Local\\Programs\\Python\\Python312\\python.exe";
    if (fs.existsSync(/*turbopackIgnore: true*/ winDefault)) return winDefault;
    return "python";
  }
  return "python3";
}

function getPiperModelPath(voice: TtsAccent): string {
  const file = PIPER_VOICES[voice] ?? PIPER_VOICES.gb;
  const baseDir = process.env.PIPER_MODEL_DIR
    ? path.resolve(/*turbopackIgnore: true*/ process.env.PIPER_MODEL_DIR)
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data", "piper");
  return path.join(/*turbopackIgnore: true*/ baseDir, file);
}

async function pruneTtsCacheIfNeeded(cacheDir: string): Promise<void> {
  const now = Date.now();
  if (now - lastCachePruneAt < 10 * 60_000) return;
  lastCachePruneAt = now;
  try {
    const names = await fsp.readdir(cacheDir);
    const entries: Array<{ full: string; size: number; mtimeMs: number }> = [];
    let total = 0;
    for (const name of names) {
      if (!name.endsWith(".wav")) continue;
      const full = path.join(cacheDir, name);
      const st = await fsp.stat(full).catch(() => null);
      if (!st) continue;
      total += st.size;
      entries.push({ full, size: st.size, mtimeMs: st.mtimeMs });
    }
    if (total <= MAX_TTS_CACHE_BYTES) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const e of entries) {
      if (total <= MAX_TTS_CACHE_BYTES * 0.85) break;
      await fsp.unlink(e.full).catch(() => {});
      total -= e.size;
    }
  } catch {
    // Non-fatal cache maintenance
  }
}

/**
 * Lazy-started, idle-unloading Kokoro-82M ONNX worker.
 * Stays warm across consecutive requests for fast synthesis (~0.2-0.5s),
 * and exits automatically after KOKORO_IDLE_TIMEOUT_MS so idle RAM drops to 0 MB.
 */
class KokoroWorkerPool {
  private child: ChildProcess | null = null;
  private readyPromise: Promise<void> | null = null;
  private pendingLineResolver: ((line: string) => void) | null = null;
  private pendingLineRejecter: ((err: Error) => void) | null = null;
  private queue: Promise<void> = Promise.resolve();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private modelKey = "";

  private clearIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleShutdown() {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      this.shutdown();
    }, KOKORO_IDLE_TIMEOUT_MS);
    this.idleTimer.unref?.();
  }

  private rejectPending(err: Error) {
    if (this.pendingLineRejecter) {
      const fn = this.pendingLineRejecter;
      this.pendingLineResolver = null;
      this.pendingLineRejecter = null;
      fn(err);
    }
  }

  private shutdown(reason?: Error) {
    this.clearIdleTimer();
    const proc = this.child;
    this.child = null;
    this.readyPromise = null;
    this.modelKey = "";
    this.rejectPending(reason ?? new Error("Kokoro worker was shut down"));
    if (proc && proc.exitCode === null && proc.signalCode === null) {
      try {
        proc.stdin?.end();
      } catch {}
      try {
        proc.kill("SIGTERM");
      } catch {}
      const killTimer = setTimeout(() => {
        if (proc.exitCode === null && proc.signalCode === null) {
          try {
            proc.kill("SIGKILL");
          } catch {}
        }
      }, 3_000);
      killTimer.unref?.();
      proc.once("exit", () => clearTimeout(killTimer));
    }
  }

  private ensureStarted(modelPath: string, voicesPath: string): Promise<void> {
    const key = `${modelPath}|${voicesPath}`;
    if (
      this.child &&
      this.child.exitCode === null &&
      this.child.signalCode === null &&
      this.readyPromise &&
      this.modelKey === key
    ) {
      return this.readyPromise;
    }
    this.shutdown();

    const workerScript = path.resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      "scripts",
      "kokoro_worker.py",
    );
    if (!fs.existsSync(/*turbopackIgnore: true*/ workerScript)) {
      return Promise.reject(new Error("Kokoro worker script not found"));
    }

    const py = resolvePythonExecutable();
    const cpuThreads = process.env.KOKORO_CPU_THREADS || "2";
    const proc = spawn(/*turbopackIgnore: true*/ py, [workerScript, modelPath, voicesPath], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: {
        ...process.env,
        OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || cpuThreads,
        OPENBLAS_NUM_THREADS: process.env.OPENBLAS_NUM_THREADS || cpuThreads,
        MKL_NUM_THREADS: process.env.MKL_NUM_THREADS || cpuThreads,
        ORT_NUM_THREADS: process.env.ORT_NUM_THREADS || cpuThreads,
      },
    });
    this.child = proc;
    this.modelKey = key;

    let stderrBuf = "";
    proc.stderr?.on("data", (chunk) => {
      stderrBuf = (stderrBuf + String(chunk)).slice(-2000);
    });

    // Guard against unhandled EPIPE if the Python worker exits mid-write
    proc.stdin?.on("error", (err) => {
      if (this.child !== proc) return;
      this.shutdown(err);
    });

    const rl = readline.createInterface({ input: proc.stdout! });

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const startTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          if (this.child === proc) {
            this.shutdown();
          }
          reject(new Error(`Kokoro worker startup timed out. ${stderrBuf.trim()}`));
        }
      }, 30_000);

      rl.on("line", (line) => {
        if (this.child !== proc) return;
        if (!settled) {
          try {
            const msg = JSON.parse(line);
            if (msg.ready) {
              settled = true;
              clearTimeout(startTimeout);
              resolve();
              return;
            }
          } catch {
            // ignore non-JSON startup noise
          }
          return;
        }
        if (this.pendingLineResolver) {
          const fn = this.pendingLineResolver;
          this.pendingLineResolver = null;
          this.pendingLineRejecter = null;
          fn(line);
        }
      });

      proc.on("error", (err) => {
        clearTimeout(startTimeout);
        if (!settled) {
          settled = true;
          reject(err);
        }
        if (this.child !== proc) return;
        this.child = null;
        this.readyPromise = null;
        this.modelKey = "";
        if (this.pendingLineRejecter) {
          const fn = this.pendingLineRejecter;
          this.pendingLineResolver = null;
          this.pendingLineRejecter = null;
          fn(err);
        }
      });

      proc.on("close", (code) => {
        clearTimeout(startTimeout);
        rl.close();
        const err = new Error(stderrBuf.trim() || `Kokoro worker exited with code ${code}`);
        if (!settled) {
          settled = true;
          reject(err);
        }
        if (this.child !== proc) return;
        this.child = null;
        this.readyPromise = null;
        this.modelKey = "";
        if (this.pendingLineRejecter) {
          const fn = this.pendingLineRejecter;
          this.pendingLineResolver = null;
          this.pendingLineRejecter = null;
          fn(err);
        }
      });
    });

    return this.readyPromise;
  }

  synthesize(params: {
    modelPath: string;
    voicesPath: string;
    text: string;
    voice: string;
    lang: string;
    outPath: string;
  }): Promise<void> {
    const run = async () => {
      this.clearIdleTimer();
      try {
        await this.ensureStarted(params.modelPath, params.voicesPath);
        const proc = this.child;
        if (!proc || !proc.stdin || proc.stdin.destroyed || proc.exitCode !== null || proc.signalCode !== null) {
          throw new Error("Kokoro worker is unavailable");
        }
        const responseLine = await new Promise<string>((resolve, reject) => {
          const reqTimeout = setTimeout(() => {
            this.shutdown(new Error("Kokoro synthesis timed out"));
          }, 30_000);

          this.pendingLineResolver = (line) => {
            clearTimeout(reqTimeout);
            resolve(line);
          };
          this.pendingLineRejecter = (err) => {
            clearTimeout(reqTimeout);
            reject(err);
          };

          try {
            proc.stdin!.write(
              JSON.stringify({
                text: params.text,
                voice: params.voice,
                lang: params.lang,
                speed: 1.0,
                outPath: params.outPath,
              }) + "\n",
            );
          } catch (writeErr) {
            const err =
              writeErr instanceof Error ? writeErr : new Error("Failed writing to Kokoro worker");
            this.shutdown(err);
          }
        });

        const parsed = JSON.parse(responseLine) as { ok?: boolean; error?: string };
        if (!parsed.ok) {
          throw new Error(parsed.error || "Kokoro synthesis failed");
        }
      } finally {
        if (this.child && this.child.exitCode === null && this.child.signalCode === null) {
          this.scheduleIdleShutdown();
        }
      }
    };

    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }
}

const kokoroPool = new KokoroWorkerPool();

async function synthesizeWithKokoro(
  text: string,
  accent: TtsAccent,
  files: { modelPath: string; voicesPath: string },
): Promise<Buffer> {
  const spec = resolveKokoroVoice(accent);
  const cacheDir = path.join(getUploadDir(), "tts");
  await fsp.mkdir(cacheDir, { recursive: true });
  const cachePath = path.join(
    cacheDir,
    buildTtsCacheFilename("kokoro", accent, spec.voice, text),
  );

  try {
    const cached = await fsp.readFile(cachePath);
    if (cached.length > 44) return cached;
  } catch {
    // Cache miss
  }

  const tempPath = `${cachePath}.${crypto.randomUUID()}.tmp`;
  try {
    await kokoroPool.synthesize({
      modelPath: files.modelPath,
      voicesPath: files.voicesPath,
      text,
      voice: spec.voice,
      lang: spec.lang,
      outPath: tempPath,
    });
    const wav = await fsp.readFile(tempPath);
    if (wav.length <= 44) {
      throw new Error("Kokoro produced an empty WAV file");
    }
    await fsp.rename(tempPath, cachePath).catch(async () => {
      await fsp.unlink(tempPath).catch(() => {});
    });
    void pruneTtsCacheIfNeeded(cacheDir);
    return wav;
  } catch (err) {
    await fsp.unlink(tempPath).catch(() => {});
    throw err;
  }
}

async function synthesizeWithPiperFallback(
  text: string,
  accent: TtsAccent,
  modelPath: string,
): Promise<Buffer> {
  const cacheDir = path.join(getUploadDir(), "tts");
  await fsp.mkdir(cacheDir, { recursive: true });
  const cachePath = path.join(
    cacheDir,
    buildTtsCacheFilename("piper", accent, PIPER_VOICES[accent], text),
  );

  try {
    const cached = await fsp.readFile(cachePath);
    if (cached.length > 44) return cached;
  } catch {
    // Cache miss
  }

  const tempPath = `${cachePath}.${crypto.randomUUID()}.tmp`;
  try {
    await new Promise<void>((resolve, reject) => {
      const py = resolvePythonExecutable();
      const child = spawn(
        /*turbopackIgnore: true*/ py,
        ["-m", "piper", "-m", modelPath, "-f", tempPath],
        { stdio: ["pipe", "ignore", "pipe"], windowsHide: true },
      );
      let stderr = "";
      child.stderr.on("data", (d) => {
        stderr += String(d);
      });
      child.on("error", (err) => reject(err));
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `Piper exited with code ${code}`));
      });
      child.stdin.on("error", () => {});
      child.stdin.write(text);
      child.stdin.end();
    });

    const wav = await fsp.readFile(tempPath);
    await fsp.rename(tempPath, cachePath).catch(async () => {
      await fsp.unlink(tempPath).catch(() => {});
    });
    void pruneTtsCacheIfNeeded(cacheDir);
    return wav;
  } catch (err) {
    await fsp.unlink(tempPath).catch(() => {});
    throw err;
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`tts:${user.id}`, 60, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many pronunciation requests. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const { searchParams } = new URL(request.url);
    const rawText = (searchParams.get("text") ?? "").replace(/[\r\n\t]+/g, " ").trim();
    const voiceParam = searchParams.get("voice");
    const accent: TtsAccent =
      voiceParam === "us" || voiceParam === "gb"
        ? voiceParam
        : (await getSiteSettings()).defaultVoiceAccent;

    if (!rawText || rawText.length > 240) {
      return NextResponse.json(
        { error: "Provide text between 1 and 240 characters." },
        { status: 400 },
      );
    }

    const kokoroFiles = findKokoroFiles();
    const piperModelPath = getPiperModelPath(accent);
    const hasPiper = fs.existsSync(/*turbopackIgnore: true*/ piperModelPath);

    if (!kokoroFiles && !hasPiper) {
      return NextResponse.json(
        {
          error: "Pronunciation audio is currently unavailable on the server.",
          fallback: "browser",
        },
        { status: 503 },
      );
    }

    const key = `${accent}:${rawText}`;
    let pending = inflight.get(key);
    if (!pending) {
      pending = (async () => {
        if (kokoroFiles) {
          try {
            const wav = await synthesizeWithKokoro(rawText, accent, kokoroFiles);
            return { wav, engine: `kokoro-${accent}` };
          } catch (kokoroErr) {
            console.error("[Kokoro TTS fallback]", kokoroErr);
            if (!hasPiper) throw kokoroErr;
          }
        }
        const wav = await synthesizeWithPiperFallback(rawText, accent, piperModelPath);
        return { wav, engine: `piper-${accent}` };
      })().finally(() => {
        inflight.delete(key);
      });
      inflight.set(key, pending);
    }

    const { wav, engine } = await pending;
    return new NextResponse(new Uint8Array(wav), {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Content-Length": String(wav.length),
        "Cache-Control": "private, max-age=86400, immutable",
        "X-TTS-Engine": engine,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
