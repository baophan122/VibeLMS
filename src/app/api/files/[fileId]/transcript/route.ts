import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  AuthError,
  handleApiError,
  readJsonBody,
  readOptionalJsonBody,
  requireRoleApi,
  requireUserApi,
} from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { canAuthenticatedUserReadFile } from "@/lib/storage/file-access";
import {
  canUserManageFileTranscript,
  isBlockedByActiveIeltsExam,
  isTranscribableMediaAsset,
} from "@/lib/asr/access";
import {
  enqueueFileTranscription,
  getAudioTranscriptForFile,
  serializeAudioTranscript,
} from "@/lib/asr/phonon-pool";
import {
  buildSegmentsFromPlainText,
  parseSegmentsJson,
  renameSpeakersInSegments,
  sanitizeSpeakerLabel,
  type TranscriptSegment,
  type TranscriptWord,
} from "@/lib/asr/segments";
import { checkRateLimit } from "@/lib/security/rate-limit";

const TriggerSchema = z.object({
  force: z.boolean().optional(),
});

const WordPatchSchema = z.object({
  text: z.string().trim().min(1).max(200),
  start: z.number().min(0).max(86_400),
  end: z.number().min(0).max(86_400),
});

const SegmentPatchSchema = z.object({
  id: z.string().min(1).max(40).optional(),
  start: z.number().min(0).max(86_400),
  end: z.number().min(0).max(86_400),
  text: z.string().trim().min(1).max(1000),
  speaker: z.string().trim().max(40).nullable().optional(),
  words: z.array(WordPatchSchema).max(500).optional(),
});

const SpeakerRenamesSchema = z
  .record(z.string().trim().min(1).max(40), z.string().trim().min(1).max(40))
  .refine((m) => Object.keys(m).length <= 50, {
    message: "Too many speaker rename entries",
  });

const PatchTranscriptSchema = z.object({
  fullText: z.string().trim().max(120_000).optional(),
  segments: z.array(SegmentPatchSchema).max(4000).optional(),
  speakerRenames: SpeakerRenamesSchema.optional(),
});

function roundSec(val: number): number {
  return Math.max(0, Math.round(val * 1000) / 1000);
}

function normalizeWordToken(word: string): string {
  return word
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/gi, "");
}

function sanitizeIncomingWords(
  words: Array<{ text: string; start: number; end: number }> | undefined,
  segStart: number,
  segEnd: number,
): TranscriptWord[] | undefined {
  if (!words || words.length === 0) return undefined;
  const clamp = (t: number) => roundSec(Math.min(segEnd, Math.max(segStart, t)));
  const clean: TranscriptWord[] = [];
  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    const ws = clamp(w.start);
    const we = Math.max(ws, clamp(w.end));
    clean.push({ text, start: ws, end: we });
  }
  return clean.length > 0 ? clean : undefined;
}

function interpolateWordsInRange(
  tokens: string[],
  rangeStart: number,
  rangeEnd: number,
): TranscriptWord[] {
  if (tokens.length === 0) return [];
  const start = Math.max(0, rangeStart);
  const end = Math.max(start + 0.04 * tokens.length, rangeEnd);
  const totalDur = Math.max(0.04, end - start);
  const totalWeight = tokens.reduce((sum, tok) => sum + Math.max(1, tok.length), 0);
  let cursor = start;
  return tokens.map((tok, idx) => {
    const share = (Math.max(1, tok.length) / totalWeight) * totalDur;
    const ws = roundSec(cursor);
    const we = roundSec(idx === tokens.length - 1 ? end : Math.max(ws + 0.04, cursor + share));
    cursor += share;
    return { text: tok, start: ws, end: Math.max(ws, we) };
  });
}

function alignWordsToEditedText(
  newText: string,
  segStart: number,
  segEnd: number,
  priorWords: TranscriptWord[],
): TranscriptWord[] | undefined {
  const newTokens = newText.trim().split(/\s+/).filter(Boolean);
  if (newTokens.length === 0 || priorWords.length === 0) return undefined;

  const clampTime = (t: number) => roundSec(Math.min(segEnd, Math.max(segStart, t)));

  // Fast path: same token count (e.g. typo edit or word correction) preserves exact 1:1 timestamps.
  if (priorWords.length === newTokens.length) {
    return newTokens.map((tok, idx) => {
      const orig = priorWords[idx];
      const ws = clampTime(orig.start);
      const we = Math.max(ws, clampTime(orig.end));
      return { text: tok, start: ws, end: we };
    });
  }

  // LCS anchor alignment preserves exact ASR timestamps on all unchanged words and
  // proportionally interpolates only newly inserted/changed tokens inside their surrounding gap.
  const m = priorWords.length;
  const n = newTokens.length;
  if (m * n > 60_000) {
    return interpolateWordsInRange(newTokens, segStart, segEnd);
  }

  const oldNorm = priorWords.map((w) => normalizeWordToken(w.text));
  const newNorm = newTokens.map((t) => normalizeWordToken(t));
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldNorm[i] && oldNorm[i] === newNorm[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const anchors: Array<{ oldIdx: number; newIdx: number }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldNorm[i] && oldNorm[i] === newNorm[j]) {
      anchors.push({ oldIdx: i, newIdx: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  if (anchors.length === 0) {
    return interpolateWordsInRange(newTokens, segStart, segEnd);
  }

  const result: TranscriptWord[] = new Array(n);
  let prevNewIdx = -1;
  let prevTime = segStart;

  for (const anchor of anchors) {
    const orig = priorWords[anchor.oldIdx];
    const anchorStart = clampTime(orig.start);
    const anchorEnd = Math.max(anchorStart, clampTime(orig.end));

    if (anchor.newIdx > prevNewIdx + 1) {
      const gapTokens = newTokens.slice(prevNewIdx + 1, anchor.newIdx);
      const gapWords = interpolateWordsInRange(
        gapTokens,
        prevTime,
        Math.max(prevTime, anchorStart),
      );
      for (let k = 0; k < gapWords.length; k++) {
        result[prevNewIdx + 1 + k] = gapWords[k];
      }
    }

    result[anchor.newIdx] = {
      text: newTokens[anchor.newIdx],
      start: anchorStart,
      end: anchorEnd,
    };
    prevNewIdx = anchor.newIdx;
    prevTime = anchorEnd;
  }

  if (prevNewIdx < n - 1) {
    const tailTokens = newTokens.slice(prevNewIdx + 1);
    const tailWords = interpolateWordsInRange(tailTokens, prevTime, Math.max(prevTime, segEnd));
    for (let k = 0; k < tailWords.length; k++) {
      result[prevNewIdx + 1 + k] = tailWords[k];
    }
  }

  return result;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { fileId } = await context.params;
    const [asset, settings] = await Promise.all([
      prisma.fileAsset.findUnique({
        where: { id: fileId },
        select: { id: true, uploaderId: true, category: true, mimeType: true },
      }),
      getSiteSettings(),
    ]);
    if (!asset) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    const allowed = await canAuthenticatedUserReadFile(user, asset);
    if (!allowed) {
      throw new AuthError(403, "Forbidden");
    }
    if (
      asset.category !== "SPEAKING_RECORDING" &&
      (await isBlockedByActiveIeltsExam(user, asset.id))
    ) {
      throw new AuthError(403, "Transcripts are unavailable during Exam Mode.");
    }

    const transcript = await getAudioTranscriptForFile(asset.id);
    const payload = {
      enabled: settings.enableAudioTranscription,
      transcribable: isTranscribableMediaAsset(asset),
      transcript,
    };

    if (transcript && transcript.status === "READY") {
      const etag = `"tr-${transcript.id}-${transcript.updatedAt}-${settings.enableAudioTranscription ? "1" : "0"}"`;
      const headers = {
        ETag: etag,
        "Cache-Control": "private, no-cache",
      };
      if (request.headers.get("if-none-match") === etag) {
        return new NextResponse(null, { status: 304, headers });
      }
      return NextResponse.json(payload, { headers });
    }

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const limit = checkRateLimit(`transcript-trigger:${user.id}`, 15, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          code: "RATE_LIMITED",
          error: "Too many transcription requests. Please wait a few minutes and try again.",
        },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const { fileId } = await context.params;
    const [asset, settings] = await Promise.all([
      prisma.fileAsset.findUnique({
        where: { id: fileId },
        select: { id: true, uploaderId: true, category: true, mimeType: true },
      }),
      getSiteSettings(),
    ]);

    if (!settings.enableAudioTranscription) {
      throw new AuthError(403, "Audio and video transcription is currently disabled.");
    }
    if (!asset) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    if (!isTranscribableMediaAsset(asset)) {
      return NextResponse.json(
        { error: "Only audio and video files can be transcribed." },
        { status: 400 },
      );
    }
    const canManage = await canUserManageFileTranscript(user, asset);
    if (!canManage) {
      throw new AuthError(403, "Forbidden");
    }

    const rawBody = await readOptionalJsonBody(request);
    const parsed = TriggerSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AuthError(400, "Invalid transcript request body");
    }
    const force = Boolean(parsed.data.force);

    const transcript = await enqueueFileTranscription(asset.id, { force });
    return NextResponse.json({ transcript }, { status: 202 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { fileId } = await context.params;
    const asset = await prisma.fileAsset.findUnique({
      where: { id: fileId },
      select: { id: true, uploaderId: true, category: true, mimeType: true, durationSec: true },
    });
    if (!asset) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    if (!isTranscribableMediaAsset(asset)) {
      return NextResponse.json(
        { error: "Only audio and video files support transcripts." },
        { status: 400 },
      );
    }
    const canManage = await canUserManageFileTranscript(user, asset);
    if (!canManage) {
      throw new AuthError(403, "Forbidden");
    }

    const body = await readJsonBody<Record<string, unknown>>(request);
    const parsed = PatchTranscriptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid transcript payload" },
        { status: 400 },
      );
    }

    let nextSegments: TranscriptSegment[] = [];
    let nextFullText = "";

    if (parsed.data.segments && parsed.data.segments.length > 0) {
      const existingRow = await prisma.audioTranscript.findUnique({
        where: { fileAssetId: asset.id },
        select: { segmentsJson: true },
      });
      const existingSegments = parseSegmentsJson(existingRow?.segmentsJson);
      const existingById = new Map(existingSegments.map((seg) => [seg.id, seg]));

      nextSegments = parsed.data.segments.map((s, idx) => {
        const segId = s.id?.trim() || `seg-${idx + 1}`;
        const start = roundSec(s.start);
        const end = Math.max(start, roundSec(s.end));
        const text = s.text.trim();

        const prevSeg =
          existingById.get(segId) ??
          (existingSegments.length === parsed.data.segments!.length
            ? existingSegments[idx]
            : undefined);

        const incomingWords = sanitizeIncomingWords(s.words, start, end);
        const priorWords = prevSeg?.words && prevSeg.words.length > 0 ? prevSeg.words : incomingWords;

        let resolvedWords: TranscriptWord[] | undefined;
        const isUnchanged =
          Boolean(prevSeg) &&
          prevSeg!.text.trim() === text &&
          Math.abs(prevSeg!.start - start) < 0.01 &&
          Math.abs(prevSeg!.end - end) < 0.01;

        if (isUnchanged && priorWords) {
          resolvedWords = priorWords;
        } else if (priorWords && priorWords.length > 0) {
          resolvedWords = alignWordsToEditedText(text, start, end, priorWords);
        } else if (incomingWords && incomingWords.length > 0) {
          resolvedWords = incomingWords;
        }

        const resolvedSpeaker =
          s.speaker !== undefined
            ? sanitizeSpeakerLabel(s.speaker)
            : sanitizeSpeakerLabel(prevSeg?.speaker);

        return {
          id: segId,
          index: idx,
          start,
          end,
          text,
          ...(resolvedSpeaker ? { speaker: resolvedSpeaker } : {}),
          ...(resolvedWords && resolvedWords.length > 0 ? { words: resolvedWords } : {}),
        };
      });
      if (parsed.data.speakerRenames && Object.keys(parsed.data.speakerRenames).length > 0) {
        nextSegments = renameSpeakersInSegments(nextSegments, parsed.data.speakerRenames);
      }
      nextFullText =
        parsed.data.fullText && parsed.data.fullText.length > 0
          ? parsed.data.fullText
          : nextSegments.map((s) => s.text).join(" ");
    } else if (parsed.data.speakerRenames && Object.keys(parsed.data.speakerRenames).length > 0) {
      const existingRow = await prisma.audioTranscript.findUnique({
        where: { fileAssetId: asset.id },
        select: { fullText: true, segmentsJson: true },
      });
      const existingSegments = parseSegmentsJson(existingRow?.segmentsJson);
      if (existingSegments.length === 0) {
        return NextResponse.json(
          { error: "No transcript segments available to rename speakers." },
          { status: 400 },
        );
      }
      nextSegments = renameSpeakersInSegments(existingSegments, parsed.data.speakerRenames);
      nextFullText =
        parsed.data.fullText && parsed.data.fullText.length > 0
          ? parsed.data.fullText
          : existingRow?.fullText || nextSegments.map((s) => s.text).join(" ");
    } else if (parsed.data.fullText !== undefined) {
      nextFullText = parsed.data.fullText;
      nextSegments = buildSegmentsFromPlainText(nextFullText, asset.durationSec);
    } else {
      return NextResponse.json(
        { error: "Provide fullText, segments, or speakerRenames to update." },
        { status: 400 },
      );
    }

    const row = await prisma.audioTranscript.upsert({
      where: { fileAssetId: asset.id },
      create: {
        fileAssetId: asset.id,
        status: "READY",
        fullText: nextFullText,
        segmentsJson: JSON.stringify(nextSegments),
        durationSec: asset.durationSec ?? null,
        errorMessage: null,
        editedByTeacher: true,
      },
      update: {
        status: "READY",
        fullText: nextFullText,
        segmentsJson: JSON.stringify(nextSegments),
        errorMessage: null,
        editedByTeacher: true,
      },
    });

    return NextResponse.json({ transcript: serializeAudioTranscript(row) });
  } catch (error) {
    return handleApiError(error);
  }
}
