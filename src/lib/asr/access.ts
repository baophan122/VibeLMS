import { prisma } from "@/lib/db";
import { teacherOwnedAssignmentWhere } from "@/lib/auth/student-category";
import { teacherOwnedIeltsAttemptWhere } from "@/lib/grading/submission-visibility";

export type AuthUserLite = { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" };

export function isTranscribableMediaAsset(asset: {
  category: string;
  mimeType: string;
}): boolean {
  if (
    asset.category === "AUDIO" ||
    asset.category === "VIDEO" ||
    asset.category === "SPEAKING_RECORDING"
  ) {
    return true;
  }
  const mime = (asset.mimeType || "").toLowerCase();
  return mime.startsWith("audio/") || mime.startsWith("video/");
}

/**
 * Returns true if the student must not access transcripts or captions for this media:
 * - While an IN_PROGRESS IELTS Exam Mode attempt is active on a test using this file.
 * - Whenever an active classroom IELTS assignment using this file is embargoed (`openAt > now`)
 *   or Exam-only (`allowPractice === false`) without a completed or permitted non-exam attempt.
 */
export async function isBlockedByActiveIeltsExam(
  user: AuthUserLite,
  fileAssetId: string,
): Promise<boolean> {
  if (user.role !== "STUDENT") return false;

  const tests = await prisma.ieltsTest.findMany({
    where: {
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
    select: {
      id: true,
      assignments: {
        where: {
          classroom: {
            isArchived: false,
            members: { some: { studentId: user.id } },
          },
        },
        select: {
          id: true,
          openAt: true,
          allowPractice: true,
        },
      },
      attempts: {
        where: { studentId: user.id },
        select: {
          id: true,
          assignmentId: true,
          mode: true,
          status: true,
        },
      },
    },
  });

  if (tests.length === 0) return false;

  const hasActiveExamAttempt = tests.some((test) =>
    test.attempts.some((att) => att.status === "IN_PROGRESS" && att.mode === "EXAM"),
  );
  if (hasActiveExamAttempt) return true;

  const assignedTests = tests.filter((test) => test.assignments.length > 0);
  if (assignedTests.length === 0) return false;

  const now = new Date();
  return assignedTests.some((test) =>
    test.assignments.some((assign) => {
      if (assign.openAt && assign.openAt > now) {
        return true;
      }
      if (!assign.allowPractice) {
        const hasCompletedOrPermittedNonExam = test.attempts.some(
          (att) =>
            att.assignmentId === assign.id &&
            (att.status !== "IN_PROGRESS" || att.mode === "PRACTICE"),
        );
        if (!hasCompletedOrPermittedNonExam) {
          return true;
        }
      }
      return false;
    }),
  );
}

/**
 * Checks whether a TEACHER or ADMIN is authorized to trigger or edit a transcript
 * for the given FileAsset (admin, uploader, owning classroom teacher of a material,
 * or owning IELTS test / Exercise author). Never falls back to read access.
 */
export async function canUserManageFileTranscript(
  user: AuthUserLite,
  asset: { id: string; uploaderId: string },
): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  if (user.role !== "TEACHER") return false;
  if (asset.uploaderId === user.id) return true;

  const [
    material,
    ieltsTest,
    otherAuthorIeltsTest,
    exercise,
    otherAuthorExercise,
    ieltsSpeakingResponse,
    exerciseSpeakingAnswer,
  ] = await Promise.all([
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
              { groups: { some: { mediaFileId: asset.id } } },
            ],
          },
        },
      },
      select: { id: true },
    }),
    prisma.ieltsTest.findFirst({
      where: {
        authorId: { not: user.id },
        sections: {
          some: {
            OR: [
              { audioFileId: asset.id },
              { groups: { some: { audioFileId: asset.id } } },
              { groups: { some: { mediaFileId: asset.id } } },
            ],
          },
        },
      },
      select: { id: true },
    }),
    prisma.exercise.findFirst({
      where: {
        authorId: user.id,
        OR: [
          { worksheetFileId: asset.id },
          { groups: { some: { audioFileId: asset.id } } },
          { groups: { some: { mediaFileId: asset.id } } },
        ],
      },
      select: { id: true },
    }),
    prisma.exercise.findFirst({
      where: {
        authorId: { not: user.id },
        OR: [
          { worksheetFileId: asset.id },
          { groups: { some: { audioFileId: asset.id } } },
          { groups: { some: { mediaFileId: asset.id } } },
        ],
      },
      select: { id: true },
    }),
    prisma.ieltsResponse.findFirst({
      where: {
        fileAssetId: asset.id,
        attempt: teacherOwnedIeltsAttemptWhere(user.id),
      },
      select: { id: true },
    }),
    prisma.submissionAnswer.findFirst({
      where: {
        fileAssetId: asset.id,
        submission: {
          assignment: teacherOwnedAssignmentWhere(user.id),
        },
      },
      select: { id: true },
    }),
  ]);

  if (material && (material.uploaderId === user.id || material.classroom?.teacherId === user.id)) {
    return true;
  }
  // Only allow IELTS test or Exercise author transcript edits when this FileAsset is not a
  // LearningMaterial (whose ownership is checked above) and no other author shares it
  // (the original uploader already returned true above via `asset.uploaderId === user.id`).
  if (!material && (ieltsTest || exercise) && !otherAuthorIeltsTest && !otherAuthorExercise) {
    return true;
  }
  if (ieltsSpeakingResponse || exerciseSpeakingAnswer) return true;

  return false;
}
