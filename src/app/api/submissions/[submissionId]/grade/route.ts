import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { getAssignmentOwnerId } from "@/lib/auth/student-category";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";
import { OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import { AnnotationInputSchema, WritingCriteriaSchema } from "@/lib/schemas";
import { computeWritingTaskBand } from "@/lib/ielts/band-conversion";

const GradeSubmissionSchema = z.object({
  action: z.enum(["DRAFT_SAVED", "PUBLISHED", "REVISION_REQUESTED"]),
  expectedUpdatedAt: z.string().datetime().optional(),
  overallFeedback: z.string().max(6000).optional().default(""),
  overallScore: z.number().min(0).max(10000).nullable().optional(),
  maxScore: z.number().positive().max(10000).nullable().optional(),
  manualScore: z.number().min(0).max(10000).nullable().optional(),
  manualMax: z.number().positive().max(10000).nullable().optional(),
  rubricScores: WritingCriteriaSchema.nullable().optional(),
  correctedFileId: z.string().nullable().optional(),
  note: z.string().max(1000).optional(),
  overrides: z
    .array(
      z.object({
        questionId: z.string().min(1).max(128),
        overrideScore: z.number().min(0).max(10000),
        overrideNote: z.string().max(500).optional(),
      }),
    )
    .max(200)
    .optional()
    .default([]),
  clearedOverrideIds: z.array(z.string().min(1).max(128)).max(200).optional().default([]),
  annotations: z.array(AnnotationInputSchema).max(500).optional().default([]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ submissionId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { submissionId } = await context.params;

    const submission = await prisma.exerciseSubmission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        studentId: true,
        status: true,
        updatedAt: true,
        objectiveScore: true,
        objectiveMax: true,
        manualScore: true,
        manualMax: true,
        overallScore: true,
        maxScore: true,
        correctedFileId: true,
        assignment: {
          select: {
            title: true,
            assignedById: true,
            classroom: { select: { teacherId: true } },
            exercise: {
              select: {
                authorId: true,
                groups: {
                  select: {
                    questions: { select: { id: true, type: true, points: true } },
                  },
                },
              },
            },
          },
        },
        answers: {
          select: {
            questionId: true,
            responseText: true,
            autoIsCorrect: true,
            autoScore: true,
            overrideScore: true,
          },
        },
        annotations: { select: { replyAudioFileId: true } },
      },
    });
    if (!submission) throw new AuthError(404, "Submission not found");
    const ownerTeacherId = getAssignmentOwnerId(submission.assignment);
    if (user.role !== "ADMIN" && ownerTeacherId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }
    if (submission.status === "IN_PROGRESS") {
      throw new AuthError(409, "Cannot grade a submission that is still in progress.");
    }

    const body = await readJsonBody(request);
    const parsed = GradeSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid grading payload" },
        { status: 400 },
      );
    }

    const d = parsed.data;

    // Verify any referenced correctedFileId or annotation replyAudioFileId belongs to grader/admin or this submission
    await assertOwnedFileAttachments(
      user,
      [d.correctedFileId, ...d.annotations.map((a) => a.replyAudioFileId)],
      [
        ...(submission.correctedFileId ? [submission.correctedFileId] : []),
        ...submission.annotations
          .map((a) => a.replyAudioFileId)
          .filter((id): id is string => Boolean(id)),
      ],
    );

    const questionMap = new Map(
      submission.assignment.exercise.groups.flatMap((g) => g.questions.map((q) => [q.id, q])),
    );
    const validOverrides = d.overrides.filter((o) => questionMap.has(o.questionId));
    for (const ov of validOverrides) {
      const q = questionMap.get(ov.questionId)!;
      if (ov.overrideScore > q.points) {
        throw new AuthError(
          400,
          `Override score (${ov.overrideScore}) cannot exceed question maximum points (${q.points}).`,
        );
      }
    }
    const clearedSet = new Set(d.clearedOverrideIds.filter((id) => questionMap.has(id)));
    const ovMap = new Map(validOverrides.map((o) => [o.questionId, o.overrideScore]));
    const ansMap = new Map(submission.answers.map((a) => [a.questionId, a]));

    // Recompute objective score across all objective questions (including overridden/cleared items)
    let nextObjectiveScore = submission.objectiveScore;
    if (validOverrides.length > 0 || clearedSet.size > 0) {
      let sum = 0;
      let hasObj = false;
      for (const grp of submission.assignment.exercise.groups) {
        for (const q of grp.questions) {
          const ans = ansMap.get(q.id);
          const ovScore = ovMap.get(q.id);
          const existingOv = clearedSet.has(q.id) ? null : ans?.overrideScore;
          const isObj = OBJECTIVE_QUESTION_TYPES.has(q.type) || ans?.autoIsCorrect != null || ovScore != null;
          if (!isObj) continue;
          const val = ovScore ?? existingOv ?? ans?.autoScore;
          if (val != null) {
            hasObj = true;
            sum += val;
          }
        }
      }
      if (hasObj) nextObjectiveScore = sum;
    }

    const rubricBand = d.rubricScores ? computeWritingTaskBand(d.rubricScores) : null;
    const objScoreNum = nextObjectiveScore ?? 0;
    const objMaxNum = submission.objectiveMax ?? 0;
    let nonWritingManualPoints = 0;
    for (const grp of submission.assignment.exercise.groups) {
      for (const q of grp.questions) {
        if (q.type === "SPEAKING_AUDIO" || q.type === "FILE_UPLOAD") {
          nonWritingManualPoints += q.points;
        }
      }
    }

    if (
      d.overallScore !== undefined &&
      d.overallScore !== null &&
      nextObjectiveScore != null &&
      d.overallScore < objScoreNum
    ) {
      throw new AuthError(
        400,
        `Overall score (${d.overallScore}) cannot be lower than the objective score (${objScoreNum}).`,
      );
    }

    // Keep manualScore / manualMax strictly separate from objectiveScore / objectiveMax
    // so re-saving or re-publishing mixed exercises never double-counts objective points.
    // Supports mixed FREE_WRITING (rubricBand out of 9) + SPEAKING_AUDIO/FILE_UPLOAD (manualScore/manualMax).
    const hasExplicitManual = d.manualScore !== undefined && d.manualScore !== null;
    let nextManualScore: number | null;
    let nextManualMax: number | null;
    let computedOverall: number | null;
    let computedMax: number | null;

    if (rubricBand != null && hasExplicitManual) {
      nextManualScore = d.manualScore!;
      nextManualMax =
        d.manualMax ??
        (nonWritingManualPoints > 0 ? nonWritingManualPoints : submission.manualMax ?? 10);
      if (nextManualScore > nextManualMax) {
        throw new AuthError(
          400,
          `Manual score (${nextManualScore}) cannot exceed maximum manual score (${nextManualMax}).`,
        );
      }
      computedOverall =
        d.overallScore !== undefined && d.overallScore !== null
          ? d.overallScore
          : Number((objScoreNum + rubricBand + nextManualScore).toFixed(1));
      computedMax =
        d.maxScore !== undefined && d.maxScore !== null
          ? d.maxScore
          : objMaxNum + 9 + nextManualMax;
    } else if (rubricBand != null) {
      nextManualScore = rubricBand;
      nextManualMax = d.manualMax ?? 9;
      computedOverall =
        d.overallScore !== undefined && d.overallScore !== null
          ? d.overallScore
          : Number((objScoreNum + rubricBand).toFixed(1));
      computedMax =
        d.maxScore !== undefined && d.maxScore !== null ? d.maxScore : objMaxNum + nextManualMax;
    } else {
      nextManualScore =
        d.manualScore !== undefined
          ? d.manualScore
          : d.overallScore !== undefined && d.overallScore !== null
            ? Math.max(0, d.overallScore - objScoreNum)
            : submission.manualScore;
      nextManualMax =
        d.manualMax !== undefined
          ? d.manualMax
          : d.maxScore !== undefined && d.maxScore !== null
            ? Math.max(0, d.maxScore - objMaxNum) || null
            : submission.manualMax ?? (nonWritingManualPoints > 0 ? nonWritingManualPoints : null);
      if (nextManualScore != null && nextManualMax != null && nextManualScore > nextManualMax) {
        throw new AuthError(
          400,
          `Manual score (${nextManualScore}) cannot exceed maximum manual score (${nextManualMax}).`,
        );
      }
      computedOverall =
        d.overallScore !== undefined && d.overallScore !== null
          ? d.overallScore
          : nextManualScore != null
            ? Number((objScoreNum + nextManualScore).toFixed(1))
            : nextObjectiveScore ?? submission.overallScore;
      computedMax =
        d.maxScore !== undefined && d.maxScore !== null
          ? d.maxScore
          : nextManualMax != null
            ? objMaxNum + nextManualMax
            : submission.maxScore ?? submission.objectiveMax ?? 9;
    }

    if (
      computedOverall != null &&
      computedMax != null &&
      computedMax > 0 &&
      computedOverall > computedMax
    ) {
      throw new AuthError(
        400,
        `Overall score (${computedOverall}) cannot exceed maximum score (${computedMax}).`,
      );
    }

    const isRegrade = submission.status === "GRADED" && d.action === "PUBLISHED";
    const isDraftOnGraded = submission.status === "GRADED" && d.action === "DRAFT_SAVED";
    const revisionAction = isRegrade ? "REGRADED" : d.action;
    const nextStatus =
      d.action === "PUBLISHED"
        ? "GRADED"
        : d.action === "REVISION_REQUESTED"
          ? "REVISION_REQUESTED"
          : submission.status === "GRADED"
            ? "GRADED"
            : submission.status === "REVISION_REQUESTED"
              ? "REVISION_REQUESTED"
              : "IN_REVIEW";

    const expectedUpdatedAt = d.expectedUpdatedAt
      ? new Date(d.expectedUpdatedAt)
      : submission.updatedAt;

    const snapshotStr = JSON.stringify({
      status: nextStatus,
      overallScore: computedOverall,
      maxScore: computedMax,
      manualScore: nextManualScore,
      manualMax: nextManualMax,
      rubric: d.rubricScores,
      overallFeedback: d.overallFeedback,
      correctedFileId: d.correctedFileId ?? null,
      overrides: validOverrides,
      clearedOverrideIds: [...clearedSet],
      annotations: d.annotations,
      annotationCount: d.annotations.length,
      answerTexts: Object.fromEntries(
        submission.answers
          .filter((a) => a.responseText)
          .map((a) => [a.questionId, a.responseText]),
      ),
    });

    const updated = await prisma.$transaction(async (tx) => {
      if (isDraftOnGraded) {
        const fresh = await tx.exerciseSubmission.findUnique({
          where: { id: submissionId },
          select: { status: true, updatedAt: true },
        });
        if (
          !fresh ||
          fresh.status !== "GRADED" ||
          fresh.updatedAt.getTime() !== expectedUpdatedAt.getTime()
        ) {
          throw new AuthError(
            409,
            "This submission was updated by another request. Please reload and try again.",
          );
        }
      } else {
        const claim = await tx.exerciseSubmission.updateMany({
          where: {
            id: submissionId,
            status: submission.status,
            updatedAt: expectedUpdatedAt,
          },
          data: {
            status: nextStatus,
            gradedById: user.id,
            ...(d.action === "PUBLISHED" ? { gradedAt: new Date() } : {}),
            objectiveScore: nextObjectiveScore,
            overallScore: computedOverall,
            maxScore: computedMax,
            manualScore: nextManualScore,
            manualMax: nextManualMax,
            ...(d.rubricScores !== undefined
              ? { rubricScoresJson: d.rubricScores ? JSON.stringify(d.rubricScores) : null }
              : {}),
            overallFeedback: d.overallFeedback,
            ...(d.correctedFileId !== undefined ? { correctedFileId: d.correctedFileId } : {}),
          },
        });
        if (claim.count === 0) {
          throw new AuthError(
            409,
            "This submission was updated by another request. Please reload and try again.",
          );
        }

        if (clearedSet.size > 0) {
          await tx.submissionAnswer.updateMany({
            where: { submissionId, questionId: { in: [...clearedSet] } },
            data: { overrideScore: null, overrideNote: null },
          });
        }
        for (const ov of validOverrides) {
          await tx.submissionAnswer.upsert({
            where: { submissionId_questionId: { submissionId, questionId: ov.questionId } },
            update: { overrideScore: ov.overrideScore, overrideNote: ov.overrideNote ?? null },
            create: {
              submissionId,
              questionId: ov.questionId,
              overrideScore: ov.overrideScore,
              overrideNote: ov.overrideNote ?? null,
            },
          });
        }

        // Sync annotations cleanly
        await tx.annotation.deleteMany({ where: { submissionId } });
        if (d.annotations.length > 0) {
          await tx.annotation.createMany({
            data: d.annotations.map((a) => ({
              authorId: user.id,
              submissionId,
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

      // Coalesce rapid consecutive DRAFT_SAVED entries from the same grader within 5 minutes
      let coalesced = false;
      if (revisionAction === "DRAFT_SAVED") {
        const latestRev = await tx.gradeRevision.findFirst({
          where: { submissionId },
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
            submissionId,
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
            userId: submission.studentId,
            type: d.action === "PUBLISHED" ? "GRADE_PUBLISHED" : "REVISION_REQUESTED",
            title:
              d.action === "PUBLISHED"
                ? `Feedback published: ${submission.assignment.title}`
                : `Revision requested: ${submission.assignment.title}`,
            body:
              d.action === "PUBLISHED"
                ? `Score: ${computedOverall ?? "—"}/${computedMax} · ${d.annotations.length} ${d.annotations.length === 1 ? "annotation" : "annotations"}`
                : d.note?.trim() || "Your teacher requested a revised draft.",
            href: `/submissions/${submissionId}`,
          },
        });
      }

      return tx.exerciseSubmission.findUniqueOrThrow({ where: { id: submissionId } });
    });

    if (!isDraftOnGraded) {
      const affectedFileIds = new Set(
        [
          submission.correctedFileId,
          d.correctedFileId,
          ...submission.annotations.map((a) => a.replyAudioFileId),
          ...d.annotations.map((a) => a.replyAudioFileId),
        ].filter((id): id is string => typeof id === "string" && id.length > 0),
      );
      for (const fileId of affectedFileIds) {
        invalidateFileReadGrantCache(fileId);
      }
      await cleanupOrphanedFileAssets([
        submission.correctedFileId,
        ...submission.annotations.map((a) => a.replyAudioFileId),
      ]);
    }

    return NextResponse.json({
      submission: updated,
      ...(isDraftOnGraded ? { draftSavedOnly: true } : {}),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
