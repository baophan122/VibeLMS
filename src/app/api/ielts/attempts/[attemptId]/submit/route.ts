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
      include: {
        test: {
          include: {
            sections: {
              include: { groups: { include: { questions: true } } },
            },
          },
        },
        assignment: { include: { classroom: { select: { teacherId: true } } } },
        responses: true,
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

    const respMap = new Map(attempt.responses.map((r) => [r.questionId, r]));
    let listeningRaw = 0;
    let listeningMax = 0;
    let readingRaw = 0;
    let readingMax = 0;
    let hasWritingOrSpeaking = false;

    const gradedEntries: Array<{
      questionId: string;
      skill: string;
      isCorrect: boolean;
      score: number;
    }> = [];

    for (const sec of attempt.test.sections) {
      if (sec.skill === "WRITING" || sec.skill === "SPEAKING") {
        hasWritingOrSpeaking = true;
      }
      for (const grp of sec.groups) {
        for (const q of grp.questions) {
          if (!OBJECTIVE_QUESTION_TYPES.has(q.type)) continue;
          const r = respMap.get(q.id);
          const graded = gradeQuestionAnswer(
            {
              type: q.type,
              points: q.points,
              maxWords: q.maxWords,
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
    const nextStatus = hasWritingOrSpeaking ? "SUBMITTED" : "GRADED";
    const notifyTeacherId =
      attempt.assignment?.classroom.teacherId ?? attempt.test.authorId;

    const wasRevision = attempt.status === "REVISION_REQUESTED";
    const txResult = await prisma.$transaction(async (tx) => {
      const claim = await tx.ieltsAttempt.updateMany({
        where: { id: attemptId, status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] } },
        data: {
          status: nextStatus,
          submittedAt: new Date(),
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
                gradedAt: nextStatus === "GRADED" ? new Date() : null,
              }
            : {
                ...(nextStatus === "GRADED" ? { gradedAt: new Date() } : {}),
                overallBand: hasWritingOrSpeaking ? null : overallCalc.overall,
              }),
          listeningRaw: listeningMax > 0 ? Math.round(listeningRaw) : null,
          listeningBand,
          readingRaw: readingMax > 0 ? Math.round(readingRaw) : null,
          readingBand,
        },
      });
      if (claim.count === 0) {
        return { alreadySubmitted: true };
      }

      const orphanCandidates: string[] = [];
      if (wasRevision) {
        if (attempt.correctedFileId) orphanCandidates.push(attempt.correctedFileId);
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

      if (hasWritingOrSpeaking && notifyTeacherId) {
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

      return { alreadySubmitted: false, orphanCandidates };
    });

    if (txResult.alreadySubmitted) {
      const latest = await prisma.ieltsAttempt.findUnique({ where: { id: attemptId }, select: { status: true } });
      return NextResponse.json({ attemptId, status: latest?.status ?? nextStatus, alreadySubmitted: true });
    }

    if (txResult.orphanCandidates && txResult.orphanCandidates.length > 0) {
      await cleanupOrphanedFileAssets(txResult.orphanCandidates);
    }

    return NextResponse.json({
      attemptId,
      status: nextStatus,
      listeningBand,
      readingBand,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
