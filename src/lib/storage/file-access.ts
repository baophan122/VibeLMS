import { prisma } from "@/lib/db";
import { canViewUserProfile } from "@/lib/auth/profile-access";
import {
  getStudentCategoryContext,
  studentAssignmentsWhere,
  teacherOwnedAssignmentWhere,
  type StudentCategoryContext,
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

const FILE_READ_CACHE_TTL_MS = 12_000;
const FILE_READ_CACHE_MAX_ENTRIES = 2_000;

const globalForFileReadCache = globalThis as typeof globalThis & {
  __vibeFileReadGrantCache?: Map<string, number>;
};

function getGrantCache(): Map<string, number> {
  if (!globalForFileReadCache.__vibeFileReadGrantCache) {
    globalForFileReadCache.__vibeFileReadGrantCache = new Map<string, number>();
  }
  return globalForFileReadCache.__vibeFileReadGrantCache;
}

export function invalidateFileReadGrantCache(fileId?: string): void {
  const cache = getGrantCache();
  if (!fileId) {
    cache.clear();
    return;
  }
  const suffix = `:${fileId}`;
  for (const key of cache.keys()) {
    if (key.endsWith(suffix)) {
      cache.delete(key);
    }
  }
}

export function invalidateFileReadGrantsForUser(userId: string): void {
  if (!userId) return;
  const cache = getGrantCache();
  const segment = `:${userId}:`;
  for (const key of cache.keys()) {
    if (key.includes(segment)) {
      cache.delete(key);
    }
  }
}

function getCachedGrant(cacheKey: string, nowMs: number): boolean {
  const cache = getGrantCache();
  const expiresAt = cache.get(cacheKey);
  if (expiresAt === undefined) return false;
  if (expiresAt > nowMs) return true;
  cache.delete(cacheKey);
  return false;
}

function setCachedGrant(cacheKey: string, nowMs: number): void {
  const cache = getGrantCache();
  if (cache.size >= FILE_READ_CACHE_MAX_ENTRIES && !cache.has(cacheKey)) {
    for (const [k, exp] of cache.entries()) {
      if (exp <= nowMs) {
        cache.delete(k);
      }
    }
    if (cache.size >= FILE_READ_CACHE_MAX_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
  }
  cache.set(cacheKey, nowMs + FILE_READ_CACHE_TTL_MS);
}

type AuthUser = { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" };
type GrantOutcome = { allowed: boolean; cacheable: boolean };

async function checkSubmissionGrant(user: AuthUser, assetId: string): Promise<GrantOutcome> {
  const [directGrant, answerGrant] = await Promise.all([
    prisma.exerciseSubmission.findFirst({
      where:
        user.role === "TEACHER"
          ? {
              AND: [
                { OR: [{ attachedFileId: assetId }, { correctedFileId: assetId }] },
                { assignment: teacherOwnedAssignmentWhere(user.id) },
              ],
            }
          : {
              studentId: user.id,
              OR: [
                { attachedFileId: assetId },
                {
                  correctedFileId: assetId,
                  status: { in: [...STUDENT_VISIBLE_FEEDBACK_STATUSES] },
                },
              ],
            },
      select: { id: true },
    }),
    prisma.submissionAnswer.findFirst({
      where:
        user.role === "TEACHER"
          ? {
              fileAssetId: assetId,
              submission: { assignment: teacherOwnedAssignmentWhere(user.id) },
            }
          : {
              fileAssetId: assetId,
              submission: { studentId: user.id },
            },
      select: { id: true },
    }),
  ]);
  return { allowed: Boolean(directGrant || answerGrant), cacheable: true };
}

async function checkAttemptGrant(user: AuthUser, assetId: string): Promise<GrantOutcome> {
  const [directGrant, responseGrant] = await Promise.all([
    prisma.ieltsAttempt.findFirst({
      where:
        user.role === "TEACHER"
          ? {
              AND: [{ correctedFileId: assetId }, teacherOwnedIeltsAttemptWhere(user.id)],
            }
          : {
              studentId: user.id,
              correctedFileId: assetId,
              status: { in: [...STUDENT_VISIBLE_FEEDBACK_STATUSES] },
            },
      select: { id: true },
    }),
    prisma.ieltsResponse.findFirst({
      where:
        user.role === "TEACHER"
          ? {
              fileAssetId: assetId,
              attempt: teacherOwnedIeltsAttemptWhere(user.id),
            }
          : {
              fileAssetId: assetId,
              attempt: { studentId: user.id },
            },
      select: { id: true },
    }),
  ]);
  return { allowed: Boolean(directGrant || responseGrant), cacheable: true };
}

async function checkAnnotationGrant(user: AuthUser, assetId: string): Promise<GrantOutcome> {
  const annGrant = await prisma.annotation.findFirst({
    where: {
      replyAudioFileId: assetId,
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
          ? { ieltsAttempt: teacherOwnedIeltsAttemptWhere(user.id) }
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
  return { allowed: Boolean(annGrant), cacheable: true };
}

async function findLinkedExerciseIds(assetId: string): Promise<string[]> {
  const [worksheetRows, groupRows] = await Promise.all([
    prisma.exercise.findMany({
      where: { worksheetFileId: assetId },
      select: { id: true },
    }),
    prisma.questionGroup.findMany({
      where: {
        exerciseId: { not: null },
        OR: [{ mediaFileId: assetId }, { audioFileId: assetId }],
      },
      select: { exerciseId: true },
    }),
  ]);
  const ids = new Set<string>();
  for (const row of worksheetRows) ids.add(row.id);
  for (const row of groupRows) {
    if (row.exerciseId) ids.add(row.exerciseId);
  }
  return Array.from(ids);
}

async function checkExerciseGrant(
  user: AuthUser,
  assetId: string,
  studentCtx: StudentCategoryContext | null,
): Promise<GrantOutcome> {
  if (user.role !== "TEACHER" && !studentCtx) {
    return { allowed: false, cacheable: false };
  }

  const linkedExerciseIds = await findLinkedExerciseIds(assetId);
  if (linkedExerciseIds.length === 0) {
    return { allowed: false, cacheable: false };
  }

  if (user.role === "TEACHER") {
    const teacherExGrant = await prisma.exercise.findFirst({
      where: {
        id: { in: linkedExerciseIds },
        OR: [
          { authorId: user.id },
          { assignments: { some: teacherOwnedAssignmentWhere(user.id) } },
        ],
      },
      select: { id: true },
    });
    return { allowed: Boolean(teacherExGrant), cacheable: true };
  }

  const now = new Date();
  const baseStudentAssignWhere = studentAssignmentsWhere(studentCtx!, user.id);
  const exCandidates = await prisma.exercise.findMany({
    where: {
      id: { in: linkedExerciseIds },
      status: "PUBLISHED",
      assignments: {
        some: {
          AND: [
            baseStudentAssignWhere,
            { OR: [{ openAt: null }, { openAt: { lte: now } }] },
          ],
        },
      },
    },
    select: {
      id: true,
      authorId: true,
      audienceScope: true,
      audienceClassroomId: true,
      audienceStudentId: true,
      assignments: {
        where: baseStudentAssignWhere,
        select: { openAt: true },
      },
    },
  });

  const permitted = exCandidates.filter((ex) =>
    canStudentAccessExerciseByAudience(user, ex, studentCtx!),
  );
  if (permitted.length === 0) {
    return { allowed: false, cacheable: false };
  }

  const hasFutureOpenAt = permitted.some((ex) =>
    ex.assignments.some((a) => a.openAt !== null && a.openAt > now),
  );
  return { allowed: true, cacheable: !hasFutureOpenAt };
}

async function findLinkedIeltsTestIds(assetId: string): Promise<string[]> {
  const [sectionRows, groupRows] = await Promise.all([
    prisma.ieltsSection.findMany({
      where: { audioFileId: assetId },
      select: { testId: true },
    }),
    prisma.questionGroup.findMany({
      where: {
        ieltsSectionId: { not: null },
        OR: [{ mediaFileId: assetId }, { audioFileId: assetId }],
      },
      select: { ieltsSection: { select: { testId: true } } },
    }),
  ]);
  const ids = new Set<string>();
  for (const row of sectionRows) ids.add(row.testId);
  for (const row of groupRows) {
    if (row.ieltsSection?.testId) ids.add(row.ieltsSection.testId);
  }
  return Array.from(ids);
}

async function checkIeltsGrant(
  user: AuthUser,
  assetId: string,
  studentCtx: StudentCategoryContext | null,
): Promise<GrantOutcome> {
  const linkedTestIds = await findLinkedIeltsTestIds(assetId);
  if (linkedTestIds.length === 0) {
    return { allowed: false, cacheable: false };
  }

  if (user.role === "TEACHER") {
    const teacherIeltsGrant = await prisma.ieltsTest.findFirst({
      where: {
        id: { in: linkedTestIds },
        OR: [
          { authorId: user.id },
          { status: "PUBLISHED", audienceScope: { not: "PRIVATE" } },
          { assignments: { some: { classroom: { teacherId: user.id } } } },
        ],
      },
      select: { id: true },
    });
    return { allowed: Boolean(teacherIeltsGrant), cacheable: true };
  }

  const hasIelts = Boolean(studentCtx?.isIeltsStudent);
  const ieltsCandidates = await prisma.ieltsTest.findMany({
    where: {
      AND: [
        { id: { in: linkedTestIds } },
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

  if (ieltsCandidates.length === 0) {
    return { allowed: false, cacheable: false };
  }

  const now = new Date();
  let allowed = false;
  let hasSensitiveAssignment = false;

  for (const test of ieltsCandidates) {
    if (
      test.assignments.some(
        (assign) => (assign.openAt !== null && assign.openAt > now) || !assign.allowPractice,
      )
    ) {
      hasSensitiveAssignment = true;
    }

    // Unassigned tests (Practice Library / historical archived-class attempt) are accessible
    if (test.assignments.length === 0) {
      allowed = true;
      continue;
    }

    // Enforce active classroom assignment embargo (`openAt > now`) and Exam-only lock (`allowPractice === false`)
    const permitted = test.assignments.some((assign) => {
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
    if (permitted) {
      allowed = true;
    }
  }

  return { allowed, cacheable: allowed && !hasSensitiveAssignment };
}

async function resolveAvatarAccess(
  user: AuthUser,
  avatarOwner: { id: string; assignedTeacherId: string | null },
): Promise<boolean> {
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

function resolveCombinedGrants(outcomes: GrantOutcome[]): GrantOutcome {
  let allowed = false;
  let cacheable = false;
  for (const outcome of outcomes) {
    if (outcome.allowed) {
      allowed = true;
      if (outcome.cacheable) {
        cacheable = true;
      }
    }
  }
  return { allowed, cacheable };
}

export async function canAuthenticatedUserReadFile(
  user: AuthUser,
  asset: { id: string; uploaderId: string; category?: string | null },
): Promise<boolean> {
  if (user.role === "ADMIN" || asset.uploaderId === user.id) {
    return true;
  }

  const nowMs = Date.now();
  const cacheKey = `${user.role}:${user.id}:${asset.id}`;
  if (getCachedGrant(cacheKey, nowMs)) {
    return true;
  }

  const finishGrant = (allowed: boolean, cacheable: boolean): boolean => {
    if (allowed && cacheable) {
      setCachedGrant(cacheKey, Date.now());
    }
    return allowed;
  };

  let studentCtxPromise: Promise<StudentCategoryContext> | null = null;
  const getStudentCtx = (): Promise<StudentCategoryContext | null> => {
    if (user.role !== "STUDENT") return Promise.resolve(null);
    if (!studentCtxPromise) {
      studentCtxPromise = getStudentCategoryContext(user.id);
    }
    return studentCtxPromise;
  };

  const fetchMaterial = () =>
    prisma.learningMaterial.findUnique({
      where: { fileAssetId: asset.id },
      select: {
        visibility: true,
        classroomId: true,
        targetStudentId: true,
        uploaderId: true,
        classroom: { select: { teacherId: true } },
      },
    });

  const fetchAvatar = () =>
    prisma.user.findUnique({
      where: { avatarFileId: asset.id },
      select: { id: true, assignedTeacherId: true },
    });

  const category = asset.category ?? undefined;

  // Positive-allowlist authorization: unlinked uploads and draft curriculum assets
  // are never readable by anyone other than the uploader or an admin.

  // Fast path 1: Speaking recordings and teacher-corrected files almost exclusively belong
  // to submissions, IELTS attempts, or annotation voice replies.
  if (category === "SPEAKING_RECORDING" || category === "CORRECTED_FILE") {
    const primary = resolveCombinedGrants(
      await Promise.all([
        checkSubmissionGrant(user, asset.id),
        checkAttemptGrant(user, asset.id),
        checkAnnotationGrant(user, asset.id),
      ]),
    );
    if (primary.allowed) {
      return finishGrant(true, primary.cacheable);
    }

    const [material, avatarOwner, studentCtx] = await Promise.all([
      fetchMaterial(),
      fetchAvatar(),
      getStudentCtx(),
    ]);
    if (material) {
      const materialAllowed = canUserAccessMaterialByAudience(
        user,
        {
          visibility: material.visibility,
          uploaderId: material.uploaderId,
          classroomId: material.classroomId,
          targetStudentId: material.targetStudentId,
          classroomTeacherId: material.classroom?.teacherId ?? null,
        },
        studentCtx,
      );
      if (materialAllowed) {
        return finishGrant(true, true);
      }
    }
    if (avatarOwner) {
      return finishGrant(await resolveAvatarAccess(user, avatarOwner), true);
    }

    const fallback = resolveCombinedGrants(
      await Promise.all([
        checkExerciseGrant(user, asset.id, studentCtx),
        checkIeltsGrant(user, asset.id, studentCtx),
      ]),
    );
    return finishGrant(fallback.allowed, fallback.cacheable);
  }

  // Fast path 2: Documents and videos are primarily learning materials or curriculum assets.
  if (category === "DOCUMENT" || category === "VIDEO") {
    const [material, studentCtx] = await Promise.all([fetchMaterial(), getStudentCtx()]);
    if (material) {
      const materialAllowed = canUserAccessMaterialByAudience(
        user,
        {
          visibility: material.visibility,
          uploaderId: material.uploaderId,
          classroomId: material.classroomId,
          targetStudentId: material.targetStudentId,
          classroomTeacherId: material.classroom?.teacherId ?? null,
        },
        studentCtx,
      );
      if (materialAllowed) {
        return finishGrant(true, true);
      }
    }

    const curriculum = resolveCombinedGrants(
      await Promise.all([
        checkExerciseGrant(user, asset.id, studentCtx),
        checkIeltsGrant(user, asset.id, studentCtx),
      ]),
    );
    if (curriculum.allowed) {
      return finishGrant(true, curriculum.cacheable);
    }

    const [avatarOwner, subGrant, attemptGrant, annGrant] = await Promise.all([
      fetchAvatar(),
      checkSubmissionGrant(user, asset.id),
      checkAttemptGrant(user, asset.id),
      checkAnnotationGrant(user, asset.id),
    ]);
    if (avatarOwner) {
      return finishGrant(await resolveAvatarAccess(user, avatarOwner), true);
    }
    const secondary = resolveCombinedGrants([subGrant, attemptGrant, annGrant]);
    return finishGrant(secondary.allowed, secondary.cacheable);
  }

  // Fast path 3: Audio files are typically learning materials, IELTS/Exercise audio, or voice replies.
  if (category === "AUDIO") {
    const [material, studentCtx] = await Promise.all([fetchMaterial(), getStudentCtx()]);
    if (material) {
      const materialAllowed = canUserAccessMaterialByAudience(
        user,
        {
          visibility: material.visibility,
          uploaderId: material.uploaderId,
          classroomId: material.classroomId,
          targetStudentId: material.targetStudentId,
          classroomTeacherId: material.classroom?.teacherId ?? null,
        },
        studentCtx,
      );
      if (materialAllowed) {
        return finishGrant(true, true);
      }
    }

    const audioGrants = resolveCombinedGrants(
      await Promise.all([
        checkIeltsGrant(user, asset.id, studentCtx),
        checkExerciseGrant(user, asset.id, studentCtx),
        checkAnnotationGrant(user, asset.id),
        checkSubmissionGrant(user, asset.id),
        checkAttemptGrant(user, asset.id),
      ]),
    );
    if (audioGrants.allowed) {
      return finishGrant(true, audioGrants.cacheable);
    }

    const avatarOwner = await fetchAvatar();
    if (avatarOwner) {
      return finishGrant(await resolveAvatarAccess(user, avatarOwner), true);
    }
    return false;
  }

  // Default / IMAGE / uncategorized path: check material + avatar + studentCtx in parallel,
  // then batch all remaining entity checks in one parallel wave.
  const [material, avatarOwner, studentCtx] = await Promise.all([
    fetchMaterial(),
    fetchAvatar(),
    getStudentCtx(),
  ]);

  if (material) {
    const materialAllowed = canUserAccessMaterialByAudience(
      user,
      {
        visibility: material.visibility,
        uploaderId: material.uploaderId,
        classroomId: material.classroomId,
        targetStudentId: material.targetStudentId,
        classroomTeacherId: material.classroom?.teacherId ?? null,
      },
      studentCtx,
    );
    if (materialAllowed) {
      return finishGrant(true, true);
    }
  }

  if (avatarOwner) {
    return finishGrant(await resolveAvatarAccess(user, avatarOwner), true);
  }

  const combined = resolveCombinedGrants(
    await Promise.all([
      checkSubmissionGrant(user, asset.id),
      checkAttemptGrant(user, asset.id),
      checkAnnotationGrant(user, asset.id),
      checkExerciseGrant(user, asset.id, studentCtx),
      checkIeltsGrant(user, asset.id, studentCtx),
    ]),
  );
  return finishGrant(combined.allowed, combined.cacheable);
}
