import crypto from "node:crypto";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { AuthError, handleApiError, readFormData, requireUserApi } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { isPhononRuntimeConfigured, phononPool } from "@/lib/asr/phonon-pool";
import { scoreDictationAnswer } from "@/lib/asr/segments";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { checkUploadContentLength } from "@/lib/storage/local";
import { validateUploadFile } from "@/lib/storage/validation";

const MAX_CLIP_BYTES = 4 * 1024 * 1024; // 4 MB cap for short shadowing clips

function resolveTempExt(mimeType: string, fileName: string): string {
  const lower = `${mimeType} ${fileName}`.toLowerCase();
  if (lower.includes("ogg")) return ".ogg";
  if (lower.includes("mp4") || lower.includes("m4a")) return ".m4a";
  if (lower.includes("wav")) return ".wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return ".mp3";
  return ".webm";
}

export async function POST(request: Request) {
  let tmpPath: string | null = null;
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`shadowing-check:${user.id}`, 30, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          code: "RATE_LIMITED",
          error: "Too many pronunciation checks. Please wait a moment and try again.",
        },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const settings = await getSiteSettings();
    if (!settings.enableAudioTranscription) {
      throw new AuthError(403, "Pronunciation checking is currently disabled.", "ASR_UNAVAILABLE");
    }
    if (!isPhononRuntimeConfigured()) {
      return NextResponse.json(
        {
          code: "ASR_UNAVAILABLE",
          error: "Pronunciation checking is not available on this server.",
        },
        { status: 503 },
      );
    }

    const clCheck = checkUploadContentLength(request, MAX_CLIP_BYTES, 65_536);
    if (!clCheck.ok) {
      return NextResponse.json(
        { code: "AUDIO_TOO_LARGE", error: "Recording is too large." },
        { status: clCheck.status },
      );
    }

    const formData = await readFormData(request);
    const audioField = formData.get("audio");
    const targetRaw = formData.get("targetText");
    const targetText = typeof targetRaw === "string" ? targetRaw.trim().slice(0, 500) : "";

    if (!targetText) {
      return NextResponse.json(
        { code: "MISSING_TARGET_TEXT", error: "Missing target text." },
        { status: 400 },
      );
    }
    if (!(audioField instanceof Blob) || audioField.size === 0) {
      return NextResponse.json(
        { code: "AUDIO_EMPTY", error: "Missing audio recording." },
        { status: 400 },
      );
    }
    if (audioField.size > MAX_CLIP_BYTES) {
      return NextResponse.json(
        { code: "AUDIO_TOO_LARGE", error: "Recording is too large." },
        { status: 413 },
      );
    }

    const rawName = "name" in audioField && typeof audioField.name === "string" ? audioField.name : "";
    const cleanBaseName = path.basename(rawName);
    const rawExt = path.extname(cleanBaseName).toLowerCase();
    let candidateName: string;
    if (rawExt === ".mp4") {
      // Safari MediaRecorder may emit audio/mp4 with a .mp4 filename; SPEAKING_RECORDING uses .m4a (ftyp)
      candidateName = `${cleanBaseName.slice(0, -4) || "clip"}.m4a`;
    } else if (rawExt) {
      candidateName = cleanBaseName;
    } else {
      candidateName = `clip${resolveTempExt(audioField.type || "", rawName)}`;
    }

    const buffer = Buffer.from(await audioField.arrayBuffer());
    const validation = validateUploadFile(
      "SPEAKING_RECORDING",
      candidateName,
      audioField.type || "",
      buffer,
      MAX_CLIP_BYTES,
    );
    if (!validation.ok || !validation.safeExt) {
      return NextResponse.json(
        {
          code: "AUDIO_INVALID_TYPE",
          error: validation.error ?? "Invalid audio recording format.",
        },
        { status: 400 },
      );
    }

    tmpPath = path.join(os.tmpdir(), `vibelms-shadow-${crypto.randomUUID()}${validation.safeExt}`);
    await fsp.writeFile(tmpPath, buffer);

    const raw = await phononPool.transcribeEphemeralAudio(tmpPath, 30_000);
    const recognizedText = raw.text.trim();
    const scored = scoreDictationAnswer(targetText, recognizedText);

    return NextResponse.json({
      recognizedText,
      accuracy: scored.accuracy,
      matchedWords: scored.matchedWords,
      totalExpectedWords: scored.totalExpectedWords,
      isPerfect: scored.isPerfect,
      tokens: scored.tokens,
    });
  } catch (error) {
    return handleApiError(error);
  } finally {
    if (tmpPath) {
      await fsp.unlink(tmpPath).catch(() => {});
    }
  }
}
