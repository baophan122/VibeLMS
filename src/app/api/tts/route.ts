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
import {
  MIN_VALID_TTS_MP3_BYTES,
  synthesizeAndEncodeTtsMp3,
} from "@/lib/vocab/tts-audio";
import { getTtsCacheDir, pruneTtsCacheIfNeeded } from "@/lib/vocab/tts-prewarm";

const globalForTts = globalThis as typeof globalThis & {
  __vibeTtsInflight?: Map<string, Promise<{ audio: Buffer; engine: string }>>;
};

const inflight =
  globalForTts.__vibeTtsInflight ??
  (globalForTts.__vibeTtsInflight = new Map<string, Promise<{ audio: Buffer; engine: string }>>());

async function synthesizeWithKokoro(
  text: string,
  accent: TtsAccent,
  files: { modelPath: string; voicesPath: string },
): Promise<Buffer> {
  const spec = resolveKokoroVoice(accent);
  const cacheDir = getTtsCacheDir();
  const cachePath = path.join(
    cacheDir,
    buildTtsCacheFilename("kokoro", accent, spec.voice, text, "normal", "mp3"),
  );

  try {
    const cached = await fsp.readFile(cachePath);
    if (cached.length > MIN_VALID_TTS_MP3_BYTES) return cached;
  } catch {
    // Cache miss
  }

  // Always synthesize cleanly at 1.0x speed to avoid Kokoro low-speed onset artifacts;
  // slow playback is handled smoothly on the client with pitch-preserving playbackRate.
  await synthesizeAndEncodeTtsMp3({
    modelPath: files.modelPath,
    voicesPath: files.voicesPath,
    text,
    voice: spec.voice,
    lang: spec.lang,
    speed: 1.0,
    outMp3Path: cachePath,
    priority: "high",
  });

  const mp3 = await fsp.readFile(cachePath);
  if (mp3.length <= MIN_VALID_TTS_MP3_BYTES) {
    throw new Error("Kokoro produced an empty MP3 file");
  }
  void pruneTtsCacheIfNeeded(cacheDir);
  return mp3;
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
        const audio = await synthesizeWithKokoro(rawText, accent, kokoroFiles);
        return { audio, engine: `kokoro-${accent}` };
      })().finally(() => {
        inflight.delete(key);
      });
      inflight.set(key, pending);
    }

    const { audio, engine } = await pending;
    return new NextResponse(
      new Uint8Array(audio.buffer as ArrayBuffer, audio.byteOffset, audio.byteLength),
      {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Content-Length": String(audio.length),
          "Cache-Control": "private, max-age=604800, immutable",
          "X-TTS-Engine": engine,
          "X-TTS-Speed": "normal",
          "X-TTS-Format": "mp3",
        },
      },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
