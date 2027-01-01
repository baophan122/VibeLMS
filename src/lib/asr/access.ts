import { prisma } from "@/lib/db";
import { canAuthenticatedUserReadFile } from "@/lib/storage/file-access";

export type AuthUserLite = { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" };

export function isTranscribableMediaAsset(asset: {
  category: string;
  mimeType: string;
}): boolean {
  if (asset.category === "AUDIO" || asset.category === "VIDEO") return true;
  const mime = (asset.mimeType || "").toLowerCase();
  return mime.startsWith("audio/") || mime.startsWith("video/");
}

/**
 * Returns true if the student currently has an active IN_PROGRESS IELTS Exam Mode
 * attempt for a test that uses this audio file — preventing transcript/caption leaks during exams.
 */
export async function isBlockedByActiveIeltsExam(
  user: AuthUserLite,
  fileAssetId: string,
): Promise<boolean> {
  if (user.role !== "STUDENT") return false;
  const blockingAttempt = await prisma.ieltsAttempt.findFirst({
    where: {
      studentId: user.id,
      status: "IN_PROGRESS",
      mode: "EXAM",
      test: {
        sections: {
          some: {
            OR: [
              { audioFileId: fileAssetId },
              { groups: { some: { audioFileId: fileAssetId } } },
              { groups: { some: { mediaFileId: fileAssetId } } },
            ],
          },
        },
      },
    },
    select: { id: true },
  });
  return Boolean(blockingAttempt);
}

/**
 * Checks whether a TEACHER or ADMIN is authorized to trigger or edit a transcript
 * for the given FileAsset (admin, uploader, classroom teacher of a material, or IELTS test author).
 */
export async function canUserManageFileTranscript(
  user: AuthUserLite,
  asset: { id: string; uploaderId: string },
): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  if (user.role !== "TEACHER") return false;
  if (asset.uploaderId === user.id) return true;

  const [material, ieltsTest] = await Promise.all([
    prisma.learningMaterial.findUnique({
      where: { fileAssetId: asset.id },
      select: {
        uploaderId: true,
        classroom: { select: { teacherId: true } },
      },
    }),
    prisma.ieltsTest.findFirst({
      where: {
        authorId: user.id,
        sections: {
          some: {
            OR: [
              { audioFileId: asset.id },
              { groups: { some: { audioFileId: asset.id } } },
            ],
          },
        },
      },
      select: { id: true },
    }),
  ]);

  if (material && (material.uploaderId === user.id || material.classroom?.teacherId === user.id)) {
    return true;
  }
  if (ieltsTest) return true;

  return canAuthenticatedUserReadFile(user, asset);
}
