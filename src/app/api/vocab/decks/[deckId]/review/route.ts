import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import {
  previewFsrs7Intervals,
  reviewWithFsrs7,
  type RatingValue,
} from "@/lib/vocab/fsrs7";

const ReviewSchema = z.object({
  cardId: z.string().min(1),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  responseMs: z.number().int().min(0).max(600_000).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { deckId } = await context.params;
    const body = await request.json();
    const parsed = ReviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid review payload" }, { status: 400 });
    }

    const card = await prisma.vocabCard.findFirst({
      where: { id: parsed.data.cardId, deckId },
      select: { id: true },
    });
    if (!card) throw new AuthError(404, "Card not found in deck");

    const existing = await prisma.vocabProgress.findUnique({
      where: { userId_cardId: { userId: user.id, cardId: card.id } },
    });

    const now = new Date();
    const next = await reviewWithFsrs7(
      existing
        ? {
            cardId: existing.cardId,
            stability: existing.stability,
            stabilityFast: existing.stabilityFast,
            difficulty: existing.difficulty,
            state: existing.state,
            scheduleStatus: existing.scheduleStatus,
            scheduledDays: existing.scheduledDays,
            learningStep: existing.learningStep,
            reps: existing.reps,
            lapses: existing.lapses,
            dueAt: existing.dueAt,
            lastReviewAt: existing.lastReviewAt,
          }
        : null,
      card.id,
      parsed.data.rating as RatingValue,
      now,
    );

    const saved = await prisma.$transaction(async (tx) => {
      const progress = await tx.vocabProgress.upsert({
        where: { userId_cardId: { userId: user.id, cardId: card.id } },
        update: {
          stability: next.stability,
          stabilityFast: next.stabilityFast,
          difficulty: next.difficulty,
          state: next.state,
          scheduleStatus: next.scheduleStatus,
          scheduledDays: next.scheduledDays,
          learningStep: next.learningStep,
          reps: next.reps,
          lapses: next.lapses,
          dueAt: next.dueAt,
          lastReviewAt: next.lastReviewAt,
          isMastered: next.isMastered,
        },
        create: {
          userId: user.id,
          cardId: card.id,
          stability: next.stability,
          stabilityFast: next.stabilityFast,
          difficulty: next.difficulty,
          state: next.state,
          scheduleStatus: next.scheduleStatus,
          scheduledDays: next.scheduledDays,
          learningStep: next.learningStep,
          reps: next.reps,
          lapses: next.lapses,
          dueAt: next.dueAt,
          lastReviewAt: next.lastReviewAt,
          isMastered: next.isMastered,
        },
      });
      await tx.vocabReviewLog.create({
        data: {
          userId: user.id,
          cardId: card.id,
          deckId,
          rating: parsed.data.rating,
          responseMs: parsed.data.responseMs ?? null,
          scheduledDays: next.scheduledDays,
        },
      });
      return progress;
    });

    const previews = await previewFsrs7Intervals(
      {
        cardId: saved.cardId,
        stability: saved.stability,
        stabilityFast: saved.stabilityFast,
        difficulty: saved.difficulty,
        state: saved.state,
        scheduleStatus: saved.scheduleStatus,
        scheduledDays: saved.scheduledDays,
        learningStep: saved.learningStep,
        reps: saved.reps,
        lapses: saved.lapses,
        dueAt: saved.dueAt,
        lastReviewAt: saved.lastReviewAt,
      },
      saved.cardId,
      now,
    );

    return NextResponse.json({ progress: saved, previews });
  } catch (error) {
    return handleApiError(error);
  }
}
