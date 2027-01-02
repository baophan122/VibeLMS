import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import {
  AnnotationInputSchema,
  SpeakingCriteriaSchema,
  WritingCriteriaSchema,
} from "@/lib/schemas";
import {
  computeOverallIeltsBand,
  computeOverallWritingBand,
  computeSpeakingBand,
  computeWritingTaskBand,
  rawToListeningBand,
  rawToReadingBand,
  type IeltsModule,
} from "@/lib/ielts/band-conversion";
import { OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import { filterSectionsForAttempt } from "@/lib/ielts/attempt-scope";
import { canTeacherAccessIeltsAttempt } from "@/lib/grading/submission-visibility";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";

const GradeAttemptSchema = z.object({
  action: z.enum(["DRAFT_SAVED", "PUBLISHED", "REVISION_REQUESTED"]),
  expectedUpdatedAt: z.string().datetime().optional(),
  overallFeedback: z.string().max(8000).optional().default(""),
  note: z.string().max(1000).optional(),
  correctedFileId: z.string().nullable().optional(),
  blankTasks: z
    .object({
      task1: z.boolean().optional(),
      task2: z.boolean().optional(),
      speaking: z.boolean().optional(),
    })
    .optional()
    .default({}),
  rubricScores: z
    .object({
      task1: WritingCriteriaSchema.nullable().optional(),
      task2: WritingCriteriaSchema.nullable().optional(),
      speaking: SpeakingCriteriaSchema.nullable().optional(),
    })
    .optional()
    .default({}),
  overrides: z
    .array(
      z.object({
        questionId: z.string().min(1).max(128),
        overrideScore: z.number().min(0).max(100),
        overrideNote: z.string().max(500).optional(),
      }),
    )
    .max(200)
    .optional()
    .default([]),
  clearedOverrideIds: z.array(z.string().min(1).max(128)).max(200).optional().default([]),
  annotations: z.array(AnnotationInputSchema).max(500).optional().default([]),
});

const ZERO_WRITING_CRITERIA = {
  taskAchievement: 0,
  coherenceCohesion: 0,
  lexicalResource: 0,
  grammaticalRange: 0,
};

const ZERO_SPEAKING_CRITERIA = {
  fluencyCoherence: 0,
  lexicalResource: 0,
  grammaticalRange: 0,
  pronunciation: 0,
};

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { attemptId } = await context.params;

    const attempt = await prisma.ieltsAttempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        studentId: true,
        assignmentId: true,
        ownerTeacherId: true,
        status: true,
        updatedAt: true,
        selectedGroupIdsJson: true,
        correctedFileId: true,
        listeningBand: true,
        readingBand: true,
        student: {
          select: {
            role: true,
            assignedTeacherId: true,
            memberships: {
              where: { classroom: { isArchived: false } },
              select: { classroom: { select: { teacherId: true, isArchived: true } } },
            },
          },
        },
        test: {
          select: {
            title: true,
            authorId: true,
            module: true,
            sections: {
              orderBy: { orderIndex: "asc" },
              select: {
                skill: true,
                durationSec: true,
                groups: {
                  orderBy: { orderIndex: "asc" },
                  select: {
                    id: true,
                    questions: { select: { id: true, type: true, points: true } },
                  },
                },
              },
            },
          },
        },
        assignment: { select: { classroom: { select: { teacherId: true } } } },
        responses: { select: { questionId: true, autoScore: true, overrideScore: true } },
        annotations: { select: { replyAudioFileId: true } },
      },
    });
    if (!attempt) throw new AuthError(404, "Attempt not found");

    const allowedTeacher = canTeacherAccessIeltsAttempt(user, attempt);
    if (!allowedTeacher) throw new AuthError(403, "Forbidden");
    if (attempt.status === "IN_PROGRESS") {
      throw new AuthError(409, "Cannot grade an attempt that is still in progress.");
    }

    const body = await readJsonBody(request);
    const parsed = GradeAttemptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid grading payload" },
        { status: 400 },
      );
    }

    const d = parsed.data;

    // Verify any referenced correctedFileId or annotation replyAudioFileId belongs to grader/admin or this attempt
    await assertOwnedFileAttachments(
      user,
      [d.correctedFileId, ...d.annotations.map((a) => a.replyAudioFileId)],
      [
        ...(attempt.correctedFileId ? [attempt.correctedFileId] : []),
        ...attempt.annotations
          .map((a) => a.replyAudioFileId)
          .filter((id): id is string => Boolean(id)),
      ],
    );

    const scopedSections = filterSectionsForAttempt(
      attempt.test.sections,
      attempt.selectedGroupIdsJson,
    ).sections;

    const questionInfoMap = new Map<string, { skill: string; points: number; type: string }>();
    for (const sec of scopedSections) {
      for (const grp of sec.groups) {
        for (const q of grp.questions) {
          questionInfoMap.set(q.id, { skill: sec.skill, points: q.points, type: q.type });
        }
      }
    }
    const validOverrides = d.overrides.filter((o) => {
      const info = questionInfoMap.get(o.questionId);
      return Boolean(info && OBJECTIVE_QUESTION_TYPES.has(info.type));
    });
    for (const ov of validOverrides) {
      const info = questionInfoMap.get(ov.questionId)!;
      if (ov.overrideScore > info.points) {
        throw new AuthError(
          400,
          `Override score (${ov.overrideScore}) cannot exceed question maximum points (${info.points}).`,
        );
      }
    }
    const clearedSet = new Set(
      d.clearedOverrideIds.filter((id) => {
        const info = questionInfoMap.get(id);
        return Boolean(info && OBJECTIVE_QUESTION_TYPES.has(info.type));
      }),
    );
    const overrideMap = new Map(validOverrides.map((o) => [o.questionId, o]));
    const respMap = new Map(attempt.responses.map((r) => [r.questionId, r]));

    // Recompute objective raw & band scores accounting for teacher overrides (and cleared overrides)
    let lRaw = 0;
    let lMax = 0;
    let rRaw = 0;
    let rMax = 0;
    for (const sec of scopedSections) {
      for (const grp of sec.groups) {
        for (const q of grp.questions) {
          if (!OBJECTIVE_QUESTION_TYPES.has(q.type)) continue;
          const resp = respMap.get(q.id);
          const ov = overrideMap.get(q.id);
          const existingOv = clearedSet.has(q.id) ? null : resp?.overrideScore;
          const score = ov?.overrideScore ?? existingOv ?? resp?.autoScore ?? 0;
          if (sec.skill === "LISTENING") {
            lMax += q.points;
            lRaw += score;
          } else if (sec.skill === "READING") {
            rMax += q.points;
            rRaw += score;
          }
        }
      }
    }

    const listeningBand = lMax > 0 ? rawToListeningBand(lRaw, lMax) : attempt.listeningBand;
    const readingBand =
      rMax > 0
        ? rawToReadingBand(rRaw, attempt.test.module as IeltsModule, rMax)
        : attempt.readingBand;

    const writingSection = scopedSections.find((s) => s.skill === "WRITING");
    const writingQuestionCount = writingSection
      ? writingSection.groups.reduce((acc, g) => acc + g.questions.length, 0)
      : 0;
    const hasSpeakingSection = scopedSections.some(
      (s) => s.skill === "SPEAKING" && s.groups.some((g) => g.questions.length > 0),
    );

    const effectiveRubricScores = {
      task1: d.rubricScores.task1 ?? (d.blankTasks.task1 ? ZERO_WRITING_CRITERIA : null),
      task2: d.rubricScores.task2 ?? (d.blankTasks.task2 ? ZERO_WRITING_CRITERIA : null),
      speaking: d.rubricScores.speaking ?? (d.blankTasks.speaking ? ZERO_SPEAKING_CRITERIA : null),
    };

    const writingT1Band = effectiveRubricScores.task1
      ? computeWritingTaskBand(effectiveRubricScores.task1)
      : null;
    const writingT2Band = effectiveRubricScores.task2
      ? computeWritingTaskBand(effectiveRubricScores.task2)
      : null;
    const writingBand = computeOverallWritingBand(writingT1Band, writingT2Band);
    const speakingBand = effectiveRubricScores.speaking
      ? computeSpeakingBand(effectiveRubricScores.speaking)
      : null;

    if (d.action === "PUBLISHED") {
      if (writingQuestionCount >= 2 && (writingT1Band === null || writingT2Band === null)) {
        throw new AuthError(
          400,
          "Score both Writing Task 1 and Writing Task 2 before publishing (use 0 for a blank task).",
        );
      }
      if (writingQuestionCount === 1 && writingBand === null) {
        throw new AuthError(400, "Complete the Writing rubric before publishing the report.");
      }
      if (hasSpeakingSection && speakingBand === null) {
        throw new AuthError(400, "Complete the Speaking rubric before publishing the report.");
      }
    }

    const overallCalc = computeOverallIeltsBand({
      listening: listeningBand,
      reading: readingBand,
      writing: writingBand,
      speaking: speakingBand,
    });

    const isRegrade = attempt.status === "GRADED" && d.action === "PUBLISHED";
    const isDraftOnGraded = attempt.status === "GRADED" && d.action === "DRAFT_SAVED";
    const revisionAction = isRegrade ? "REGRADED" : d.action;
    const nextStatus =
      d.action === "PUBLISHED"
        ? "GRADED"
        : d.action === "REVISION_REQUESTED"
          ? "REVISION_REQUESTED"
          : attempt.status === "GRADED"
            ? "GRADED"
            : attempt.status === "REVISION_REQUESTED"
              ? "REVISION_REQUESTED"
              : "IN_REVIEW";

    const expectedUpdatedAt = d.expectedUpdatedAt
      ? new Date(d.expectedUpdatedAt)
      : attempt.updatedAt;

    const snapshotStr = JSON.stringify({
      status: nextStatus,
      listeningBand,
      readingBand,
      writingT1Band,
      writingT2Band,
      writingBand,
      speakingBand,
      overallBand: overallCalc.overall,
      rubricScores: effectiveRubricScores,
      overallFeedback: d.overallFeedback,
      correctedFileId: d.correctedFileId ?? null,
      overrides: validOverrides,
      clearedOverrideIds: [...clearedSet],
      annotations: d.annotations,
      annotationCount: d.annotations.length,
    });

    const updated = await prisma.$transaction(async (tx) => {
      if (isDraftOnGraded) {
        const fresh = await tx.ieltsAttempt.findUnique({
          where: { id: attemptId },
          select: { status: true, updatedAt: true },
        });
        if (
          !fresh ||
          fresh.status !== "GRADED" ||
          fresh.updatedAt.getTime() !== expectedUpdatedAt.getTime()
        ) {
          throw new AuthError(
            409,
            "This attempt was updated by another request. Please reload and try again.",
          );
        }
      } else {
        // Only publish overridden listening/reading bands when action === "PUBLISHED"
        // so DRAFT_SAVED (IN_REVIEW) overrides never leak onto the student's TRF Report prematurely.
        const publishObjectiveBands = d.action === "PUBLISHED";
        const claim = await tx.ieltsAttempt.updateMany({
          where: {
            id: attemptId,
            status: attempt.status,
            updatedAt: expectedUpdatedAt,
          },
          data: {
            status: nextStatus,
            gradedById: user.id,
            ...(d.action === "PUBLISHED" ? { gradedAt: new Date() } : {}),
            ...(publishObjectiveBands
              ? {
                  listeningRaw: lMax > 0 ? Math.round(lRaw) : null,
                  listeningBand,
                  readingRaw: rMax > 0 ? Math.round(rRaw) : null,
                  readingBand,
                }
              : {}),
            writingT1Band,
            writingT2Band,
            writingBand,
            speakingBand,
            overallBand: overallCalc.overall,
            rubricScoresJson: JSON.stringify(effectiveRubricScores),
            overallFeedback: d.overallFeedback,
            ...(d.correctedFileId !== undefined ? { correctedFileId: d.correctedFileId } : {}),
          },
        });
        if (claim.count === 0) {
          throw new AuthError(
            409,
            "This attempt was updated by another request. Please reload and try again.",
          );
        }

        if (clearedSet.size > 0) {
          await tx.ieltsResponse.updateMany({
            where: { attemptId, questionId: { in: [...clearedSet] } },
            data: { overrideScore: null, overrideNote: null },
          });
        }
        for (const ov of validOverrides) {
          await tx.ieltsResponse.upsert({
            where: { attemptId_questionId: { attemptId, questionId: ov.questionId } },
            update: { overrideScore: ov.overrideScore, overrideNote: ov.overrideNote ?? null },
            create: {
              attemptId,
              questionId: ov.questionId,
              skill: questionInfoMap.get(ov.questionId)!.skill,
              overrideScore: ov.overrideScore,
              overrideNote: ov.overrideNote ?? null,
            },
          });
        }

        await tx.annotation.deleteMany({ where: { ieltsAttemptId: attemptId } });
        if (d.annotations.length > 0) {
          await tx.annotation.createMany({
            data: d.annotations.map((a) => ({
              authorId: user.id,
              ieltsAttemptId: attemptId,
              targetKey: a.targetKey,
              startOffset: a.startOffset ?? null,
              endOffset: a.endOffset ?? null,
              quoteText: a.quoteText ?? null,
              audioTimeSec: a.audioTimeSec ?? null,
              category: a.category,
              severity: a.severity,
              comment: a.comment,
              suggestion: a.suggestion ?? null,
              replyAudioFileId: a.replyAudioFileId ?? null,
            })),
          });
        }
      }

      let coalesced = false;
      if (revisionAction === "DRAFT_SAVED") {
        const latestRev = await tx.gradeRevision.findFirst({
          where: { ieltsAttemptId: attemptId },
          orderBy: { createdAt: "desc" },
          select: { id: true, action: true, graderId: true, createdAt: true },
        });
        if (
          latestRev &&
          latestRev.action === "DRAFT_SAVED" &&
          latestRev.graderId === user.id &&
          Date.now() - latestRev.createdAt.getTime() < 5 * 60_000
        ) {
          await tx.gradeRevision.update({
            where: { id: latestRev.id },
            data: { note: d.note ?? null, snapshotJson: snapshotStr, createdAt: new Date() },
          });
          coalesced = true;
        }
      }
      if (!coalesced) {
        await tx.gradeRevision.create({
          data: {
            ieltsAttemptId: attemptId,
            graderId: user.id,
            action: revisionAction,
            note: d.note ?? null,
            snapshotJson: snapshotStr,
          },
        });
      }

      if (d.action === "PUBLISHED" || d.action === "REVISION_REQUESTED") {
        await tx.notification.create({
          data: {
            userId: attempt.studentId,
            type: d.action === "PUBLISHED" ? "GRADE_PUBLISHED" : "REVISION_REQUESTED",
            title:
              d.action === "PUBLISHED"
                ? `Band Report Ready: ${attempt.test.title}`
                : `Revision requested: ${attempt.test.title}`,
            body:
              d.action === "PUBLISHED"
                ? `Overall Band ${overallCalc.overall?.toFixed(1) ?? "—"} (L:${listeningBand?.toFixed(1) ?? "—"} R:${readingBand?.toFixed(1) ?? "—"} W:${writingBand?.toFixed(1) ?? "—"} S:${speakingBand?.toFixed(1) ?? "—"})`
                : d.note?.trim() || "Your teacher requested a revised draft.",
            href: `/ielts/attempts/${attemptId}/report`,
          },
        });
      }

      return tx.ieltsAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    });

    if (!isDraftOnGraded) {
      const affectedFileIds = new Set(
        [
          attempt.correctedFileId,
          d.correctedFileId,
          ...attempt.annotations.map((a) => a.replyAudioFileId),
          ...d.annotations.map((a) => a.replyAudioFileId),
        ].filter((id): id is string => typeof id === "string" && id.length > 0),
      );
      for (const fileId of affectedFileIds) {
        invalidateFileReadGrantCache(fileId);
      }
      await cleanupOrphanedFileAssets([
        attempt.correctedFileId,
        ...attempt.annotations.map((a) => a.replyAudioFileId),
      ]);
    }

    return NextResponse.json({
      attempt: updated,
      ...(isDraftOnGraded ? { draftSavedOnly: true } : {}),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
