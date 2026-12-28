import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";

const ProgressSnapshotSchema = z.object({
  stability: z.number(),
  stabilityFast: z.number(),
  difficulty: z.number(),
  state: z.number().int(),
  scheduleStatus: z.string(),
  scheduledDays: z.number(),
  learningStep: z.number().int(),
  reps: z.number().int(),
  lapses: z.number().int(),
  dueAt: z.string(),
  lastReviewAt: z.string().nullable(),
  isMastered: z.boolean(),
});

const UndoSchema = z.object({
  cardId: z.string().min(1),
  logId: z.string().min(1).optional(),
  previousProgress: ProgressSnapshotSchema.nullable(),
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

    const { cardId, logId, previousProgress } = parsed.data;
    const card = await prisma.vocabCard.findFirst({
      where: { id: cardId, deckId },
      select: { id: true },
    });
    if (!card) throw new AuthError(404, "Card not found in deck");

    await prisma.$transaction(async (tx) => {
      if (logId) {
        await tx.vocabReviewLog.deleteMany({
          where: { id: logId, userId: user.id, cardId, deckId },
        });
      }
      if (!previousProgress) {
        await tx.vocabProgress.deleteMany({
          where: { userId: user.id, cardId },
        });
      } else {
        await tx.vocabProgress.upsert({
          where: { userId_cardId: { userId: user.id, cardId } },
          update: {
            stability: previousProgress.stability,
            stabilityFast: previousProgress.stabilityFast,
            difficulty: previousProgress.difficulty,
            state: previousProgress.state,
            scheduleStatus: previousProgress.scheduleStatus,
            scheduledDays: previousProgress.scheduledDays,
            learningStep: previousProgress.learningStep,
            reps: previousProgress.reps,
            lapses: previousProgress.lapses,
            dueAt: new Date(previousProgress.dueAt),
            lastReviewAt: previousProgress.lastReviewAt
              ? new Date(previousProgress.lastReviewAt)
              : null,
            isMastered: previousProgress.isMastered,
          },
          create: {
            userId: user.id,
            cardId,
            stability: previousProgress.stability,
            stabilityFast: previousProgress.stabilityFast,
            difficulty: previousProgress.difficulty,
            state: previousProgress.state,
            scheduleStatus: previousProgress.scheduleStatus,
            scheduledDays: previousProgress.scheduledDays,
            learningStep: previousProgress.learningStep,
            reps: previousProgress.reps,
            lapses: previousProgress.lapses,
            dueAt: new Date(previousProgress.dueAt),
            lastReviewAt: previousProgress.lastReviewAt
              ? new Date(previousProgress.lastReviewAt)
              : null,
            isMastered: previousProgress.isMastered,
          },
        });
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
