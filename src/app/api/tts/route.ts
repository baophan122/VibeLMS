import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { NextResponse } from "next/server";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import { getUploadDir } from "@/lib/env";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit } from "@/lib/security/rate-limit";

const VOICES: Record<string, string> = {
  gb: "en_GB-alba-medium.onnx",
  us: "en_US-lessac-medium.onnx",
};

const MAX_CONCURRENT_PIPER = Math.max(1, Math.min(4, Number(process.env.PIPER_MAX_CONCURRENCY ?? "1")));
const MAX_TTS_CACHE_BYTES = Math.max(50, Number(process.env.PIPER_CACHE_MAX_MB ?? "500")) * 1024 * 1024;

let activeSpawns = 0;
const waitQueue: Array<() => void> = [];
const inflight = new Map<string, Promise<Buffer>>();
let lastCachePruneAt = 0;

function acquireSlot(): Promise<void> {
  if (activeSpawns < MAX_CONCURRENT_PIPER) {
    activeSpawns++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeSpawns++;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeSpawns = Math.max(0, activeSpawns - 1);
  const next = waitQueue.shift();
  if (next) next();
}

function resolvePythonExecutable(): string {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  if (process.platform === "win32") {
    const winDefault = "C:\\Users\\Admin\\AppData\\Local\\Programs\\Python\\Python312\\python.exe";
    if (fs.existsSync(winDefault)) return winDefault;
    return "python";
  }
  return "python3";
}

function getPiperModelPath(voice: string): string {
  const file = VOICES[voice] ?? VOICES.gb;
  const baseDir = process.env.PIPER_MODEL_DIR
    ? path.resolve(/*turbopackIgnore: true*/ process.env.PIPER_MODEL_DIR)
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data", "piper");
  return path.join(baseDir, file);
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

async function synthesizeWithPiper(text: string, voice: string, modelPath: string): Promise<Buffer> {
  const cacheDir = path.join(getUploadDir(), "tts");
  await fsp.mkdir(cacheDir, { recursive: true });
  const hash = crypto.createHash("sha256").update(`${voice}:${text.toLowerCase()}`).digest("hex").slice(0, 24);
  const cachePath = path.join(cacheDir, `${voice}-${hash}.wav`);

  try {
    const cached = await fsp.readFile(cachePath);
    if (cached.length > 44) return cached;
  } catch {
    // Cache miss
  }

  await acquireSlot();
  const tempPath = `${cachePath}.${crypto.randomUUID()}.tmp`;
  try {
    await new Promise<void>((resolve, reject) => {
      const py = resolvePythonExecutable();
      const child = spawn(
        /*turbopackIgnore: true*/ py,
        ["-m", "piper", "-m", modelPath, "-f", tempPath],
        {
          stdio: ["pipe", "ignore", "pipe"],
          windowsHide: true,
        },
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
  } finally {
    releaseSlot();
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
    const voice =
      voiceParam === "us" || voiceParam === "gb"
        ? voiceParam
        : (await getSiteSettings()).defaultVoiceAccent;

    if (!rawText || rawText.length > 240) {
      return NextResponse.json(
        { error: "Provide text between 1 and 240 characters." },
        { status: 400 },
      );
    }

    const modelPath = getPiperModelPath(voice);
    if (!fs.existsSync(modelPath)) {
      return NextResponse.json(
        { error: "Pronunciation audio is currently unavailable on the server.", fallback: "browser" },
        { status: 503 },
      );
    }

    const key = `${voice}:${rawText.toLowerCase()}`;
    let pending = inflight.get(key);
    if (!pending) {
      pending = synthesizeWithPiper(rawText, voice, modelPath).finally(() => {
        inflight.delete(key);
      });
      inflight.set(key, pending);
    }

    const wav = await pending;
    return new NextResponse(new Uint8Array(wav), {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Content-Length": String(wav.length),
        "Cache-Control": "private, max-age=86400, immutable",
        "X-TTS-Engine": `piper-${voice}`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
