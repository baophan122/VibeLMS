import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";
import { createKeyedAsyncLock } from "@/lib/server/async-lock";

const ScoreSchema = z.object({
  mode: z.enum(["MATCH", "DICTATION"]),
  bestMs: z.number().int().positive().max(600_000).optional(),
  bestAccuracy: z.number().min(0).max(100).optional(),
});

const withScoreLock = createKeyedAsyncLock("vocab-score");

export async function POST(
  request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;
    const body = await readJsonBody(request);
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
