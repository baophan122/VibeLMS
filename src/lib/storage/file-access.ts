import { prisma } from "@/lib/db";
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
import {
  STUDENT_VISIBLE_FEEDBACK_STATUSES,
  teacherOwnedIeltsAttemptWhere,
} from "@/lib/grading/submission-visibility";

export async function canAuthenticatedUserReadFile(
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

  // 6. Exercise worksheet / question group media
  const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
  const exGrant = await prisma.exercise.findFirst({
    where: {
      AND: [
        {
          OR: [
            { worksheetFileId: asset.id },
            { groups: { some: { mediaFileId: asset.id } } },
            { groups: { some: { audioFileId: asset.id } } },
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

  // 7. IELTS section audio / question group media
  if (user.role === "TEACHER") {
    const teacherIeltsGrant = await prisma.ieltsTest.findFirst({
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
          {
            OR: [
              { authorId: user.id },
              { status: "PUBLISHED", audienceScope: { not: "PRIVATE" } },
              { assignments: { some: { classroom: { teacherId: user.id } } } },
            ],
          },
        ],
      },
      select: { id: true },
    });
    if (teacherIeltsGrant) return true;
  } else {
    const hasIelts = await userHasIeltsAccess(user);
    const ieltsCandidates = await prisma.ieltsTest.findMany({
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
          hasIelts
            ? {
                OR: [
                  buildVisibleIeltsTestsWhere(user, studentCtx),
                  { status: "PUBLISHED", attempts: { some: { studentId: user.id } } },
                ],
              }
            : { status: "PUBLISHED", attempts: { some: { studentId: user.id } } },
        ],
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
            status: true,
          },
        },
      },
    });

    if (ieltsCandidates.length > 0) {
      const now = new Date();
      const permitted = ieltsCandidates.some((test) => {
        // Unassigned tests (Practice Library / historical archived-class attempt) are accessible
        if (test.assignments.length === 0) return true;

        // Enforce active classroom assignment embargo (`openAt > now`) and Exam-only lock (`allowPractice === false`)
        return test.assignments.some((assign) => {
          if (assign.openAt && assign.openAt > now) {
            return false;
          }
          if (assign.allowPractice) {
            return true;
          }
          // When practice is disabled, require an active or completed attempt on this assignment
          return test.attempts.some(
            (att) =>
              att.assignmentId === assign.id &&
              (att.status === "IN_PROGRESS" ||
                att.status === "SUBMITTED" ||
                att.status === "IN_REVIEW" ||
                att.status === "GRADED" ||
                att.status === "REVISION_REQUESTED"),
          );
        });
      });
      if (permitted) return true;
    }
  }

  return false;
}
