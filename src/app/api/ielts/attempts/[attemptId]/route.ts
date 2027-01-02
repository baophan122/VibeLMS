import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { canRevealIeltsAnswerKey } from "@/lib/ielts/exam-policy";
import { filterSectionsForAttempt, parseSelectedGroupIds } from "@/lib/ielts/attempt-scope";
import { redactIeltsAttemptForViewer, canTeacherAccessIeltsAttempt } from "@/lib/grading/submission-visibility";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { attemptId } = await context.params;

    const attempt = await prisma.ieltsAttempt.findUnique({
      where: { id: attemptId },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarColor: true,
            role: true,
            assignedTeacherId: true,
            memberships: {
              where: { classroom: { isArchived: false } },
              select: { classroom: { select: { teacherId: true, isArchived: true } } },
            },
          },
        },
        assignment: {
          select: {
            id: true,
            title: true,
            showAnswerKey: true,
            classroom: { select: { id: true, teacherId: true, title: true } },
          },
        },
        test: {
          include: {
            sections: {
              orderBy: { orderIndex: "asc" },
              include: {
                audioFile: { select: { id: true, originalName: true, mimeType: true, durationSec: true } },
                groups: {
                  orderBy: { orderIndex: "asc" },
                  include: {
                    mediaFile: { select: { id: true, originalName: true, mimeType: true } },
                    audioFile: {
                      select: { id: true, originalName: true, mimeType: true, durationSec: true },
                    },
                    questions: { orderBy: { orderIndex: "asc" } },
                  },
                },
              },
            },
          },
        },
        responses: {
          include: {
            fileAsset: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, durationSec: true } },
          },
        },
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
    if (!attempt) throw new AuthError(404, "Attempt not found");

    const isOwner = attempt.studentId === user.id;
    const isTeacher = canTeacherAccessIeltsAttempt(user, attempt);

    if (!isOwner && !isTeacher) throw new AuthError(403, "Forbidden");

    // NEVER leak answer keys while IN_PROGRESS or before release
    const revealAnswerKey = canRevealIeltsAnswerKey({
      isTeacher,
      status: attempt.status,
      mode: attempt.mode,
      showAnswerKey: attempt.assignment?.showAnswerKey ?? true,
    });
    const redacted = redactIeltsAttemptForViewer(attempt, isTeacher, revealAnswerKey);
    const safeAttempt = { ...redacted };
    delete (safeAttempt as { visibility?: unknown }).visibility;

    const scoped = filterSectionsForAttempt(
      safeAttempt.test.sections,
      safeAttempt.selectedGroupIdsJson,
      { mode: safeAttempt.mode === "EXAM" ? "EXAM" : "PRACTICE" },
    );

    return NextResponse.json({
      attempt: {
        ...safeAttempt,
        student: {
          id: safeAttempt.student.id,
          name: safeAttempt.student.name,
          email: safeAttempt.student.email,
          avatarColor: safeAttempt.student.avatarColor,
        },
        selectedGroupIds: parseSelectedGroupIds(safeAttempt.selectedGroupIdsJson),
        isPartialAttempt: scoped.isPartial,
        highlights: safeJsonParse(safeAttempt.highlightsJson, []),
        rubricScores: safeJsonParse(safeAttempt.rubricScoresJson, null),
        sectionDeadlines: safeJsonParse(safeAttempt.sectionDeadlinesJson, {}),
        responses: safeAttempt.responses.map((r) => ({
          ...r,
          selectedOptions: safeJsonParse<string[]>(r.selectedOptionsJson, []),
        })),
        annotations: safeAttempt.annotations.map((a) => ({
          ...a,
          authorName: a.author.name,
        })),
        test: {
          ...safeAttempt.test,
          sections: scoped.sections.map((s) => ({
            ...s,
            transcript:
              isTeacher || revealAnswerKey || (safeAttempt.mode === "PRACTICE" && s.skill === "LISTENING")
                ? s.transcript
                : null,
            groups: s.groups.map((g) => ({
              ...g,
              passageText: g.passageText,
              promptMeta: safeJsonParse(g.promptMetaJson, null),
              questions: g.questions.map((q) => sanitizeQuestionForStudent(q, revealAnswerKey)),
            })),
          })),
        },
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { attemptId } = await context.params;

    const attempt = await prisma.ieltsAttempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        studentId: true,
        assignmentId: true,
        ownerTeacherId: true,
        correctedFileId: true,
        responses: { select: { fileAssetId: true } },
        annotations: { select: { replyAudioFileId: true } },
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
        test: { select: { authorId: true } },
        assignment: { select: { classroom: { select: { teacherId: true } } } },
      },
    });
    if (!attempt) throw new AuthError(404, "Attempt not found");

    const canDelete = canTeacherAccessIeltsAttempt(user, attempt);
    if (!canDelete) {
      throw new AuthError(403, "Only the teacher or an administrator can reset this attempt");
    }

    const orphanCandidates = Array.from(
      new Set(
        [
          attempt.correctedFileId,
          ...attempt.responses.map((r) => r.fileAssetId),
          ...attempt.annotations.map((ann) => ann.replyAudioFileId),
        ].filter((id): id is string => Boolean(id)),
      ),
    );

    await prisma.ieltsAttempt.delete({ where: { id: attemptId } });
    invalidateFileReadGrantCache();
    if (orphanCandidates.length > 0) {
      await cleanupOrphanedFileAssets(orphanCandidates);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
