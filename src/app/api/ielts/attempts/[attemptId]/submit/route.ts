import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { gradeQuestionAnswer, OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import {
  rawToListeningBand,
  rawToReadingBand,
  computeOverallIeltsBand,
  type IeltsModule,
} from "@/lib/ielts/band-conversion";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { filterSectionsForAttempt } from "@/lib/ielts/attempt-scope";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";

export async function POST(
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
        ownerTeacherId: true,
        status: true,
        selectedGroupIdsJson: true,
        student: {
          select: {
            role: true,
            assignedTeacherId: true,
            memberships: {
              where: { classroom: { isArchived: false } },
              orderBy: { joinedAt: "desc" },
              take: 1,
              select: { classroom: { select: { teacherId: true } } },
            },
          },
        },
        test: {
          select: {
            id: true,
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
        },
        assignment: { select: { classroom: { select: { teacherId: true } } } },
      },
    });
    if (!attempt) throw new AuthError(404, "Attempt not found");
    if (attempt.studentId !== user.id && user.role !== "ADMIN") {
      throw new AuthError(403, "Forbidden");
    }
    if (user.role === "STUDENT" && !(await userHasIeltsAccess(user))) {
      throw new AuthError(403, "IELTS Practice is available only for students enrolled in an IELTS class.");
    }
    if (attempt.status !== "IN_PROGRESS" && attempt.status !== "REVISION_REQUESTED") {
      // Idempotent submit return
      return NextResponse.json({ attemptId, status: attempt.status, alreadySubmitted: true });
    }

    const scopedSections = filterSectionsForAttempt(
      attempt.test.sections,
      attempt.selectedGroupIdsJson,
    ).sections;

    const hasWritingOrSpeaking = scopedSections.some(
      (sec) => sec.skill === "WRITING" || sec.skill === "SPEAKING",
    );
    const nextStatus = hasWritingOrSpeaking ? "SUBMITTED" : "GRADED";
    const activeClassroomTeacherId =
      attempt.student.memberships[0]?.classroom.teacherId ?? null;
    const notifyTeacherId =
      attempt.assignment?.classroom.teacherId ??
      attempt.ownerTeacherId ??
      attempt.student.assignedTeacherId ??
      activeClassroomTeacherId ??
      (attempt.student.role === "STUDENT" ? attempt.test.authorId : null);

    const txResult = await prisma.$transaction(async (tx) => {
      const now = new Date();
      // Atomically claim editable status first so concurrent saves serialize and cannot overwrite post-submit responses
      const claimRevision = await tx.ieltsAttempt.updateMany({
        where: { id: attemptId, status: "REVISION_REQUESTED" },
        data: { status: nextStatus, submittedAt: now },
      });
      let wasRevision = claimRevision.count > 0;
      if (!wasRevision) {
        const claimInProgress = await tx.ieltsAttempt.updateMany({
          where: { id: attemptId, status: "IN_PROGRESS" },
          data: { status: nextStatus, submittedAt: now },
        });
        if (claimInProgress.count === 0) {
          return { alreadySubmitted: true as const };
        }
        wasRevision = false;
      }

      const freshResponses = await tx.ieltsResponse.findMany({
        where: { attemptId },
        select: { questionId: true, responseText: true, selectedOptionsJson: true },
      });
      const respMap = new Map(freshResponses.map((r) => [r.questionId, r]));

      let listeningRaw = 0;
      let listeningMax = 0;
      let readingRaw = 0;
      let readingMax = 0;
      const gradedEntries: Array<{
        questionId: string;
        skill: string;
        isCorrect: boolean;
        score: number;
      }> = [];

      for (const sec of scopedSections) {
        for (const grp of sec.groups) {
          for (const q of grp.questions) {
            if (!OBJECTIVE_QUESTION_TYPES.has(q.type)) continue;
            const r = respMap.get(q.id);
            const graded = gradeQuestionAnswer(
              {
                type: q.type,
                points: q.points,
                maxWords: q.maxWords,
                options: safeJsonParse<Array<{ key: string; label: string }>>(q.optionsJson, []),
                acceptedAnswers: safeJsonParse<string[]>(q.acceptedAnswersJson, []),
              },
              {
                responseText: r?.responseText,
                selectedOptions: safeJsonParse<string[]>(r?.selectedOptionsJson, []),
              },
            );
            if (sec.skill === "LISTENING") {
              listeningMax += q.points;
              listeningRaw += graded.score ?? 0;
            } else if (sec.skill === "READING") {
              readingMax += q.points;
              readingRaw += graded.score ?? 0;
            }
            gradedEntries.push({
              questionId: q.id,
              skill: sec.skill,
              isCorrect: Boolean(graded.isCorrect),
              score: graded.score ?? 0,
            });
          }
        }
      }

      const listeningBand = listeningMax > 0 ? rawToListeningBand(listeningRaw, listeningMax) : null;
      const readingBand =
        readingMax > 0
          ? rawToReadingBand(readingRaw, attempt.test.module as IeltsModule, readingMax)
          : null;
      const overallCalc = computeOverallIeltsBand({
        listening: listeningBand,
        reading: readingBand,
      });

      const orphanCandidates: string[] = [];
      if (wasRevision) {
        const prevAttempt = await tx.ieltsAttempt.findUnique({
          where: { id: attemptId },
          select: { correctedFileId: true },
        });
        if (prevAttempt?.correctedFileId) {
          orphanCandidates.push(prevAttempt.correctedFileId);
        }
        const oldAnns = await tx.annotation.findMany({
          where: { ieltsAttemptId: attemptId, replyAudioFileId: { not: null } },
          select: { replyAudioFileId: true },
        });
        for (const oa of oldAnns) {
          if (oa.replyAudioFileId) orphanCandidates.push(oa.replyAudioFileId);
        }
        await tx.annotation.deleteMany({ where: { ieltsAttemptId: attemptId } });
        await tx.ieltsResponse.updateMany({
          where: { attemptId },
          data: { overrideScore: null, overrideNote: null },
        });
      }

      await tx.ieltsAttempt.update({
        where: { id: attemptId },
        data: {
          ...(wasRevision
            ? {
                writingT1Band: null,
                writingT2Band: null,
                writingBand: null,
                speakingBand: null,
                overallBand: hasWritingOrSpeaking ? null : overallCalc.overall,
                rubricScoresJson: null,
                overallFeedback: null,
                correctedFileId: null,
                gradedById: null,
                gradedAt: nextStatus === "GRADED" ? now : null,
              }
            : {
                ...(nextStatus === "GRADED" ? { gradedAt: now } : {}),
                overallBand: hasWritingOrSpeaking ? null : overallCalc.overall,
              }),
          listeningRaw: listeningMax > 0 ? Math.round(listeningRaw) : null,
          listeningBand,
          readingRaw: readingMax > 0 ? Math.round(readingRaw) : null,
          readingBand,
        },
      });

      for (const entry of gradedEntries) {
        await tx.ieltsResponse.upsert({
          where: { attemptId_questionId: { attemptId, questionId: entry.questionId } },
          update: { autoIsCorrect: entry.isCorrect, autoScore: entry.score },
          create: {
            attemptId,
            questionId: entry.questionId,
            skill: entry.skill,
            autoIsCorrect: entry.isCorrect,
            autoScore: entry.score,
          },
        });
      }

      if (hasWritingOrSpeaking && notifyTeacherId && notifyTeacherId !== attempt.studentId) {
        await tx.notification.create({
          data: {
            userId: notifyTeacherId,
            type: "SUBMISSION_RECEIVED",
            title: `${user.name} submitted ${attempt.test.title}`,
            body: `Objective bands scored (L: ${listeningBand?.toFixed(1) ?? "—"}, R: ${readingBand?.toFixed(1) ?? "—"}). Writing/Speaking awaiting grading.`,
            href: `/grading/ielts/${attemptId}`,
          },
        });
      }

      return {
        alreadySubmitted: false as const,
        orphanCandidates,
        listeningBand,
        readingBand,
      };
    });

    if (txResult.alreadySubmitted) {
      const latest = await prisma.ieltsAttempt.findUnique({ where: { id: attemptId }, select: { status: true } });
      return NextResponse.json({ attemptId, status: latest?.status ?? nextStatus, alreadySubmitted: true });
    }

    if (txResult.orphanCandidates.length > 0) {
      await cleanupOrphanedFileAssets(txResult.orphanCandidates);
    }

    return NextResponse.json({
      attemptId,
      status: nextStatus,
      listeningBand: txResult.listeningBand,
      readingBand: txResult.readingBand,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
