import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

const ScoreSchema = z.object({
  mode: z.enum(["MATCH", "DICTATION"]),
  bestMs: z.number().int().positive().max(600_000).optional(),
  bestAccuracy: z.number().min(0).max(100).optional(),
});

const globalForVocabScore = globalThis as typeof globalThis & {
  vocabScoreLocks?: Map<string, Promise<unknown>>;
};
const vocabScoreLocks =
  globalForVocabScore.vocabScoreLocks ?? new Map<string, Promise<unknown>>();
globalForVocabScore.vocabScoreLocks = vocabScoreLocks;

async function withScoreLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = vocabScoreLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => gate);
  vocabScoreLocks.set(key, chained);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (vocabScoreLocks.get(key) === chained) {
      vocabScoreLocks.delete(key);
    }
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;
    const body = await request.json();
    const parsed = ScoreSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid score payload" }, { status: 400 });
    }

    const deck = await prisma.vocabDeck.findUnique({
      where: { id: deckId },
      select: { authorId: true, visibility: true, classroomId: true, targetStudentId: true },
    });
    if (!deck) throw new AuthError(404, "Vocabulary deck not found");
    if (!(await userCanViewVocabDeck(user, deck))) {
      throw new AuthError(403, "Forbidden");
    }

    const runScoreTxn = () =>
      prisma.$transaction(async (tx) => {
        const existing = await tx.vocabBestScore.findUnique({
          where: { userId_deckId_mode: { userId: user.id, deckId, mode: parsed.data.mode } },
        });

        const nextBestMs =
          parsed.data.bestMs != null
            ? existing?.bestMs != null
              ? Math.min(existing.bestMs, parsed.data.bestMs)
              : parsed.data.bestMs
            : existing?.bestMs ?? null;

        const nextBestAcc =
          parsed.data.bestAccuracy != null
            ? existing?.bestAccuracy != null
              ? Math.max(existing.bestAccuracy, parsed.data.bestAccuracy)
              : parsed.data.bestAccuracy
            : existing?.bestAccuracy ?? null;

        return tx.vocabBestScore.upsert({
          where: { userId_deckId_mode: { userId: user.id, deckId, mode: parsed.data.mode } },
          update: { bestMs: nextBestMs, bestAccuracy: nextBestAcc },
          create: {
            userId: user.id,
            deckId,
            mode: parsed.data.mode,
            bestMs: nextBestMs,
            bestAccuracy: nextBestAcc,
          },
        });
      });

    const lockKey = `${user.id}:${deckId}:${parsed.data.mode}`;
    const saved = await withScoreLock(lockKey, async () => {
      try {
        return await runScoreTxn();
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: string }).code === "P2002"
        ) {
          return await runScoreTxn();
        }
        throw err;
      }
    });
    return NextResponse.json({ bestScore: saved });
  } catch (error) {
    return handleApiError(error);
  }
}
