import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { parseCustomFlashcards, parseFlashcardsImport } from "@/lib/vocab/importer";

const ImportDeckSchema = z.object({
  title: z.string().trim().min(2, "Enter a deck title (min 2 chars)").max(120),
  description: z.string().max(600).optional().default(""),
  levelLabel: z.string().max(60).optional().default("Band 6.5–7.5"),
  topicTag: z.string().max(40).optional().default("Imported"),
  visibility: z.enum(["PRIVATE", "CLASSROOM"]).optional().default("PRIVATE"),
  classroomId: z.string().nullable().optional(),
  format: z.enum(["custom", "json", "tsv", "csv"]).default("custom"),
  content: z.string().min(1).max(200_000),
  termSep: z.string().max(16).optional(),
  cardSep: z.string().max(16).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    const body = await request.json();
    const parsed = ImportDeckSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid import payload" },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const res =
      d.format === "custom"
        ? parseCustomFlashcards(d.content, {
            termSep: d.termSep ?? "\t",
            cardSep: d.cardSep ?? "\n",
          })
        : parseFlashcardsImport(d.content, d.format);

    if (res.cards.length === 0) {
      return NextResponse.json(
        { error: res.errors[0] ?? "No valid flashcards found to import.", errors: res.errors },
        { status: 400 },
      );
    }

    const settings = await getSiteSettings();
    const visibility = user.role === "STUDENT" ? "PRIVATE" : d.visibility;
    const classroomId = user.role === "STUDENT" || visibility === "PRIVATE" ? null : d.classroomId ?? null;

    const deck = await prisma.$transaction(async (tx) => {
      const created = await tx.vocabDeck.create({
        data: {
          authorId: user.id,
          classroomId,
          title: d.title,
          description: d.description,
          levelLabel: d.levelLabel,
          topicTag: d.topicTag,
          visibility,
          newCardsPerDay: settings.defaultNewCardsPerDay,
        },
      });
      await tx.vocabCard.createMany({
        data: res.cards.map((c, idx) => ({
          deckId: created.id,
          term: c.term,
          definition: c.definition,
          partOfSpeech: c.partOfSpeech ?? null,
          ipa: c.ipa ?? null,
          ipaUs: c.ipaUs ?? null,
          exampleSentence: c.exampleSentence ?? null,
          collocationsJson: c.collocations?.length ? JSON.stringify(c.collocations) : null,
          synonymsJson: c.synonyms?.length ? JSON.stringify(c.synonyms) : null,
          orderIndex: idx,
        })),
      });
      return created;
    });

    return NextResponse.json(
      { deck, imported: res.cards.length, errors: res.errors },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
