import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { parseCustomFlashcards, parseFlashcardsImport } from "@/lib/vocab/importer";
import { backfillMissingIpaInDb, fillMissingIpaForCards, lookupIpaBatch } from "@/lib/vocab/auto-ipa";
import { parseIpaInput } from "@/lib/vocab/ipa";
import { prewarmVocabAudioInBackground } from "@/lib/vocab/tts-prewarm";
import { assertDeckWriteAccess } from "@/lib/vocab/access";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

const AddCardSchema = z.object({
  term: z.string().min(1).max(120).trim(),
  definition: z.string().min(1).max(600).trim(),
  partOfSpeech: z.string().max(32).optional(),
  ipa: z.string().max(120).optional(),
  ipaUs: z.string().max(80).optional(),
  exampleSentence: z.string().max(500).optional(),
  exampleTranslation: z.string().max(500).optional(),
  collocations: z.array(z.string().max(160)).max(20).optional(),
  synonyms: z.array(z.string().max(120)).max(20).optional(),
});

const ImportCardsSchema = z.object({
  format: z.enum(["tsv", "csv", "json", "custom"]),
  content: z.string().min(1).max(200_000),
  termSep: z.string().max(16).optional(),
  cardSep: z.string().max(16).optional(),
  exampleSep: z.string().max(16).optional(),
  exampleTranslationSep: z.string().max(16).optional(),
  columns: z
    .array(
      z.enum([
        "term",
        "definition",
        "exampleSentence",
        "exampleTranslation",
        "partOfSpeech",
        "ipa",
        "ipaUs",
      ]),
    )
    .min(2)
    .max(7)
    .optional(),
  autoDetectPos: z.boolean().optional().default(true),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;

    await assertDeckWriteAccess(user, deckId);

    const body = await readJsonBody(request);
    const agg = await prisma.vocabCard.aggregate({
      where: { deckId },
      _max: { orderIndex: true },
    });
    const nextOrderIndex = (agg._max.orderIndex ?? -1) + 1;

    if (body && typeof body === "object" && "format" in body && "content" in body) {
      const parsed = ImportCardsSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid import payload" }, { status: 400 });
      }
      const res =
        parsed.data.format === "custom"
          ? parseCustomFlashcards(parsed.data.content, {
              termSep: parsed.data.termSep ?? "\t",
              cardSep: parsed.data.cardSep ?? "\n",
              exampleSep: parsed.data.exampleSep ?? "",
              exampleTranslationSep: parsed.data.exampleTranslationSep ?? "",
              columns: parsed.data.columns,
              autoDetectPos: parsed.data.autoDetectPos,
            })
          : parseFlashcardsImport(parsed.data.content, parsed.data.format, {
              autoDetectPos: parsed.data.autoDetectPos,
            });
      if (res.cards.length === 0) {
        return NextResponse.json(
          { error: res.errors[0] ?? "No valid cards found.", errors: res.errors },
          { status: 400 },
        );
      }
      const isBulkImport = res.cards.length > 10;
      const enrichedCards = isBulkImport ? res.cards : await fillMissingIpaForCards(res.cards);
      const rows = enrichedCards.map((c, idx) => ({
        deckId,
        term: c.term,
        definition: c.definition,
        partOfSpeech: c.partOfSpeech ?? null,
        ipa: c.ipa ?? null,
        ipaUs: c.ipaUs ?? null,
        exampleSentence: c.exampleSentence ?? null,
        exampleTranslation: c.exampleTranslation ?? null,
        collocationsJson: c.collocations?.length ? JSON.stringify(c.collocations) : null,
        synonymsJson: c.synonyms?.length ? JSON.stringify(c.synonyms) : null,
        orderIndex: nextOrderIndex + idx,
      }));
      const CHUNK_SIZE = 200;
      await prisma.$transaction(async (tx) => {
        for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
          await tx.vocabCard.createMany({ data: rows.slice(i, i + CHUNK_SIZE) });
        }
      });
      if (isBulkImport) {
        void prisma.vocabCard
          .findMany({
            where: {
              deckId,
              orderIndex: { gte: nextOrderIndex },
              OR: [{ ipa: null }, { ipaUs: null }],
            },
            orderBy: { orderIndex: "asc" },
            select: { id: true, term: true, ipa: true, ipaUs: true },
          })
          .then((missingCards) => backfillMissingIpaInDb(missingCards))
          .catch(() => {});
      }
      void prewarmVocabAudioInBackground(rows, { includeExamples: true }).catch(() => {});
      return NextResponse.json({ imported: res.cards.length, errors: res.errors }, { status: 201 });
    }

    const parsed = AddCardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid card" },
        { status: 400 },
      );
    }
    const c = parsed.data;
    const parsedIpa = parseIpaInput(c.ipa, c.ipaUs);
    let finalIpa = parsedIpa.ipa;
    let finalIpaUs = parsedIpa.ipaUs;
    if (!finalIpa || !finalIpaUs) {
      const looked = await lookupIpaBatch([c.term]);
      const auto = looked.get(c.term.replace(/\s+/g, " ").toLowerCase());
      if (auto) {
        finalIpa = finalIpa || auto.ipa;
        finalIpaUs = finalIpaUs || auto.ipaUs;
      }
    }
    const card = await prisma.vocabCard.create({
      data: {
        deckId,
        term: c.term,
        definition: c.definition,
        partOfSpeech: c.partOfSpeech ?? null,
        ipa: finalIpa,
        ipaUs: finalIpaUs,
        exampleSentence: c.exampleSentence ?? null,
        exampleTranslation: c.exampleTranslation ?? null,
        collocationsJson: c.collocations?.length ? JSON.stringify(c.collocations) : null,
        synonymsJson: c.synonyms?.length ? JSON.stringify(c.synonyms) : null,
        orderIndex: nextOrderIndex,
      },
    });
    void prewarmVocabAudioInBackground([card], { includeExamples: true }).catch(() => {});
    return NextResponse.json({ card }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;
    const { searchParams } = new URL(request.url);
    const cardId = searchParams.get("cardId");
    if (!cardId) throw new AuthError(400, "Missing cardId");

    await assertDeckWriteAccess(user, deckId);

    await prisma.vocabCard.deleteMany({ where: { id: cardId, deckId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
