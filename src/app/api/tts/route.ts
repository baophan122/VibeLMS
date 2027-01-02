import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  buildTtsCacheFilename,
  findKokoroFiles,
  resolveKokoroVoice,
  type TtsAccent,
} from "@/lib/vocab/kokoro-config";
import { kokoroPool } from "@/lib/vocab/kokoro-pool";
import { getTtsCacheDir, pruneTtsCacheIfNeeded } from "@/lib/vocab/tts-prewarm";

const globalForTts = globalThis as typeof globalThis & {
  __vibeTtsInflight?: Map<string, Promise<{ wav: Buffer; engine: string }>>;
};

const inflight =
  globalForTts.__vibeTtsInflight ??
  (globalForTts.__vibeTtsInflight = new Map<string, Promise<{ wav: Buffer; engine: string }>>());

async function synthesizeWithKokoro(
  text: string,
  accent: TtsAccent,
  files: { modelPath: string; voicesPath: string },
): Promise<Buffer> {
  const spec = resolveKokoroVoice(accent);
  const cacheDir = getTtsCacheDir();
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

  await fsp.mkdir(cacheDir, { recursive: true });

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
    if (!kokoroFiles) {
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
        const wav = await synthesizeWithKokoro(rawText, accent, kokoroFiles);
        return { wav, engine: `kokoro-${accent}` };
      })().finally(() => {
        inflight.delete(key);
      });
      inflight.set(key, pending);
    }

    const { wav, engine } = await pending;
    return new NextResponse(
      new Uint8Array(wav.buffer as ArrayBuffer, wav.byteOffset, wav.byteLength),
      {
        status: 200,
        headers: {
          "Content-Type": "audio/wav",
          "Content-Length": String(wav.length),
          "Cache-Control": "private, max-age=604800, immutable",
          "X-TTS-Engine": engine,
          "X-TTS-Speed": "normal",
        },
      },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
