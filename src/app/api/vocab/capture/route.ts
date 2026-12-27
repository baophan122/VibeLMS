import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";

const CaptureSchema = z.object({
  term: z.string().min(1).max(120).trim(),
  definition: z.string().max(600).optional(),
  exampleSentence: z.string().max(500).optional(),
  sourceAttemptId: z.string().optional(),
});

/**
 * Practice-Mode-only quick capture from IELTS Reading/Writing floating tooltip.
 * Automatically creates the student's personal "IELTS Practice Highlights" deck if absent.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    const body = await request.json();
    const parsed = CaptureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid term" }, { status: 400 });
    }

    let deck = await prisma.vocabDeck.findFirst({
      where: { authorId: user.id, title: "IELTS Practice Highlights" },
      select: { id: true, title: true },
    });
    if (!deck) {
      deck = await prisma.vocabDeck.create({
        data: {
          authorId: user.id,
          title: "IELTS Practice Highlights",
          description: "Words and phrases captured directly during IELTS Practice Mode sessions.",
          levelLabel: "Personal Deck",
          topicTag: "IELTS Practice",
          visibility: "PRIVATE",
        },
        select: { id: true, title: true },
      });
    }

    const existing = await prisma.vocabCard.findFirst({
      where: { deckId: deck.id, term: parsed.data.term },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json({ deck, cardId: existing.id, alreadySaved: true });
    }

    const orderIndex = await prisma.vocabCard.count({ where: { deckId: deck.id } });
    const card = await prisma.vocabCard.create({
      data: {
        deckId: deck.id,
        term: parsed.data.term,
        definition: parsed.data.definition?.trim() || "Saved from IELTS Practice — add your own definition.",
        exampleSentence: parsed.data.exampleSentence?.trim() || null,
        sourceAttemptId: parsed.data.sourceAttemptId ?? null,
        orderIndex,
      },
    });
    return NextResponse.json({ deck, card, alreadySaved: false }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
