import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import { kokoroPool } from "@/lib/vocab/kokoro-pool";

export const MIN_VALID_TTS_MP3_BYTES = 128;

export interface SynthesizeTtsMp3Params {
  modelPath: string;
  voicesPath: string;
  text: string;
  voice: string;
  lang: "en-gb" | "en-us";
  speed?: number;
  outMp3Path: string;
  priority?: "high" | "low";
}

/**
 * Synthesizes PCM16 WAV via the shared Kokoro worker pool into a `.tmp` file,
 * transcodes it to 48 kbps mono 24 kHz MP3 via `ffmpeg` into a second `.tmp` file,
 * verifies the output is non-trivial, and atomically renames it to `outMp3Path`.
 */
export async function synthesizeAndEncodeTtsMp3(
  params: SynthesizeTtsMp3Params,
): Promise<void> {
  const uuid = crypto.randomUUID();
  const rawWavTmpPath = `${params.outMp3Path}.${uuid}.raw.wav.tmp`;
  const mp3TmpPath = `${params.outMp3Path}.${uuid}.mp3.tmp`;
  const ffmpegBin = process.env.FFMPEG_BIN?.trim() || "ffmpeg";
  let renamed = false;

  await fsp.mkdir(path.dirname(params.outMp3Path), { recursive: true });

  try {
    await kokoroPool.synthesize({
      modelPath: params.modelPath,
      voicesPath: params.voicesPath,
      text: params.text,
      voice: params.voice,
      lang: params.lang,
      speed: params.speed ?? 1.0,
      outPath: rawWavTmpPath,
      priority: params.priority,
    });

    await new Promise<void>((resolve, reject) => {
      execFile(
        /*turbopackIgnore: true*/ ffmpegBin,
        [
          "-y",
          "-loglevel",
          "error",
          "-i",
          rawWavTmpPath,
          "-vn",
          "-ac",
          "1",
          "-ar",
          "24000",
          "-codec:a",
          "libmp3lame",
          "-b:a",
          "48k",
          "-f",
          "mp3",
          mp3TmpPath,
        ],
        { timeout: 30_000, windowsHide: true },
        (err) => {
          if (err) reject(err);
          else resolve();
        },
      );
    });

    const st = await fsp.stat(mp3TmpPath).catch(() => null);
    if (!st || st.size <= MIN_VALID_TTS_MP3_BYTES) {
      throw new Error("Kokoro MP3 encoding produced an empty audio file");
    }

    await fsp.rename(mp3TmpPath, params.outMp3Path);
    renamed = true;
  } finally {
    await fsp.unlink(rawWavTmpPath).catch(() => {});
    if (!renamed) {
      await fsp.unlink(mp3TmpPath).catch(() => {});
    }
  }
}
