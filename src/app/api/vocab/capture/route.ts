import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { lookupIpaBatch } from "@/lib/vocab/auto-ipa";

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
    const settings = await getSiteSettings();
    if (!settings.enableVocabSection && user.role !== "ADMIN") {
      throw new AuthError(403, "Vocabulary Studio is currently disabled.");
    }
    const body = await request.json();
    const parsed = CaptureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid term" }, { status: 400 });
    }
    if (parsed.data.sourceAttemptId) {
      const attempt = await prisma.ieltsAttempt.findUnique({
        where: { id: parsed.data.sourceAttemptId },
        select: { studentId: true, mode: true },
      });
      if (!attempt || (attempt.studentId !== user.id && user.role !== "ADMIN")) {
        throw new AuthError(403, "Forbidden: invalid source attempt");
      }
      if (attempt.mode !== "PRACTICE") {
        throw new AuthError(403, "Vocabulary capture is only available in Practice Mode");
      }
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
          newCardsPerDay: settings.defaultNewCardsPerDay,
        },
        select: { id: true, title: true },
      });
    }

    const existingCards = await prisma.vocabCard.findMany({
      where: { deckId: deck.id },
      select: { id: true, term: true },
    });
    const normTerm = parsed.data.term.toLowerCase();
    const existing = existingCards.find((c) => c.term.trim().toLowerCase() === normTerm);
    if (existing) {
      return NextResponse.json({ deck, cardId: existing.id, alreadySaved: true });
    }

    const agg = await prisma.vocabCard.aggregate({
      where: { deckId: deck.id },
      _max: { orderIndex: true },
    });
    const orderIndex = (agg._max.orderIndex ?? -1) + 1;
    const ipaMap = await lookupIpaBatch([parsed.data.term]);
    const autoIpa = ipaMap.get(parsed.data.term.replace(/\s+/g, " ").toLowerCase());
    const card = await prisma.vocabCard.create({
      data: {
        deckId: deck.id,
        term: parsed.data.term,
        ipa: autoIpa?.ipa ?? null,
        ipaUs: autoIpa?.ipaUs ?? null,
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
