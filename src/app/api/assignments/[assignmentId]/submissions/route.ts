import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import {
  canUserAccessAssignment,
  getAssignmentOwnerId,
  getStudentCategoryContext,
} from "@/lib/auth/student-category";
import { canStudentAccessExerciseByAudience } from "@/lib/auth/audience";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";
import { gradeQuestionAnswer, OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { normalizeLineEndings } from "@/lib/grading/annotations";
import { checkAssignmentSubmissionWindow } from "@/lib/exercises/submission-window";
import { redactExerciseSubmissionForViewer } from "@/lib/grading/submission-visibility";

const SubmitExerciseSchema = z.object({
  action: z.enum(["save", "submit"]).default("submit"),
  attachedFileId: z.string().max(128).nullable().optional(),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(128),
        responseText: z.string().max(30_000).nullable().optional(),
        selectedOptions: z.array(z.string().max(120)).max(30).nullable().optional(),
        fileAssetId: z.string().max(128).nullable().optional(),
      }),
    )
    .max(250),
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
      select: {
        id: true,
        title: true,
        classroomId: true,
        assignedById: true,
        targetScope: true,
        targetStudentId: true,
        openAt: true,
        dueAt: true,
        allowLate: true,
        maxAttempts: true,
        timeLimitMin: true,
        showAnswerKey: true,
        classroom: { select: { id: true, teacherId: true, title: true } },
        exercise: {
          select: {
            status: true,
            isGraded: true,
            authorId: true,
            audienceScope: true,
            audienceClassroomId: true,
            audienceStudentId: true,
            groups: {
              select: {
                questions: {
                  select: {
                    id: true,
                    type: true,
                    points: true,
                    maxWords: true,
                    optionsJson: true,
                    acceptedAnswersJson: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!assignment) throw new AuthError(404, "Assignment not found");
    const allowed = await canUserAccessAssignment(user, assignment);
    if (!allowed) throw new AuthError(403, "You do not have access to this assignment");
    if (user.role === "STUDENT") {
      if (assignment.exercise.status !== "PUBLISHED") {
        throw new AuthError(403, "This exercise is not published yet");
      }
      const studentCtx = await getStudentCategoryContext(user.id);
      if (!canStudentAccessExerciseByAudience(user, assignment.exercise, studentCtx)) {
        throw new AuthError(403, "You do not have access to this exercise");
      }
    }

    const body = await readJsonBody(request);
    const parsed = SubmitExerciseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid submission" }, { status: 400 });
    }

    const now = new Date();

    const findOrCreateSubmission = async () =>
      prisma.$transaction(async (tx) => {
        const existing = await tx.exerciseSubmission.findFirst({
          where: {
            assignmentId,
            studentId: user.id,
            status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] },
          },
          orderBy: { attemptNumber: "desc" },
        });
        const windowCheck = checkAssignmentSubmissionWindow({
          now,
          role: user.role,
          openAt: assignment.openAt,
          dueAt: assignment.dueAt,
          allowLate: assignment.allowLate,
          existingStatus: existing?.status ?? null,
          existingExpiresAt: existing?.expiresAt ?? null,
          action: parsed.data.action,
          graceMs: parsed.data.action === "submit" ? 15_000 : 0,
        });
        if (!windowCheck.ok) {
          throw new AuthError(
            windowCheck.status ?? 403,
            windowCheck.error ?? "Submission is not allowed right now",
          );
        }
        if (existing) {
          return { submission: existing, expiredFreeze: Boolean(windowCheck.expiredFreeze) };
        }

        const [priorCount, maxAgg] = await Promise.all([
          tx.exerciseSubmission.count({
            where: { assignmentId, studentId: user.id },
          }),
          tx.exerciseSubmission.aggregate({
            where: { assignmentId, studentId: user.id },
            _max: { attemptNumber: true },
          }),
        ]);
        if (priorCount >= assignment.maxAttempts) {
          throw new AuthError(409, `Maximum attempts (${assignment.maxAttempts}) reached`);
        }
        const created = await tx.exerciseSubmission.create({
          data: {
            assignmentId,
            studentId: user.id,
            attemptNumber: (maxAgg._max.attemptNumber ?? 0) + 1,
            status: "IN_PROGRESS",
            expiresAt: assignment.timeLimitMin
              ? new Date(now.getTime() + assignment.timeLimitMin * 60_000)
              : null,
          },
        });
        return { submission: created, expiredFreeze: false };
      });

    let submission;
    let expiredFreeze = false;
    try {
      const found = await findOrCreateSubmission();
      submission = found.submission;
      expiredFreeze = found.expiredFreeze;
    } catch (err) {
      // Handle concurrent first-submit unique constraint race cleanly by reloading active attempt
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: string }).code === "P2002"
      ) {
        submission = await prisma.exerciseSubmission.findFirst({
          where: {
            assignmentId,
            studentId: user.id,
            status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] },
          },
          orderBy: { attemptNumber: "desc" },
        });
        if (!submission) {
          throw new AuthError(409, "Submission was already created concurrently. Please retry.");
        }
        const retryCheck = checkAssignmentSubmissionWindow({
          now,
          role: user.role,
          openAt: assignment.openAt,
          dueAt: assignment.dueAt,
          allowLate: assignment.allowLate,
          existingStatus: submission.status,
          existingExpiresAt: submission.expiresAt,
          action: parsed.data.action,
          graceMs: parsed.data.action === "submit" ? 15_000 : 0,
        });
        if (!retryCheck.ok) {
          throw new AuthError(
            retryCheck.status ?? 403,
            retryCheck.error ?? "Submission is not allowed right now",
          );
        }
        expiredFreeze = Boolean(retryCheck.expiredFreeze);
      } else {
        throw err;
      }
    }

    const allQuestions = assignment.exercise.groups.flatMap((g) => g.questions);
    const questionMap = new Map(allQuestions.map((q) => [q.id, q]));

    // Verify any referenced fileAssetIds belong to this user (or are already linked to this submission).
    // When expiredFreeze is active, incoming answers & attachedFileId are ignored completely.
    const candidateFileIds = new Set<string>();
    if (!expiredFreeze) {
      if (parsed.data.attachedFileId) candidateFileIds.add(parsed.data.attachedFileId);
      for (const ans of parsed.data.answers) {
        if (ans.fileAssetId) candidateFileIds.add(ans.fileAssetId);
      }
    }
    if (candidateFileIds.size > 0 && user.role !== "ADMIN") {
      const existingAnswerFiles = await prisma.submissionAnswer.findMany({
        where: { submissionId: submission.id, fileAssetId: { not: null } },
        select: { fileAssetId: true },
      });
      const alreadyLinked: string[] = [
        ...(submission.attachedFileId ? [submission.attachedFileId] : []),
        ...existingAnswerFiles
          .map((a) => a.fileAssetId)
          .filter((id): id is string => Boolean(id)),
      ];
      await assertOwnedFileAttachments(user, [...candidateFileIds], alreadyLinked);
    }

    const isGradedExercise = assignment.exercise.isGraded;
    let objectiveScore = 0;
    let objectiveMax = 0;
    let hasManualItems = false;

    if (isGradedExercise) {
      for (const q of allQuestions) {
        if (OBJECTIVE_QUESTION_TYPES.has(q.type)) {
          objectiveMax += q.points;
        } else {
          hasManualItems = true;
        }
      }
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const current = await tx.exerciseSubmission.findUnique({
        where: { id: submission!.id },
        select: { id: true, status: true, attachedFileId: true, correctedFileId: true },
      });
      if (!current || !["IN_PROGRESS", "REVISION_REQUESTED"].includes(current.status)) {
        const latest = await tx.exerciseSubmission.findUnique({ where: { id: submission!.id } });
        return { submission: latest ?? submission!, alreadySubmitted: true };
      }

      const preMutationFileIds: Array<string | null | undefined> = [
        current.attachedFileId,
        current.correctedFileId,
      ];
      const existingAnsFiles = await tx.submissionAnswer.findMany({
        where: { submissionId: submission!.id, fileAssetId: { not: null } },
        select: { fileAssetId: true },
      });
      for (const af of existingAnsFiles) preMutationFileIds.push(af.fileAssetId);

      if (!expiredFreeze) {
        for (const ans of parsed.data.answers) {
          const q = questionMap.get(ans.questionId);
          if (!q) continue;
          const normalizedText = ans.responseText != null ? normalizeLineEndings(ans.responseText) : null;
          const acceptedList = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
          const shouldAutoGrade =
            parsed.data.action === "submit" &&
            (isGradedExercise || acceptedList.length > 0);
          const auto = shouldAutoGrade
            ? gradeQuestionAnswer(
                {
                  type: q.type,
                  points: isGradedExercise ? q.points : 0,
                  maxWords: q.maxWords,
                  options: safeJsonParse<Array<{ key: string; label: string }>>(q.optionsJson, []),
                  acceptedAnswers: acceptedList,
                },
                {
                  responseText: normalizedText,
                  selectedOptions: ans.selectedOptions,
                },
              )
            : null;

          const selectedJson =
            ans.selectedOptions && ans.selectedOptions.length > 0
              ? JSON.stringify(ans.selectedOptions)
              : null;
          await tx.submissionAnswer.upsert({
            where: { submissionId_questionId: { submissionId: submission!.id, questionId: q.id } },
            update: {
              responseText: normalizedText,
              selectedOptionsJson: selectedJson,
              fileAssetId: ans.fileAssetId ?? null,
              ...(auto && auto.isObjective
                ? { autoIsCorrect: auto.isCorrect, autoScore: isGradedExercise ? auto.score : null }
                : {}),
            },
            create: {
              submissionId: submission!.id,
              questionId: q.id,
              responseText: normalizedText,
              selectedOptionsJson: selectedJson,
              fileAssetId: ans.fileAssetId ?? null,
              autoIsCorrect: auto?.isObjective ? auto.isCorrect : null,
              autoScore: auto?.isObjective && isGradedExercise ? auto.score : null,
            },
          });
        }
      }

      if (parsed.data.action === "submit") {
        const savedAnswers = await tx.submissionAnswer.findMany({
          where: { submissionId: submission!.id },
        });
        const ansMap = new Map(savedAnswers.map((a) => [a.questionId, a]));
        const missingObjectiveRows: Array<{
          submissionId: string;
          questionId: string;
          autoIsCorrect: boolean;
          autoScore: number | null;
        }> = [];
        for (const q of allQuestions) {
          if (!OBJECTIVE_QUESTION_TYPES.has(q.type)) continue;
          const acceptedList = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
          if (!isGradedExercise && acceptedList.length === 0) continue;
          const sa = ansMap.get(q.id);
          const res = gradeQuestionAnswer(
            {
              type: q.type,
              points: isGradedExercise ? q.points : 0,
              maxWords: q.maxWords,
              options: safeJsonParse<Array<{ key: string; label: string }>>(q.optionsJson, []),
              acceptedAnswers: acceptedList,
            },
            {
              responseText: sa?.responseText,
              selectedOptions: safeJsonParse<string[]>(sa?.selectedOptionsJson, []),
            },
          );
          if (isGradedExercise) {
            objectiveScore += res.score ?? 0;
          }
          const nextAutoScore = isGradedExercise ? (res.score ?? 0) : null;
          if (!sa) {
            missingObjectiveRows.push({
              submissionId: submission!.id,
              questionId: q.id,
              autoIsCorrect: false,
              autoScore: nextAutoScore,
            });
          } else if (
            sa.autoIsCorrect !== res.isCorrect ||
            sa.autoScore !== nextAutoScore
          ) {
            await tx.submissionAnswer.update({
              where: { id: sa.id },
              data: {
                autoIsCorrect: res.isCorrect,
                autoScore: nextAutoScore,
              },
            });
          }
        }
        if (missingObjectiveRows.length > 0) {
          await tx.submissionAnswer.createMany({ data: missingObjectiveRows });
        }

        // If this is a resubmission after REVISION_REQUESTED, clear stale manual scores,
        // teacher overrides, rubrics, feedback, corrected file, and misaligned annotations
        // (full prior grading history remains preserved in GradeRevision).
        const wasRevision = current.status === "REVISION_REQUESTED";
        if (wasRevision) {
          const oldAnns = await tx.annotation.findMany({
            where: { submissionId: submission!.id, replyAudioFileId: { not: null } },
            select: { replyAudioFileId: true },
          });
          for (const oa of oldAnns) preMutationFileIds.push(oa.replyAudioFileId);
          await tx.annotation.deleteMany({ where: { submissionId: submission!.id } });
          await tx.submissionAnswer.updateMany({
            where: { submissionId: submission!.id },
            data: { overrideScore: null, overrideNote: null },
          });
        }

        const nextStatus = !isGradedExercise ? "GRADED" : hasManualItems ? "SUBMITTED" : "GRADED";
        const claim = await tx.exerciseSubmission.updateMany({
          where: {
            id: submission!.id,
            status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] },
          },
          data: {
            status: nextStatus,
            submittedAt: now,
            attachedFileId:
              !expiredFreeze && parsed.data.attachedFileId !== undefined
                ? parsed.data.attachedFileId
                : current.attachedFileId,
            objectiveScore: isGradedExercise && objectiveMax > 0 ? objectiveScore : null,
            objectiveMax: isGradedExercise && objectiveMax > 0 ? objectiveMax : null,
            overallScore: !isGradedExercise || hasManualItems ? null : objectiveScore,
            maxScore: !isGradedExercise || hasManualItems ? null : objectiveMax,
            ...(wasRevision
              ? {
                  manualScore: null,
                  manualMax: null,
                  rubricScoresJson: null,
                  overallFeedback: null,
                  correctedFileId: null,
                  gradedById: null,
                  gradedAt: nextStatus === "GRADED" ? now : null,
                }
              : nextStatus === "GRADED"
                ? { gradedAt: now }
                : {}),
          },
        });
        if (claim.count === 0) {
          const latestSub = await tx.exerciseSubmission.findUnique({ where: { id: submission!.id } });
          return { submission: latestSub ?? submission!, alreadySubmitted: true };
        }

        const finalized = await tx.exerciseSubmission.findUniqueOrThrow({ where: { id: submission!.id } });

        const ownerTeacherId = getAssignmentOwnerId(assignment);
        if (isGradedExercise && hasManualItems && ownerTeacherId) {
          await tx.notification.create({
            data: {
              userId: ownerTeacherId,
              type: "SUBMISSION_RECEIVED",
              title: `${user.name} submitted ${assignment.title}`,
              body: assignment.classroom?.title
                ? `Ready for detailed annotation and grading in ${assignment.classroom.title}.`
                : "Ready for detailed annotation and grading (1-on-1).",
              href: `/grading/exercise/${finalized.id}`,
            },
          });
        }
        return { submission: finalized, alreadySubmitted: false, orphanCandidates: preMutationFileIds };
      }

      if (parsed.data.attachedFileId !== undefined) {
        const updatedSub = await tx.exerciseSubmission.update({
          where: { id: submission!.id },
          data: { attachedFileId: parsed.data.attachedFileId },
        });
        return { submission: updatedSub, alreadySubmitted: false, orphanCandidates: preMutationFileIds };
      }

      return { submission: submission!, alreadySubmitted: false, orphanCandidates: preMutationFileIds };
    });

    if ("orphanCandidates" in txResult && txResult.orphanCandidates && txResult.orphanCandidates.length > 0) {
      await cleanupOrphanedFileAssets(txResult.orphanCandidates);
    }

    const isTeacherViewer =
      user.role === "ADMIN" || getAssignmentOwnerId(assignment) === user.id;
    const redactedSub = redactExerciseSubmissionForViewer(
      {
        ...txResult.submission,
        assignment: { showAnswerKey: assignment.showAnswerKey },
        answers: [],
        annotations: [],
        revisions: [],
      },
      isTeacherViewer,
    );
    const safeSubmission: Record<string, unknown> = { ...redactedSub };
    delete safeSubmission.answers;
    delete safeSubmission.annotations;
    delete safeSubmission.revisions;
    delete safeSubmission.assignment;
    delete safeSubmission.visibility;

    if (txResult.alreadySubmitted) {
      return NextResponse.json({ submission: safeSubmission, alreadySubmitted: true });
    }
    return NextResponse.json({
      submission: safeSubmission,
      ...(expiredFreeze ? { expiredFreeze: true } : {}),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
