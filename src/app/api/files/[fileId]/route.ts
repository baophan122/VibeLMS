import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { canViewUserProfile } from "@/lib/auth/profile-access";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import {
  getStudentCategoryContext,
  studentAssignmentsWhere,
  teacherOwnedAssignmentWhere,
} from "@/lib/auth/student-category";
import {
  buildVisibleIeltsTestsWhere,
  canStudentAccessExerciseByAudience,
  canUserAccessMaterialByAudience,
} from "@/lib/auth/audience";
import { fileStorage } from "@/lib/storage/local";
import { fetchDriveFileStream, parseDriveStorageKey } from "@/lib/storage/gdrive";
import {
  STUDENT_VISIBLE_FEEDBACK_STATUSES,
  teacherOwnedIeltsAttemptWhere,
} from "@/lib/grading/submission-visibility";

async function canAuthenticatedUserReadFile(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  asset: { id: string; uploaderId: string },
): Promise<boolean> {
  if (user.role === "ADMIN" || asset.uploaderId === user.id) {
    return true;
  }

  // Positive-allowlist authorization: unlinked uploads and draft curriculum assets
  // are never readable by anyone other than the uploader or an admin.

  // 1. Learning material
  const material = await prisma.learningMaterial.findUnique({
    where: { fileAssetId: asset.id },
    select: {
      visibility: true,
      classroomId: true,
      targetStudentId: true,
      uploaderId: true,
      classroom: { select: { teacherId: true } },
    },
  });
  if (material) {
    const ctx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
    return canUserAccessMaterialByAudience(
      user,
      {
        visibility: material.visibility,
        uploaderId: material.uploaderId,
        classroomId: material.classroomId,
        targetStudentId: material.targetStudentId,
        classroomTeacherId: material.classroom?.teacherId ?? null,
      },
      ctx,
    );
  }

  // 2. Profile avatar
  const avatarOwner = await prisma.user.findUnique({
    where: { avatarFileId: asset.id },
    select: { id: true, assignedTeacherId: true },
  });
  if (avatarOwner) {
    const teachesTargetStudent =
      user.role === "TEACHER"
        ? avatarOwner.assignedTeacherId === user.id ||
          Boolean(
            await prisma.classroomMember.findFirst({
              where: {
                studentId: avatarOwner.id,
                classroom: { teacherId: user.id },
              },
              select: { id: true },
            }),
          )
        : false;
    return canViewUserProfile({
      viewerId: user.id,
      viewerRole: user.role,
      targetUserId: avatarOwner.id,
      teachesTargetStudent,
    });
  }

  // 3. Exercise submission attachment / corrected file / answer file
  // Students may only download teacher-uploaded correctedFile once feedback is released (GRADED / REVISION_REQUESTED).
  const subGrant = await prisma.exerciseSubmission.findFirst({
    where:
      user.role === "TEACHER"
        ? {
            AND: [
              {
                OR: [
                  { attachedFileId: asset.id },
                  { correctedFileId: asset.id },
                  { answers: { some: { fileAssetId: asset.id } } },
                ],
              },
              { assignment: teacherOwnedAssignmentWhere(user.id) },
            ],
          }
        : {
            studentId: user.id,
            OR: [
              { attachedFileId: asset.id },
              { answers: { some: { fileAssetId: asset.id } } },
              {
                correctedFileId: asset.id,
                status: { in: [...STUDENT_VISIBLE_FEEDBACK_STATUSES] },
              },
            ],
          },
    select: { id: true },
  });
  if (subGrant) return true;

  // 4. IELTS attempt corrected file / response file
  const attemptGrant = await prisma.ieltsAttempt.findFirst({
    where:
      user.role === "TEACHER"
        ? {
            AND: [
              {
                OR: [
                  { correctedFileId: asset.id },
                  { responses: { some: { fileAssetId: asset.id } } },
                ],
              },
              teacherOwnedIeltsAttemptWhere(user.id),
            ],
          }
        : {
            studentId: user.id,
            OR: [
              { responses: { some: { fileAssetId: asset.id } } },
              {
                correctedFileId: asset.id,
                status: { in: [...STUDENT_VISIBLE_FEEDBACK_STATUSES] },
              },
            ],
          },
    select: { id: true },
  });
  if (attemptGrant) return true;

  // 5. Annotation voice reply audio (students only once feedback is released)
  const annGrant = await prisma.annotation.findFirst({
    where: {
      replyAudioFileId: asset.id,
      OR: [
        user.role === "TEACHER"
          ? { submission: { assignment: teacherOwnedAssignmentWhere(user.id) } }
          : {
              submission: {
                studentId: user.id,
                status: { in: [...STUDENT_VISIBLE_FEEDBACK_STATUSES] },
              },
            },
        user.role === "TEACHER"
          ? {
              ieltsAttempt: teacherOwnedIeltsAttemptWhere(user.id),
            }
          : {
              ieltsAttempt: {
                studentId: user.id,
                status: { in: [...STUDENT_VISIBLE_FEEDBACK_STATUSES] },
              },
            },
      ],
    },
    select: { id: true },
  });
  if (annGrant) return true;

  // 6. Exercise worksheet / question group media (owner teacher, teachers assigned to their classrooms, or assigned students)
  const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
  const exGrant = await prisma.exercise.findFirst({
    where: {
      AND: [
        {
          OR: [
            { worksheetFileId: asset.id },
            { groups: { some: { mediaFileId: asset.id } } },
          ],
        },
        user.role === "TEACHER"
          ? {
              OR: [
                { authorId: user.id },
                { assignments: { some: teacherOwnedAssignmentWhere(user.id) } },
              ],
            }
          : {
              status: "PUBLISHED",
              assignments: {
                some: studentCtx ? studentAssignmentsWhere(studentCtx, user.id) : { id: "__none__" },
              },
            },
      ],
    },
    select: {
      id: true,
      authorId: true,
      audienceScope: true,
      audienceClassroomId: true,
      audienceStudentId: true,
    },
  });
  if (
    exGrant &&
    (user.role !== "STUDENT" || canStudentAccessExerciseByAudience(user, exGrant, studentCtx))
  ) {
    return true;
  }

  // 7. IELTS section audio / question group media (drafts restricted to author/admin)
  const hasIelts = user.role === "STUDENT" ? await userHasIeltsAccess(user) : false;
  const ieltsTestGrant = await prisma.ieltsTest.findFirst({
    where: {
      AND: [
        {
          sections: {
            some: {
              OR: [
                { audioFileId: asset.id },
                { groups: { some: { mediaFileId: asset.id } } },
                { groups: { some: { audioFileId: asset.id } } },
              ],
            },
          },
        },
        user.role === "TEACHER"
          ? {
              OR: [
                { authorId: user.id },
                { status: "PUBLISHED", isTemplate: true },
                { assignments: { some: { classroom: { teacherId: user.id } } } },
              ],
            }
          : hasIelts
            ? {
                OR: [
                  buildVisibleIeltsTestsWhere(user, studentCtx),
                  { status: "PUBLISHED", attempts: { some: { studentId: user.id } } },
                ],
              }
            : { status: "PUBLISHED", attempts: { some: { studentId: user.id } } },
      ],
    },
    select: { id: true },
  });
  if (ieltsTestGrant) return true;

  return false;
}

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
        storageProvider: true,
        storageKey: true,
        mimeType: true,
        sizeBytes: true,
        checksum: true,
      },
    });

    if (!asset) throw new AuthError(404, "File not found");

    if (!isPublicBrandAsset && user) {
      const allowed = await canAuthenticatedUserReadFile(user, asset);
      if (!allowed) {
        throw new AuthError(403, "Forbidden: you do not have access to this file");
      }
    }

    const driveFileId = parseDriveStorageKey(asset.storageKey);
    const isDriveAsset = asset.storageProvider === "GDRIVE" || Boolean(driveFileId);

    let fileSize: number;
    if (isDriveAsset) {
      fileSize = asset.sizeBytes;
    } else {
      const stats = await fileStorage.stat(asset.storageKey);
      if (!stats) throw new AuthError(404, "File missing on disk");
      fileSize = stats.sizeBytes;
    }
    const etag = `"${asset.checksum ?? asset.id}-${fileSize}"`;
    const isDownload = new URL(request.url).searchParams.get("download") === "1";
    const disposition = isDownload ? "attachment" : "inline";
    const safeName = asset.originalName.replace(/["\\\r\n]/g, "_");
    const asciiFallback = safeName.replace(/[^\x20-\x7e]/g, "_");
    const encodedName = encodeURIComponent(safeName).replace(
      /['()*]/g,
      (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    const baseHeaders: Record<string, string> = {
      "Content-Type": asset.mimeType,
      "Accept-Ranges": "bytes",
      ETag: etag,
      "Cache-Control": "private, max-age=3600, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`,
      ...(asset.mimeType.toLowerCase().includes("svg")
        ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" }
        : {}),
    };

    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }

    const rangeHeader = request.headers.get("range");
    if (rangeHeader && fileSize > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match || (match[1] === "" && match[2] === "")) {
        return new NextResponse("Invalid range header", {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }
      let start: number;
      let end: number;
      if (match[1] === "") {
        const suffixLen = Number(match[2]);
        if (!Number.isInteger(suffixLen) || suffixLen <= 0) {
          return new NextResponse("Requested range not satisfiable", {
            status: 416,
            headers: { "Content-Range": `bytes */${fileSize}` },
          });
        }
        start = Math.max(0, fileSize - suffixLen);
        end = fileSize - 1;
      } else {
        start = Number(match[1]);
        end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
      }
      if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || start >= fileSize) {
        return new NextResponse("Requested range not satisfiable", {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }

      const chunkSize = end - start + 1;
      if (isDriveAsset && driveFileId) {
        const driveRes = await fetchDriveFileStream({
          driveFileId,
          rangeHeader: `bytes=${start}-${end}`,
          signal: request.signal,
        });
        if (!driveRes.ok && driveRes.status !== 206) {
          if (driveRes.status === 404) {
            throw new AuthError(404, "File not found in cloud storage");
          }
          return NextResponse.json(
            { error: "Cloud storage temporarily unavailable" },
            { status: 502 },
          );
        }
        return new NextResponse(driveRes.body, {
          status: 206,
          headers: {
            ...baseHeaders,
            "Content-Range": driveRes.headers.get("content-range") ?? `bytes ${start}-${end}/${fileSize}`,
            "Content-Length": driveRes.headers.get("content-length") ?? String(chunkSize),
          },
        });
      }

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

    if (isDriveAsset && driveFileId) {
      const driveRes = await fetchDriveFileStream({
        driveFileId,
        signal: request.signal,
      });
      if (!driveRes.ok) {
        if (driveRes.status === 404) {
          throw new AuthError(404, "File not found in cloud storage");
        }
        return NextResponse.json(
          { error: "Cloud storage temporarily unavailable" },
          { status: 502 },
        );
      }
      return new NextResponse(driveRes.body, {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Length": driveRes.headers.get("content-length") ?? String(fileSize),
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
