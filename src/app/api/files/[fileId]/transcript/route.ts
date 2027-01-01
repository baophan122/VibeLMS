import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  AuthError,
  handleApiError,
  readJsonBody,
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
import { buildSegmentsFromPlainText, type TranscriptSegment } from "@/lib/asr/segments";

const TriggerSchema = z.object({
  force: z.boolean().optional(),
});

const SegmentPatchSchema = z.object({
  id: z.string().min(1).max(40).optional(),
  start: z.number().min(0).max(86_400),
  end: z.number().min(0).max(86_400),
  text: z.string().trim().min(1).max(1000),
});

const PatchTranscriptSchema = z.object({
  fullText: z.string().trim().max(120_000).optional(),
  segments: z.array(SegmentPatchSchema).max(4000).optional(),
});

export async function GET(
  _request: Request,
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
    if (await isBlockedByActiveIeltsExam(user, asset.id)) {
      throw new AuthError(403, "Transcripts are unavailable during Exam Mode.");
    }

    const transcript = await getAudioTranscriptForFile(asset.id);
    return NextResponse.json({
      enabled: settings.enableAudioTranscription,
      transcribable: isTranscribableMediaAsset(asset),
      transcript,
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

    const rawBody = await readJsonBody<Record<string, unknown>>(request).catch(() => ({}));
    const parsed = TriggerSchema.safeParse(rawBody ?? {});
    const force = parsed.success ? Boolean(parsed.data.force) : false;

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
      nextSegments = parsed.data.segments.map((s, idx) => ({
        id: s.id?.trim() || `seg-${idx + 1}`,
        index: idx,
        start: Math.max(0, Math.round(s.start * 1000) / 1000),
        end: Math.max(s.start, Math.round(s.end * 1000) / 1000),
        text: s.text.trim(),
      }));
      nextFullText =
        parsed.data.fullText && parsed.data.fullText.length > 0
          ? parsed.data.fullText
          : nextSegments.map((s) => s.text).join(" ");
    } else if (parsed.data.fullText !== undefined) {
      nextFullText = parsed.data.fullText;
      nextSegments = buildSegmentsFromPlainText(nextFullText, asset.durationSec);
    } else {
      return NextResponse.json({ error: "Provide fullText or segments to update." }, { status: 400 });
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
