import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { parseIpaInput } from "@/lib/vocab/ipa";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

const PatchCardSchema = z.object({
  term: z.string().trim().min(1).max(120).optional(),
  definition: z.string().trim().min(1).max(600).optional(),
  partOfSpeech: z.string().trim().max(32).nullable().optional(),
  ipa: z.string().trim().max(120).nullable().optional(),
  ipaUs: z.string().trim().max(80).nullable().optional(),
  exampleSentence: z.string().trim().max(500).nullable().optional(),
  exampleTranslation: z.string().trim().max(500).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ deckId: string; cardId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId, cardId } = await context.params;

    const deck = await prisma.vocabDeck.findUnique({
      where: { id: deckId },
      select: { id: true, authorId: true },
    });
    if (!deck) throw new AuthError(404, "Deck not found");
    if (user.role !== "ADMIN" && deck.authorId !== user.id) {
      throw new AuthError(403, "Only the deck owner can edit cards");
    }

    const existing = await prisma.vocabCard.findFirst({
      where: { id: cardId, deckId },
      select: { id: true, ipa: true, ipaUs: true },
    });
    if (!existing) throw new AuthError(404, "Card not found");

    const body = await request.json();
    const parsed = PatchCardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid card update" },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const updateData: Record<string, string | null> = {};
    if (d.term !== undefined) updateData.term = d.term;
    if (d.definition !== undefined) updateData.definition = d.definition;
    if (d.partOfSpeech !== undefined) updateData.partOfSpeech = d.partOfSpeech || null;
    if (d.exampleSentence !== undefined) updateData.exampleSentence = d.exampleSentence || null;
    if (d.exampleTranslation !== undefined) {
      updateData.exampleTranslation = d.exampleTranslation || null;
    }
    if (d.ipa !== undefined || d.ipaUs !== undefined) {
      const nextIpa = parseIpaInput(
        d.ipa !== undefined ? d.ipa : existing.ipa,
        d.ipaUs !== undefined ? d.ipaUs : existing.ipaUs,
      );
      updateData.ipa = nextIpa.ipa;
      updateData.ipaUs = nextIpa.ipaUs;
    }

    const card = await prisma.vocabCard.update({
      where: { id: cardId },
      data: updateData,
    });
    return NextResponse.json({ card });
  } catch (error) {
    return handleApiError(error);
  }
}
