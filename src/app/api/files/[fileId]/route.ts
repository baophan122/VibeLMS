import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { canViewUserProfile } from "@/lib/auth/profile-access";
import { fileStorage } from "@/lib/storage/local";

export async function GET(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const { fileId } = await context.params;

    // Allow unauthenticated access ONLY for active public site branding assets (logo/favicon)
    const siteBrand = await prisma.siteSetting.findUnique({
      where: { id: "default" },
      select: { logoFileId: true, faviconFileId: true },
    });
    const isPublicBrandAsset =
      fileId === siteBrand?.logoFileId || fileId === siteBrand?.faviconFileId;

    const user = isPublicBrandAsset ? null : await requireUserApi();

    const asset = await prisma.fileAsset.findUnique({
      where: { id: fileId },
      select: {
        id: true,
        uploaderId: true,
        category: true,
        originalName: true,
        storageKey: true,
        mimeType: true,
        sizeBytes: true,
        checksum: true,
        learningMaterial: {
          select: {
            visibility: true,
            classroomId: true,
          },
        },
        avatarOwner: {
          select: { id: true },
        },
      },
    });

    if (!asset) throw new AuthError(404, "File not found");

    // Authorization matrix:
    // - Public brand assets (active logo/favicon): public read allowed
    // - Admin or uploader always allowed
    // - Private student recordings & corrected files: only student, their teacher, or admin
    // - Curriculum AUDIO / IMAGE / DOCUMENT: any authenticated user (Teacher/Student)
    if (!isPublicBrandAsset && user && user.role !== "ADMIN" && asset.uploaderId !== user.id) {
      if (asset.category === "SPEAKING_RECORDING" || asset.category === "CORRECTED_FILE") {
        if (user.role === "STUDENT") {
          // Check if this file is attached to the student's own submission or attempt
          const ownSub = await prisma.exerciseSubmission.findFirst({
            where: {
              studentId: user.id,
              OR: [{ attachedFileId: asset.id }, { correctedFileId: asset.id }],
            },
            select: { id: true },
          });
          const ownAttempt = await prisma.ieltsAttempt.findFirst({
            where: {
              studentId: user.id,
              OR: [
                { correctedFileId: asset.id },
                { responses: { some: { fileAssetId: asset.id } } },
              ],
            },
            select: { id: true },
          });
          if (!ownSub && !ownAttempt) {
            throw new AuthError(403, "Forbidden: you cannot access another student's file");
          }
        } else if (user.role === "TEACHER") {
          // Teacher can access recordings belonging to students in their classrooms
          const taught = await prisma.classroomMember.findFirst({
            where: {
              studentId: asset.uploaderId,
              classroom: { teacherId: user.id },
            },
            select: { id: true },
          });
          const isLinkedToOwnTest = await prisma.ieltsResponse.findFirst({
            where: {
              fileAssetId: asset.id,
              attempt: {
                OR: [
                  { test: { authorId: user.id } },
                  { assignment: { classroom: { teacherId: user.id } } },
                ],
              },
            },
            select: { id: true },
          });
          if (!taught && !isLinkedToOwnTest) {
            throw new AuthError(403, "Forbidden: student is not in your classroom");
          }
        }
      } else if (asset.avatarOwner) {
        const teachesTargetStudent =
          user.role === "TEACHER"
            ? Boolean(
                await prisma.classroomMember.findFirst({
                  where: {
                    studentId: asset.avatarOwner.id,
                    classroom: { teacherId: user.id },
                  },
                  select: { id: true },
                }),
              )
            : false;
        const allowed = canViewUserProfile({
          viewerId: user.id,
          viewerRole: user.role,
          targetUserId: asset.avatarOwner.id,
          teachesTargetStudent,
        });
        if (!allowed) {
          throw new AuthError(403, "Forbidden: profile avatar is private");
        }
      } else if (
        asset.learningMaterial &&
        asset.learningMaterial.visibility === "CLASSROOM" &&
        asset.learningMaterial.classroomId
      ) {
        const clsId = asset.learningMaterial.classroomId;
        if (user.role === "STUDENT") {
          const member = await prisma.classroomMember.findUnique({
            where: { classroomId_studentId: { classroomId: clsId, studentId: user.id } },
            select: { id: true },
          });
          if (!member) {
            throw new AuthError(403, "Forbidden: material belongs to another classroom");
          }
        } else if (user.role === "TEACHER") {
          const cls = await prisma.classroom.findFirst({
            where: { id: clsId, teacherId: user.id },
            select: { id: true },
          });
          if (!cls) {
            throw new AuthError(403, "Forbidden: material belongs to another classroom");
          }
        }
      }
    }

    const stats = await fileStorage.stat(asset.storageKey);
    if (!stats) throw new AuthError(404, "File missing on disk");

    const fileSize = stats.sizeBytes;
    const etag = `"${asset.checksum ?? asset.id}-${fileSize}"`;
    const isDownload = new URL(request.url).searchParams.get("download") === "1";
    const disposition = isDownload ? "attachment" : "inline";
    const baseHeaders: Record<string, string> = {
      "Content-Type": asset.mimeType,
      "Accept-Ranges": "bytes",
      ETag: etag,
      "Cache-Control": "private, max-age=3600, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${disposition}; filename="${asset.originalName.replace(/["\\\r\n]/g, "_")}"`,
    };

    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }

    const rangeHeader = request.headers.get("range");
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        return new NextResponse("Invalid range header", {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Number(match[2]) : fileSize - 1;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || end >= fileSize) {
        return new NextResponse("Requested range not satisfiable", {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }

      const chunkSize = end - start + 1;
      const nodeStream = fileStorage.readStream(asset.storageKey, start, end);
      const webStream = Readable.toWeb(nodeStream as Readable) as ReadableStream<Uint8Array>;

      return new NextResponse(webStream, {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Content-Length": String(chunkSize),
        },
      });
    }

    const nodeStream = fileStorage.readStream(asset.storageKey);
    const webStream = Readable.toWeb(nodeStream as Readable) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(fileSize),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
