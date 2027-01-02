import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, handleApiError, requireUserApi } from "@/lib/auth/guards";
import { canAuthenticatedUserReadFile } from "@/lib/storage/file-access";
import { isBlockedByActiveIeltsExam } from "@/lib/asr/access";
import { getAudioTranscriptForFile } from "@/lib/asr/phonon-pool";
import { serializeSegmentsToWebVtt } from "@/lib/asr/segments";

export async function GET(
  _request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { fileId } = await context.params;
    const asset = await prisma.fileAsset.findUnique({
      where: { id: fileId },
      select: { id: true, uploaderId: true, category: true },
    });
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
      throw new AuthError(403, "Captions are unavailable during Exam Mode.");
    }

    const transcript = await getAudioTranscriptForFile(asset.id);
    if (!transcript || transcript.status !== "READY" || transcript.segments.length === 0) {
      return new NextResponse("WEBVTT\n\n", {
        status: 200,
        headers: {
          "Content-Type": "text/vtt; charset=utf-8",
          "Cache-Control": "private, no-store",
        },
      });
    }

    const vtt = serializeSegmentsToWebVtt(transcript.segments);
    return new NextResponse(vtt, {
      status: 200,
      headers: {
        "Content-Type": "text/vtt; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
