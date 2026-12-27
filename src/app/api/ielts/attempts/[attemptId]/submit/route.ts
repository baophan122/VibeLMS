import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { gradeQuestionAnswer, OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import {
  rawToListeningBand,
  rawToReadingBand,
  computeOverallIeltsBand,
  type IeltsModule,
} from "@/lib/ielts/band-conversion";
import { safeJsonParse } from "@/lib/ielts/sanitizer";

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
    if (attempt.status !== "IN_PROGRESS") {
      // Idempotent submit return
      return NextResponse.json({ attemptId, status: attempt.status, alreadySubmitted: true });
    }

    const respMap = new Map(attempt.responses.map((r) => [r.questionId, r]));
    let listeningRaw = 0;
    let listeningMax = 0;
    let readingRaw = 0;
    let readingMax = 0;
    let hasWritingOrSpeaking = false;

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
          if (r) {
            await prisma.ieltsResponse.update({
              where: { id: r.id },
              data: { autoIsCorrect: graded.isCorrect, autoScore: graded.score },
            });
          } else {
            await prisma.ieltsResponse.create({
              data: {
                attemptId,
                questionId: q.id,
                skill: sec.skill,
                autoIsCorrect: false,
                autoScore: 0,
              },
            });
          }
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
    const updated = await prisma.ieltsAttempt.update({
      where: { id: attemptId },
      data: {
        status: nextStatus,
        submittedAt: new Date(),
        ...(nextStatus === "GRADED" ? { gradedAt: new Date() } : {}),
        listeningRaw: listeningMax > 0 ? listeningRaw : null,
        listeningBand,
        readingRaw: readingMax > 0 ? readingRaw : null,
        readingBand,
        overallBand: hasWritingOrSpeaking ? null : overallCalc.overall,
      },
    });

    const notifyTeacherId =
      attempt.assignment?.classroom.teacherId ?? attempt.test.authorId;
    if (hasWritingOrSpeaking && notifyTeacherId) {
      await prisma.notification.create({
        data: {
          userId: notifyTeacherId,
          type: "SUBMISSION_RECEIVED",
          title: `${user.name} submitted ${attempt.test.title}`,
          body: `Objective bands scored (L: ${listeningBand?.toFixed(1) ?? "—"}, R: ${readingBand?.toFixed(1) ?? "—"}). Writing/Speaking awaiting grading.`,
          href: `/grading/ielts/${attemptId}`,
        },
      });
    }

    return NextResponse.json({
      attemptId: updated.id,
      status: updated.status,
      listeningBand,
      readingBand,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
