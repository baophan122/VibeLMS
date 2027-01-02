import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { assertTeacherCanTargetStudent } from "@/lib/auth/student-category";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { parseCustomFlashcards, parseFlashcardsImport } from "@/lib/vocab/importer";
import { backfillMissingIpaInDb, fillMissingIpaForCards } from "@/lib/vocab/auto-ipa";
import { prewarmVocabAudioInBackground } from "@/lib/vocab/tts-prewarm";
import { resolveDeckVisibility } from "@/lib/vocab/deck-access";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

const ImportDeckSchema = z.object({
  title: z.string().trim().min(2, "Enter a deck title (min 2 chars)").max(120),
  description: z.string().max(600).optional().default(""),
  levelLabel: z.string().max(60).optional().default("General"),
  topicTag: z.string().max(40).optional().default("Imported"),
  newCardsPerDay: z.coerce.number().int().min(1).max(200).optional(),
  visibility: z
    .enum([
      "PRIVATE",
      "CLASSROOM",
      "DIRECT_STUDENT",
      "PUBLIC_TEMPLATE",
      "IELTS_STUDENTS",
      "COMMUNICATION_STUDENTS",
    ])
    .optional()
    .default("PRIVATE"),
  classroomId: z.string().nullable().optional(),
  targetStudentId: z.string().nullable().optional(),
  format: z.enum(["custom", "json", "tsv", "csv"]).default("custom"),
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

export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const body = await readJsonBody(request);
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
            exampleSep: d.exampleSep ?? "",
            exampleTranslationSep: d.exampleTranslationSep ?? "",
            columns: d.columns,
            autoDetectPos: d.autoDetectPos,
          })
        : parseFlashcardsImport(d.content, d.format, {
            autoDetectPos: d.autoDetectPos,
          });

    if (res.cards.length === 0) {
      return NextResponse.json(
        { error: res.errors[0] ?? "No valid flashcards found to import.", errors: res.errors },
        { status: 400 },
      );
    }

    const settings = await getSiteSettings();
    const resolved = resolveDeckVisibility({
      role: user.role,
      visibility: user.role === "STUDENT" ? "PRIVATE" : d.visibility,
      classroomId: d.classroomId ?? null,
      targetStudentId: d.targetStudentId ?? null,
    });
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: resolved.status });
    }
    if (resolved.visibility === "CLASSROOM" && resolved.classroomId) {
      const cls = await requireClassroomAccess(user, resolved.classroomId, "manage");
      if (cls.isArchived) {
        throw new AuthError(400, "Cannot share a vocabulary deck with an archived classroom.");
      }
    }
    if (resolved.visibility === "DIRECT_STUDENT" && resolved.targetStudentId) {
      await assertTeacherCanTargetStudent(
        user,
        resolved.targetStudentId,
        "You can only assign personal decks to your own students.",
      );
    }

    const isBulkImport = res.cards.length > 10;
    const enrichedCards = isBulkImport ? res.cards : await fillMissingIpaForCards(res.cards);
    const deck = await prisma.$transaction(async (tx) => {
      const created = await tx.vocabDeck.create({
        data: {
          authorId: user.id,
          classroomId: resolved.classroomId,
          targetStudentId: resolved.targetStudentId,
          title: d.title,
          description: d.description,
          levelLabel: d.levelLabel,
          topicTag: d.topicTag,
          visibility: resolved.visibility,
          newCardsPerDay: d.newCardsPerDay ?? settings.defaultNewCardsPerDay,
        },
      });
      const rows = enrichedCards.map((c, idx) => ({
        deckId: created.id,
        term: c.term,
        definition: c.definition,
        partOfSpeech: c.partOfSpeech ?? null,
        ipa: c.ipa ?? null,
        ipaUs: c.ipaUs ?? null,
        exampleSentence: c.exampleSentence ?? null,
        exampleTranslation: c.exampleTranslation ?? null,
        collocationsJson: c.collocations?.length ? JSON.stringify(c.collocations) : null,
        synonymsJson: c.synonyms?.length ? JSON.stringify(c.synonyms) : null,
        orderIndex: idx,
      }));
      const CHUNK_SIZE = 200;
      for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        await tx.vocabCard.createMany({ data: rows.slice(i, i + CHUNK_SIZE) });
      }
      return created;
    });

    if (isBulkImport) {
      void prisma.vocabCard
        .findMany({
          where: { deckId: deck.id, OR: [{ ipa: null }, { ipaUs: null }] },
          orderBy: { orderIndex: "asc" },
          select: { id: true, term: true, ipa: true, ipaUs: true },
        })
        .then((missingCards) => backfillMissingIpaInDb(missingCards))
        .catch(() => {});
    }

    void prewarmVocabAudioInBackground(enrichedCards, {
      accent: settings.defaultVoiceAccent,
      includeExamples: true,
    }).catch(() => {});

    return NextResponse.json(
      { deck, imported: res.cards.length, errors: res.errors },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
