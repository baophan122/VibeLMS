import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";
import { gradeQuestionAnswer, OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { normalizeLineEndings } from "@/lib/grading/annotations";

const SubmitExerciseSchema = z.object({
  action: z.enum(["save", "submit"]).default("submit"),
  attachedFileId: z.string().nullable().optional(),
  answers: z.array(
    z.object({
      questionId: z.string(),
      responseText: z.string().nullable().optional(),
      selectedOptions: z.array(z.string()).nullable().optional(),
      fileAssetId: z.string().nullable().optional(),
    }),
  ),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ assignmentId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { assignmentId } = await context.params;

    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        classroom: { select: { id: true, teacherId: true, title: true } },
        exercise: {
          include: {
            groups: {
              include: { questions: true },
            },
          },
        },
      },
    });
    if (!assignment) throw new AuthError(404, "Assignment not found");
    await requireClassroomAccess(user, assignment.classroomId, "read");

    const body = await request.json();
    const parsed = SubmitExerciseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid submission" }, { status: 400 });
    }

    const existingInProgress = await prisma.exerciseSubmission.findFirst({
      where: {
        assignmentId,
        studentId: user.id,
        status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] },
      },
      orderBy: { attemptNumber: "desc" },
    });

    let submission = existingInProgress;
    if (!submission) {
      const priorCount = await prisma.exerciseSubmission.count({
        where: { assignmentId, studentId: user.id },
      });
      if (priorCount >= assignment.maxAttempts) {
        throw new AuthError(409, `Maximum attempts (${assignment.maxAttempts}) reached`);
      }
      submission = await prisma.exerciseSubmission.create({
        data: {
          assignmentId,
          studentId: user.id,
          attemptNumber: priorCount + 1,
          status: "IN_PROGRESS",
          expiresAt: assignment.timeLimitMin
            ? new Date(Date.now() + assignment.timeLimitMin * 60_000)
            : null,
        },
      });
    }

    const allQuestions = assignment.exercise.groups.flatMap((g) => g.questions);
    const questionMap = new Map(allQuestions.map((q) => [q.id, q]));

    let objectiveScore = 0;
    let objectiveMax = 0;
    let hasManualItems = false;

    for (const q of allQuestions) {
      if (OBJECTIVE_QUESTION_TYPES.has(q.type)) {
        objectiveMax += q.points;
      } else {
        hasManualItems = true;
      }
    }

    for (const ans of parsed.data.answers) {
      const q = questionMap.get(ans.questionId);
      if (!q) continue;
      const normalizedText = ans.responseText != null ? normalizeLineEndings(ans.responseText) : null;
      const auto =
        parsed.data.action === "submit"
          ? gradeQuestionAnswer(
              {
                type: q.type,
                points: q.points,
                maxWords: q.maxWords,
                acceptedAnswers: safeJsonParse<string[]>(q.acceptedAnswersJson, []),
              },
              {
                responseText: normalizedText,
                selectedOptions: ans.selectedOptions,
              },
            )
          : null;

      await prisma.submissionAnswer.upsert({
        where: { submissionId_questionId: { submissionId: submission.id, questionId: q.id } },
        update: {
          responseText: normalizedText,
          selectedOptionsJson: ans.selectedOptions ? JSON.stringify(ans.selectedOptions) : null,
          fileAssetId: ans.fileAssetId ?? null,
          ...(auto && auto.isObjective
            ? { autoIsCorrect: auto.isCorrect, autoScore: auto.score }
            : {}),
        },
        create: {
          submissionId: submission.id,
          questionId: q.id,
          responseText: normalizedText,
          selectedOptionsJson: ans.selectedOptions ? JSON.stringify(ans.selectedOptions) : null,
          fileAssetId: ans.fileAssetId ?? null,
          autoIsCorrect: auto?.isObjective ? auto.isCorrect : null,
          autoScore: auto?.isObjective ? auto.score : null,
        },
      });
    }

    if (parsed.data.action === "submit") {
      // Score every question (including unanswered objective items)
      const savedAnswers = await prisma.submissionAnswer.findMany({
        where: { submissionId: submission.id },
      });
      const ansMap = new Map(savedAnswers.map((a) => [a.questionId, a]));
      for (const q of allQuestions) {
        if (!OBJECTIVE_QUESTION_TYPES.has(q.type)) continue;
        const sa = ansMap.get(q.id);
        const res = gradeQuestionAnswer(
          {
            type: q.type,
            points: q.points,
            maxWords: q.maxWords,
            acceptedAnswers: safeJsonParse<string[]>(q.acceptedAnswersJson, []),
          },
          {
            responseText: sa?.responseText,
            selectedOptions: safeJsonParse<string[]>(sa?.selectedOptionsJson, []),
          },
        );
        objectiveScore += res.score ?? 0;
        if (!sa) {
          await prisma.submissionAnswer.create({
            data: {
              submissionId: submission.id,
              questionId: q.id,
              autoIsCorrect: false,
              autoScore: 0,
            },
          });
        }
      }

      const nextStatus = hasManualItems ? "SUBMITTED" : "GRADED";
      submission = await prisma.exerciseSubmission.update({
        where: { id: submission.id },
        data: {
          status: nextStatus,
          submittedAt: new Date(),
          attachedFileId: parsed.data.attachedFileId ?? submission.attachedFileId,
          objectiveScore: objectiveMax > 0 ? objectiveScore : null,
          objectiveMax: objectiveMax > 0 ? objectiveMax : null,
          overallScore: hasManualItems ? null : objectiveScore,
          maxScore: hasManualItems ? null : objectiveMax,
          ...(nextStatus === "GRADED" ? { gradedAt: new Date() } : {}),
        },
      });

      if (hasManualItems) {
        await prisma.notification.create({
          data: {
            userId: assignment.classroom.teacherId,
            type: "SUBMISSION_RECEIVED",
            title: `${user.name} submitted ${assignment.title}`,
            body: `Ready for detailed annotation and grading in ${assignment.classroom.title}.`,
            href: `/grading/exercise/${submission.id}`,
          },
        });
      }
    }

    return NextResponse.json({ submission });
  } catch (error) {
    return handleApiError(error);
  }
}
