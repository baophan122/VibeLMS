import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { getAssignmentOwnerId } from "@/lib/auth/student-category";
import { OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import { AnnotationInputSchema, WritingCriteriaSchema } from "@/lib/schemas";
import { computeWritingTaskBand } from "@/lib/ielts/band-conversion";

const GradeSubmissionSchema = z.object({
  action: z.enum(["DRAFT_SAVED", "PUBLISHED", "REVISION_REQUESTED"]),
  overallFeedback: z.string().max(6000).optional().default(""),
  overallScore: z.number().min(0).max(10000).nullable().optional(),
  maxScore: z.number().positive().max(10000).nullable().optional(),
  rubricScores: WritingCriteriaSchema.nullable().optional(),
  correctedFileId: z.string().nullable().optional(),
  note: z.string().max(1000).optional(),
  overrides: z
    .array(
      z.object({
        questionId: z.string(),
        overrideScore: z.number().min(0).max(10000),
        overrideNote: z.string().max(500).optional(),
      }),
    )
    .optional()
    .default([]),
  annotations: z.array(AnnotationInputSchema).optional().default([]),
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
      include: {
        assignment: {
          include: {
            classroom: { select: { teacherId: true, title: true } },
            exercise: {
              include: { groups: { include: { questions: { select: { id: true, type: true } } } } },
            },
          },
        },
        answers: true,
      },
    });
    if (!submission) throw new AuthError(404, "Submission not found");
    const ownerTeacherId = getAssignmentOwnerId(submission.assignment);
    if (user.role !== "ADMIN" && ownerTeacherId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }

    const body = await request.json();
    const parsed = GradeSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid grading payload" },
        { status: 400 },
      );
    }

    const d = parsed.data;

    // Verify any referenced correctedFileId or annotation replyAudioFileId belongs to grader/admin or this submission
    const candidateFileIds = [
      ...new Set(
        [
          d.correctedFileId,
          ...d.annotations.map((a) => a.replyAudioFileId),
        ].filter((id): id is string => Boolean(id)),
      ),
    ];
    if (candidateFileIds.length > 0 && user.role !== "ADMIN") {
      const existingAnns = await prisma.annotation.findMany({
        where: { submissionId, replyAudioFileId: { not: null } },
        select: { replyAudioFileId: true },
      });
      const alreadyLinked = new Set<string>([
        ...(submission.correctedFileId ? [submission.correctedFileId] : []),
        ...existingAnns.map((a) => a.replyAudioFileId!).filter(Boolean),
      ]);
      const toVerify = candidateFileIds.filter((id) => !alreadyLinked.has(id));
      if (toVerify.length > 0) {
        const ownedCount = await prisma.fileAsset.count({
          where: { id: { in: toVerify }, uploaderId: user.id },
        });
        if (ownedCount !== toVerify.length) {
          throw new AuthError(403, "Forbidden: invalid or unauthorized file attachment");
        }
      }
    }

    const validQuestionIds = new Set(
      submission.assignment.exercise.groups.flatMap((g) => g.questions.map((q) => q.id)),
    );
    const validOverrides = d.overrides.filter((o) => validQuestionIds.has(o.questionId));
    const ovMap = new Map(validOverrides.map((o) => [o.questionId, o.overrideScore]));
    const ansMap = new Map(submission.answers.map((a) => [a.questionId, a]));

    // Recompute objective score across all objective questions (including overridden unanswered items)
    let nextObjectiveScore = submission.objectiveScore;
    if (validOverrides.length > 0) {
      let sum = 0;
      let hasObj = false;
      for (const grp of submission.assignment.exercise.groups) {
        for (const q of grp.questions) {
          const ans = ansMap.get(q.id);
          const ovScore = ovMap.get(q.id);
          const isObj = OBJECTIVE_QUESTION_TYPES.has(q.type) || ans?.autoIsCorrect != null || ovScore != null;
          if (!isObj) continue;
          const val = ovScore ?? ans?.overrideScore ?? ans?.autoScore;
          if (val != null) {
            hasObj = true;
            sum += val;
          }
        }
      }
      if (hasObj) nextObjectiveScore = sum;
    }

    const rubricBand = d.rubricScores ? computeWritingTaskBand(d.rubricScores) : null;
    const computedOverall =
      d.overallScore !== undefined && d.overallScore !== null
        ? d.overallScore
        : rubricBand ??
          (validOverrides.length > 0 && submission.manualScore == null
            ? nextObjectiveScore
            : submission.overallScore);
    const computedMax =
      d.maxScore !== undefined && d.maxScore !== null
        ? d.maxScore
        : d.rubricScores
          ? 9
          : submission.maxScore ?? submission.objectiveMax ?? 9;

    const isRegrade = submission.status === "GRADED" && d.action === "PUBLISHED";
    const revisionAction = isRegrade ? "REGRADED" : d.action;
    const nextStatus =
      d.action === "PUBLISHED"
        ? "GRADED"
        : d.action === "REVISION_REQUESTED"
          ? "REVISION_REQUESTED"
          : "IN_REVIEW";

    const updated = await prisma.$transaction(async (tx) => {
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

      const sub = await tx.exerciseSubmission.update({
        where: { id: submissionId },
        data: {
          status: nextStatus,
          gradedById: user.id,
          ...(d.action === "PUBLISHED" ? { gradedAt: new Date() } : {}),
          objectiveScore: nextObjectiveScore,
          overallScore: computedOverall,
          maxScore: computedMax,
          manualScore: rubricBand ?? d.overallScore ?? submission.manualScore,
          manualMax: computedMax,
          ...(d.rubricScores !== undefined
            ? { rubricScoresJson: d.rubricScores ? JSON.stringify(d.rubricScores) : null }
            : {}),
          overallFeedback: d.overallFeedback,
          ...(d.correctedFileId !== undefined ? { correctedFileId: d.correctedFileId } : {}),
        },
      });

      const snapshotStr = JSON.stringify({
        status: nextStatus,
        overallScore: computedOverall,
        maxScore: computedMax,
        rubric: d.rubricScores,
        overallFeedback: d.overallFeedback,
        overrides: d.overrides,
        annotationCount: d.annotations.length,
      });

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
                ? `Score: ${computedOverall ?? "—"}/${computedMax} · ${d.annotations.length} annotations`
                : d.note ?? "Your teacher requested a revised draft.",
            href: `/submissions/${submissionId}`,
          },
        });
      }

      return sub;
    });

    return NextResponse.json({ submission: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
