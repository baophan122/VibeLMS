import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";
import {
  previewFsrs7Intervals,
  reviewWithFsrs7,
  warmFsrs7Scheduler,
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
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;
    const body = await readJsonBody(request);
    const parsed = ReviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid review payload" }, { status: 400 });
    }

    const card = await prisma.vocabCard.findFirst({
      where: { id: parsed.data.cardId, deckId },
      select: {
        id: true,
        deck: {
          select: {
            authorId: true,
            visibility: true,
            classroomId: true,
            targetStudentId: true,
            author: {
              select: {
                role: true,
                assignedTeacherId: true,
                memberships: {
                  where: { classroom: { isArchived: false } },
                  select: { classroom: { select: { teacherId: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!card) throw new AuthError(404, "Card not found in deck");
    if (!(await userCanViewVocabDeck(user, card.deck))) {
      throw new AuthError(403, "Forbidden");
    }

    // Warm the FSRS-7 scheduler before starting the SQLite transaction so we never yield mid-txn.
    await warmFsrs7Scheduler();

    const now = new Date();
    const saved = await prisma.$transaction(async (tx) => {
      const existing = await tx.vocabProgress.findUnique({
        where: { userId_cardId: { userId: user.id, cardId: card.id } },
      });
      const latestLog = await tx.vocabReviewLog.findFirst({
        where: { userId: user.id, cardId: card.id },
        orderBy: [{ reviewedAt: "desc" }, { id: "desc" }],
        select: { reviewedAt: true },
      });
      // Guarantee strictly monotonic reviewedAt per (userId, cardId) so same-ms undo never misorders
      const logReviewedAt =
        latestLog && latestLog.reviewedAt.getTime() >= now.getTime()
          ? new Date(latestLog.reviewedAt.getTime() + 1)
          : now;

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

      const previousProgress = existing
        ? {
            stability: existing.stability,
            stabilityFast: existing.stabilityFast,
            difficulty: existing.difficulty,
            state: existing.state,
            scheduleStatus: existing.scheduleStatus,
            scheduledDays: existing.scheduledDays,
            learningStep: existing.learningStep,
            reps: existing.reps,
            lapses: existing.lapses,
            dueAt: existing.dueAt.toISOString(),
            lastReviewAt: existing.lastReviewAt ? existing.lastReviewAt.toISOString() : null,
            isMastered: existing.isMastered,
          }
        : null;

      let progress;
      if (existing) {
        // Optimistic concurrency guard on reps so concurrent duplicate reviews cannot silently overwrite state.
        const updated = await tx.vocabProgress.updateMany({
          where: { userId: user.id, cardId: card.id, reps: existing.reps },
          data: {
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
        if (updated.count !== 1) {
          throw new AuthError(409, "Card was reviewed concurrently. Please try again.");
        }
        progress = await tx.vocabProgress.findUniqueOrThrow({
          where: { userId_cardId: { userId: user.id, cardId: card.id } },
        });
      } else {
        try {
          progress = await tx.vocabProgress.create({
            data: {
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
        } catch (err) {
          if (
            err &&
            typeof err === "object" &&
            "code" in err &&
            (err as { code?: string }).code === "P2002"
          ) {
            throw new AuthError(409, "Card was reviewed concurrently. Please try again.");
          }
          throw err;
        }
      }
      const log = await tx.vocabReviewLog.create({
        data: {
          userId: user.id,
          cardId: card.id,
          deckId,
          rating: parsed.data.rating,
          responseMs: parsed.data.responseMs ?? null,
          scheduledDays: next.scheduledDays,
          previousProgressJson: previousProgress ? JSON.stringify(previousProgress) : "null",
          reviewedAt: logReviewedAt,
        },
      });
      return { progress, logId: log.id, previousProgress };
    });

    const p = saved.progress;
    const previews = await previewFsrs7Intervals(
      {
        cardId: p.cardId,
        stability: p.stability,
        stabilityFast: p.stabilityFast,
        difficulty: p.difficulty,
        state: p.state,
        scheduleStatus: p.scheduleStatus,
        scheduledDays: p.scheduledDays,
        learningStep: p.learningStep,
        reps: p.reps,
        lapses: p.lapses,
        dueAt: p.dueAt,
        lastReviewAt: p.lastReviewAt,
      },
      p.cardId,
      now,
    );

    return NextResponse.json({
      progress: p,
      previews,
      logId: saved.logId,
      previousProgress: saved.previousProgress,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
