import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { getAssignmentOwnerId } from "@/lib/auth/student-category";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { redactExerciseSubmissionForViewer } from "@/lib/grading/submission-visibility";

export async function GET(
  _request: Request,
  context: { params: Promise<{ submissionId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { submissionId } = await context.params;

    const submission = await prisma.exerciseSubmission.findUnique({
      where: { id: submissionId },
      include: {
        student: { select: { id: true, name: true, email: true, avatarColor: true } },
        correctedFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
        attachedFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
        assignment: {
          include: {
            classroom: { select: { id: true, title: true, teacherId: true } },
            exercise: {
              include: {
                groups: {
                  orderBy: { orderIndex: "asc" },
                  include: {
                    mediaFile: { select: { id: true, originalName: true, mimeType: true } },
                    questions: { orderBy: { orderIndex: "asc" } },
                  },
                },
              },
            },
          },
        },
        answers: true,
        annotations: {
          orderBy: { createdAt: "asc" },
          include: { author: { select: { name: true } } },
        },
        revisions: {
          orderBy: { createdAt: "desc" },
          include: { grader: { select: { name: true } } },
        },
      },
    });

    if (!submission) throw new AuthError(404, "Submission not found");
    const ownerTeacherId = getAssignmentOwnerId(submission.assignment);
    const isTeacher = user.role === "ADMIN" || ownerTeacherId === user.id;
    const isOwner = submission.studentId === user.id;
    if (!isTeacher && !isOwner) throw new AuthError(403, "Forbidden");

    const revealAnswerKey =
      isTeacher || (submission.status === "GRADED" && submission.assignment.showAnswerKey);
    const redacted = redactExerciseSubmissionForViewer(submission, isTeacher);
    const safeSubmission = { ...redacted };
    delete (safeSubmission as { visibility?: unknown }).visibility;

    return NextResponse.json({
      submission: {
        ...safeSubmission,
        rubricScores: safeJsonParse(safeSubmission.rubricScoresJson, null),
        answers: safeSubmission.answers.map((a) => ({
          ...a,
          selectedOptions: safeJsonParse<string[]>(a.selectedOptionsJson, []),
        })),
        annotations: safeSubmission.annotations.map((a) => ({
          ...a,
          authorName: a.author.name,
        })),
        assignment: {
          ...safeSubmission.assignment,
          exercise: {
            ...safeSubmission.assignment.exercise,
            groups: safeSubmission.assignment.exercise.groups.map((g) => ({
              ...g,
              questions: g.questions.map((q) => sanitizeQuestionForStudent(q, revealAnswerKey)),
            })),
          },
        },
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ submissionId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { submissionId } = await context.params;

    const submission = await prisma.exerciseSubmission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        attachedFileId: true,
        correctedFileId: true,
        answers: { select: { fileAssetId: true } },
        annotations: { select: { replyAudioFileId: true } },
        assignment: {
          select: {
            assignedById: true,
            classroom: { select: { teacherId: true } },
            exercise: { select: { authorId: true } },
          },
        },
      },
    });
    if (!submission) throw new AuthError(404, "Submission not found");

    const ownerTeacherId = getAssignmentOwnerId(submission.assignment);
    const canDelete =
      user.role === "ADMIN" ||
      ownerTeacherId === user.id ||
      (user.role === "TEACHER" && submission.assignment.exercise.authorId === user.id);
    if (!canDelete) {
      throw new AuthError(403, "Only the teacher or an administrator can reset this submission");
    }

    const orphanCandidates = [
      submission.attachedFileId,
      submission.correctedFileId,
      ...submission.answers.map((a) => a.fileAssetId),
      ...submission.annotations.map((a) => a.replyAudioFileId),
    ];

    await prisma.exerciseSubmission.delete({ where: { id: submissionId } });
    await cleanupOrphanedFileAssets(orphanCandidates);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
