import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { canViewVocabDeck } from "@/lib/vocab/deck-access";
import { parseUndoProgressSnapshot } from "@/lib/vocab/undo";

// Client-supplied progress snapshots are intentionally never trusted;
// state is restored exclusively from the server-stored VocabReviewLog snapshot.
const UndoSchema = z.object({
  cardId: z.string().min(1),
  logId: z.string().min(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { deckId } = await context.params;
    const body = await request.json();
    const parsed = UndoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid undo payload" }, { status: 400 });
    }

    const { cardId, logId } = parsed.data;
    const card = await prisma.vocabCard.findFirst({
      where: { id: cardId, deckId },
      select: {
        id: true,
        deck: { select: { authorId: true, visibility: true, classroomId: true } },
      },
    });
    if (!card) throw new AuthError(404, "Card not found in deck");
    const isClassroomMember =
      user.role !== "ADMIN" &&
      card.deck.authorId !== user.id &&
      card.deck.visibility === "CLASSROOM" &&
      card.deck.classroomId
        ? Boolean(
            await prisma.classroomMember.findUnique({
              where: {
                classroomId_studentId: { classroomId: card.deck.classroomId, studentId: user.id },
              },
              select: { id: true },
            }),
          )
        : false;
    if (
      !canViewVocabDeck({
        role: user.role,
        userId: user.id,
        deckAuthorId: card.deck.authorId,
        visibility: card.deck.visibility,
        isClassroomMember,
      })
    ) {
      throw new AuthError(403, "Forbidden");
    }

    await prisma.$transaction(async (tx) => {
      const log = await tx.vocabReviewLog.findFirst({
        where: { id: logId, userId: user.id, cardId, deckId },
        select: { id: true, reviewedAt: true, previousProgressJson: true },
      });
      if (!log) {
        throw new AuthError(404, "Review log not found");
      }

      const latest = await tx.vocabReviewLog.findFirst({
        where: { userId: user.id, cardId },
        orderBy: [{ reviewedAt: "desc" }, { id: "desc" }],
        select: { id: true, reviewedAt: true },
      });
      if (latest && latest.id !== log.id && latest.reviewedAt.getTime() >= log.reviewedAt.getTime()) {
        throw new AuthError(409, "Only the most recent review for this card can be undone");
      }

      const snapshot = parseUndoProgressSnapshot(log.previousProgressJson);
      if (snapshot.kind === "missing" || snapshot.kind === "invalid") {
        throw new AuthError(409, "No valid undo snapshot is available for this review");
      }

      // Claim the log atomically so concurrent undo requests cannot replay
      const deleted = await tx.vocabReviewLog.deleteMany({
        where: { id: log.id, userId: user.id, cardId, deckId },
      });
      if (deleted.count !== 1) {
        throw new AuthError(409, "Review has already been undone");
      }

      if (snapshot.kind === "none") {
        await tx.vocabProgress.deleteMany({
          where: { userId: user.id, cardId },
        });
      } else {
        const prev = snapshot.data;
        await tx.vocabProgress.upsert({
          where: { userId_cardId: { userId: user.id, cardId } },
          update: {
            stability: prev.stability,
            stabilityFast: prev.stabilityFast,
            difficulty: prev.difficulty,
            state: prev.state,
            scheduleStatus: prev.scheduleStatus,
            scheduledDays: prev.scheduledDays,
            learningStep: prev.learningStep,
            reps: prev.reps,
            lapses: prev.lapses,
            dueAt: new Date(prev.dueAt),
            lastReviewAt: prev.lastReviewAt ? new Date(prev.lastReviewAt) : null,
            isMastered: prev.isMastered,
          },
          create: {
            userId: user.id,
            cardId,
            stability: prev.stability,
            stabilityFast: prev.stabilityFast,
            difficulty: prev.difficulty,
            state: prev.state,
            scheduleStatus: prev.scheduleStatus,
            scheduledDays: prev.scheduledDays,
            learningStep: prev.learningStep,
            reps: prev.reps,
            lapses: prev.lapses,
            dueAt: new Date(prev.dueAt),
            lastReviewAt: prev.lastReviewAt ? new Date(prev.lastReviewAt) : null,
            isMastered: prev.isMastered,
          },
        });
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
