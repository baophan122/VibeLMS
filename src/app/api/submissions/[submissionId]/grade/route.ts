import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { AnnotationInputSchema, WritingCriteriaSchema } from "@/lib/schemas";
import { computeWritingTaskBand } from "@/lib/ielts/band-conversion";

const GradeSubmissionSchema = z.object({
  action: z.enum(["DRAFT_SAVED", "PUBLISHED", "REVISION_REQUESTED"]),
  overallFeedback: z.string().max(6000).optional().default(""),
  overallScore: z.number().min(0).max(100).nullable().optional(),
  maxScore: z.number().positive().max(100).nullable().optional(),
  rubricScores: WritingCriteriaSchema.nullable().optional(),
  correctedFileId: z.string().nullable().optional(),
  note: z.string().max(1000).optional(),
  overrides: z
    .array(
      z.object({
        questionId: z.string(),
        overrideScore: z.number().min(0).max(100),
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
          include: { classroom: { select: { teacherId: true, title: true } } },
        },
        answers: true,
      },
    });
    if (!submission) throw new AuthError(404, "Submission not found");
    if (user.role !== "ADMIN" && submission.assignment.classroom.teacherId !== user.id) {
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
    const rubricBand = d.rubricScores ? computeWritingTaskBand(d.rubricScores) : null;
    const computedOverall = rubricBand ?? d.overallScore ?? submission.overallScore;
    const computedMax = d.rubricScores ? 9 : d.maxScore ?? submission.maxScore ?? submission.objectiveMax ?? 9;

    const isRegrade = submission.status === "GRADED" && d.action === "PUBLISHED";
    const revisionAction = isRegrade ? "REGRADED" : d.action;
    const nextStatus =
      d.action === "PUBLISHED"
        ? "GRADED"
        : d.action === "REVISION_REQUESTED"
          ? "REVISION_REQUESTED"
          : "IN_REVIEW";

    const updated = await prisma.$transaction(async (tx) => {
      for (const ov of d.overrides) {
        await tx.submissionAnswer.updateMany({
          where: { submissionId, questionId: ov.questionId },
          data: { overrideScore: ov.overrideScore, overrideNote: ov.overrideNote ?? null },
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
          overallScore: computedOverall,
          maxScore: computedMax,
          manualScore: rubricBand ?? d.overallScore ?? submission.manualScore,
          manualMax: computedMax,
          rubricScoresJson: d.rubricScores ? JSON.stringify(d.rubricScores) : null,
          overallFeedback: d.overallFeedback,
          ...(d.correctedFileId !== undefined ? { correctedFileId: d.correctedFileId } : {}),
        },
      });

      await tx.gradeRevision.create({
        data: {
          submissionId,
          graderId: user.id,
          action: revisionAction,
          note: d.note ?? null,
          snapshotJson: JSON.stringify({
            status: nextStatus,
            overallScore: computedOverall,
            maxScore: computedMax,
            rubric: d.rubricScores,
            overallFeedback: d.overallFeedback,
            overrides: d.overrides,
            annotationCount: d.annotations.length,
          }),
        },
      });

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
