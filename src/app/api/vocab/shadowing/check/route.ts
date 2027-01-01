import crypto from "node:crypto";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { AuthError, handleApiError, requireUserApi } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { isPhononRuntimeConfigured, phononPool } from "@/lib/asr/phonon-pool";
import { scoreDictationAnswer } from "@/lib/asr/segments";
import { checkRateLimit } from "@/lib/security/rate-limit";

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
      throw new AuthError(403, "Pronunciation checking is currently disabled.");
    }
    if (!isPhononRuntimeConfigured()) {
      return NextResponse.json(
        { error: "Pronunciation checking is not available on this server." },
        { status: 503 },
      );
    }

    const contentLen = Number(request.headers.get("content-length") || "0");
    if (contentLen > MAX_CLIP_BYTES + 65_536) {
      return NextResponse.json({ error: "Recording is too large." }, { status: 413 });
    }

    const formData = await request.formData();
    const audioField = formData.get("audio");
    const targetRaw = formData.get("targetText");
    const targetText = typeof targetRaw === "string" ? targetRaw.trim().slice(0, 500) : "";

    if (!targetText) {
      return NextResponse.json({ error: "Missing target text." }, { status: 400 });
    }
    if (!(audioField instanceof Blob) || audioField.size === 0) {
      return NextResponse.json({ error: "Missing audio recording." }, { status: 400 });
    }
    if (audioField.size > MAX_CLIP_BYTES) {
      return NextResponse.json({ error: "Recording is too large." }, { status: 413 });
    }

    const fileName = "name" in audioField && typeof audioField.name === "string" ? audioField.name : "";
    const ext = resolveTempExt(audioField.type || "", fileName);
    tmpPath = path.join(os.tmpdir(), `vibelms-shadow-${crypto.randomUUID()}${ext}`);
    const buffer = Buffer.from(await audioField.arrayBuffer());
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
