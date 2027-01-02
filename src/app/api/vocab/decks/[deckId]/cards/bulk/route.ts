import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { assertDeckWriteAccess } from "@/lib/vocab/access";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

const BulkCardActionSchema = z.object({
  action: z.enum(["delete", "copy", "move"]),
  cardIds: z.array(z.string().min(1)).min(1).max(200),
  targetDeckId: z.string().min(1).optional(),
});

async function requireDeckWriteWithCode(
  user: Parameters<typeof assertDeckWriteAccess>[0],
  deckId: string,
) {
  try {
    return await assertDeckWriteAccess(user, deckId);
  } catch (err) {
    if (err instanceof AuthError && err.status === 404) {
      throw new AuthError(404, err.message, "DECK_NOT_FOUND");
    }
    if (err instanceof AuthError && err.status === 403) {
      throw new AuthError(403, err.message, "FORBIDDEN");
    }
    throw err;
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
    const body = await readJsonBody(request);
    const parsed = BulkCardActionSchema.safeParse(body);
    if (!parsed.success) {
      const rawCardIds =
        body && typeof body === "object" ? (body as { cardIds?: unknown }).cardIds : undefined;
      const isEmptyCards =
        !Array.isArray(rawCardIds) ||
        rawCardIds.length === 0 ||
        parsed.error.issues.some((i) => i.path[0] === "cardIds" && i.code === "too_small");
      return NextResponse.json(
        {
          code: isEmptyCards ? "BULK_CARDS_EMPTY" : "INVALID_BULK_REQUEST",
          error: parsed.error.issues[0]?.message ?? "Invalid bulk card request",
        },
        { status: 400 },
      );
    }

    const { action, targetDeckId } = parsed.data;
    const uniqueCardIds = Array.from(new Set(parsed.data.cardIds));

    if (action === "delete" || action === "move") {
      await requireDeckWriteWithCode(user, deckId);
    } else {
      const sourceDeck = await prisma.vocabDeck.findUnique({
        where: { id: deckId },
        select: {
          id: true,
          authorId: true,
          visibility: true,
          classroomId: true,
          targetStudentId: true,
        },
      });
      if (!sourceDeck) throw new AuthError(404, "Deck not found", "DECK_NOT_FOUND");
      const canReadSource = await userCanViewVocabDeck(user, sourceDeck);
      if (!canReadSource) {
        throw new AuthError(403, "Forbidden", "FORBIDDEN");
      }
    }

    if (action === "delete") {
      const deleted = await prisma.vocabCard.deleteMany({
        where: { deckId, id: { in: uniqueCardIds } },
      });
      return NextResponse.json({ ok: true, count: deleted.count });
    }

    if (!targetDeckId || targetDeckId === deckId) {
      return NextResponse.json(
        { code: "INVALID_TARGET_DECK", error: "Select a different destination deck." },
        { status: 400 },
      );
    }

    const targetDeck = await requireDeckWriteWithCode(user, targetDeckId);

    const sourceCards = await prisma.vocabCard.findMany({
      where: { deckId, id: { in: uniqueCardIds } },
      orderBy: { orderIndex: "asc" },
    });
    if (sourceCards.length === 0) {
      return NextResponse.json(
        { code: "BULK_CARDS_EMPTY", error: "No matching cards found." },
        { status: 404 },
      );
    }

    if (action === "copy") {
      await prisma.$transaction(async (tx) => {
        const agg = await tx.vocabCard.aggregate({
          where: { deckId: targetDeckId },
          _max: { orderIndex: true },
        });
        const baseOrder = (agg._max.orderIndex ?? -1) + 1;
        await tx.vocabCard.createMany({
          data: sourceCards.map((c, idx) => ({
            deckId: targetDeckId,
            term: c.term,
            partOfSpeech: c.partOfSpeech,
            ipa: c.ipa,
            ipaUs: c.ipaUs,
            definition: c.definition,
            exampleSentence: c.exampleSentence,
            exampleTranslation: c.exampleTranslation,
            collocationsJson: c.collocationsJson,
            synonymsJson: c.synonymsJson,
            orderIndex: baseOrder + idx,
          })),
        });
      });
      return NextResponse.json({ ok: true, count: sourceCards.length, targetDeckId });
    }

    // action === "move": preserve card IDs & spaced-repetition progress while updating deckId.
    // Only reassign the acting user's review logs when moving into a PRIVATE deck so other learners'
    // review histories are never attached to an inaccessible private deck.
    await prisma.$transaction(async (tx) => {
      const agg = await tx.vocabCard.aggregate({
        where: { deckId: targetDeckId },
        _max: { orderIndex: true },
      });
      const baseOrder = (agg._max.orderIndex ?? -1) + 1;
      for (let idx = 0; idx < sourceCards.length; idx++) {
        await tx.vocabCard.update({
          where: { id: sourceCards[idx].id },
          data: { deckId: targetDeckId, orderIndex: baseOrder + idx },
        });
      }
      await tx.vocabReviewLog.updateMany({
        where: {
          deckId,
          cardId: { in: sourceCards.map((c) => c.id) },
          ...(targetDeck.visibility === "PRIVATE" ? { userId: user.id } : {}),
        },
        data: { deckId: targetDeckId },
      });
    });

    return NextResponse.json({ ok: true, count: sourceCards.length, targetDeckId });
  } catch (error) {
    return handleApiError(error);
  }
}
