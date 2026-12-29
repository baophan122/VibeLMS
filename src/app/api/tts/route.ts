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
import {
  buildTtsCacheFilename,
  findKokoroFiles,
  resolveKokoroVoice,
  type TtsAccent,
} from "@/lib/vocab/kokoro-config";
import { kokoroPool, resolvePythonExecutable } from "@/lib/vocab/kokoro-pool";

const PIPER_VOICES: Record<TtsAccent, string> = {
  gb: "en_GB-alba-medium.onnx",
  us: "en_US-lessac-medium.onnx",
};

const MAX_TTS_CACHE_BYTES =
  Math.max(50, Number(process.env.TTS_CACHE_MAX_MB ?? process.env.PIPER_CACHE_MAX_MB ?? "500")) *
  1024 *
  1024;

const inflight = new Map<string, Promise<{ wav: Buffer; engine: string }>>();
let lastCachePruneAt = 0;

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
    const wavNames = names.filter((n) => n.endsWith(".wav"));
    const entries: Array<{ full: string; size: number; mtimeMs: number }> = [];
    let total = 0;
    const STAT_BATCH = 24;
    for (let i = 0; i < wavNames.length; i += STAT_BATCH) {
      const slice = wavNames.slice(i, i + STAT_BATCH);
      const stats = await Promise.all(
        slice.map(async (name) => {
          const full = path.join(cacheDir, name);
          const st = await fsp.stat(full).catch(() => null);
          return st ? { full, size: st.size, mtimeMs: st.mtimeMs } : null;
        }),
      );
      for (const item of stats) {
        if (!item) continue;
        total += item.size;
        entries.push(item);
      }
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
    buildTtsCacheFilename("kokoro", accent, spec.voice, text, "normal"),
  );

  try {
    const cached = await fsp.readFile(cachePath);
    if (cached.length > 44) return cached;
  } catch {
    // Cache miss
  }

  const tempPath = `${cachePath}.${crypto.randomUUID()}.tmp`;
  try {
    // Always synthesize cleanly at 1.0x speed to avoid Kokoro low-speed onset artifacts;
    // slow playback is handled smoothly on the client with pitch-preserving playbackRate.
    await kokoroPool.synthesize({
      modelPath: files.modelPath,
      voicesPath: files.voicesPath,
      text,
      voice: spec.voice,
      lang: spec.lang,
      speed: 1.0,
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
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            child.kill("SIGKILL");
          } catch {}
          reject(new Error("Piper TTS timed out"));
        }
      }, 30_000);
      child.stderr.on("data", (d) => {
        stderr += String(d);
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          if (code === 0) resolve();
          else reject(new Error(stderr.trim() || `Piper exited with code ${code}`));
        }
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
        "X-TTS-Speed": "normal",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
