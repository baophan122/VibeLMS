import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { buildVisibleVocabDecksWhere, getStudentCategoryContext } from "@/lib/auth/student-category";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { previewFsrs7Intervals } from "@/lib/vocab/fsrs7";
import { backfillMissingIpaInDb } from "@/lib/vocab/auto-ipa";
import { prewarmVocabAudioInBackground } from "@/lib/vocab/tts-prewarm";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getStartOfDayInTimeZone } from "@/lib/time/timezone";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { localizeAutoCardDefinition } from "@/lib/i18n/auto-content";
import { VocabStudyClient } from "@/components/vocab/VocabStudyClient";
import { EmptyState } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.vocab.reviewAllDue };
}

export default async function ReviewAllDuePage() {
  const [user, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    getServerMessages(),
  ]);

  if (!settings.enableVocabSection && user.role !== "ADMIN") {
    const vocabLabel = resolveNavLabel(settings.navVocabLabel, "vocab", locale);
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title={t.vocab.sectionDisabledTitle.replace("{section}", vocabLabel)}
          description={t.vocab.sectionDisabledBody}
          action={
            <Link href="/dashboard" className="vibe-btn-secondary">
              {t.vocab.returnToDashboard}
            </Link>
          }
        />
      </div>
    );
  }

  const now = new Date();
  const startOfToday = getStartOfDayInTimeZone(now, settings.timezone);

  const [studentCtx, todayNewLogs] = await Promise.all([
    user.role === "STUDENT" ? getStudentCategoryContext(user.id) : Promise.resolve(null),
    prisma.vocabReviewLog.findMany({
      where: {
        userId: user.id,
        reviewedAt: { gte: startOfToday },
        previousProgressJson: "null",
      },
      distinct: ["cardId"],
      select: { deckId: true, cardId: true },
    }),
  ]);

  const decks = await prisma.vocabDeck.findMany({
    where: buildVisibleVocabDecksWhere(user, studentCtx),
    orderBy: { updatedAt: "desc" },
    select: { id: true, newCardsPerDay: true },
  });
  const deckIds = decks.map((d) => d.id);
  const deckIdSet = new Set(deckIds);

  const visibleTodayNewLogs = todayNewLogs.filter((l) => deckIdSet.has(l.deckId));
  const visibleTodayNewCount = visibleTodayNewLogs.length;
  const newReviewedTodayByDeck = new Map<string, number>();
  for (const l of visibleTodayNewLogs) {
    newReviewedTodayByDeck.set(l.deckId, (newReviewedTodayByDeck.get(l.deckId) ?? 0) + 1);
  }

  const decksWithQuota = decks
    .map((deck) => ({
      id: deck.id,
      quota: Math.max(0, deck.newCardsPerDay - (newReviewedTodayByDeck.get(deck.id) ?? 0)),
    }))
    .filter((d) => d.quota > 0);

  const MAX_NEW_BATCH = 200;
  const DECK_QUERY_CHUNK = 12;

  const dueProgressPromise =
    deckIds.length > 0
      ? prisma.vocabProgress.findMany({
          where: {
            userId: user.id,
            reps: { gt: 0 },
            dueAt: { lte: now },
            card: { deckId: { in: deckIds } },
          },
          orderBy: { dueAt: "asc" },
          take: 300,
          include: { card: true },
        })
      : Promise.resolve([]);

  const firstDeckChunk = decksWithQuota.slice(0, DECK_QUERY_CHUNK);
  const [dueProgressRows, firstChunkNewCards] = await Promise.all([
    dueProgressPromise,
    Promise.all(
      firstDeckChunk.map((d) =>
        prisma.vocabCard.findMany({
          where: {
            deckId: d.id,
            progress: { none: { userId: user.id, reps: { gt: 0 } } },
          },
          orderBy: { orderIndex: "asc" },
          take: d.quota,
        }),
      ),
    ),
  ]);

  const dueReviewCards = dueProgressRows.map((p) => ({
    deckId: p.card.deckId,
    card: p.card,
    p,
  }));

  const newCards: Array<{
    deckId: string;
    card: (typeof dueProgressRows)[number]["card"];
    p: null;
  }> = [];

  const appendDeckCards = (
    chunkDecks: typeof decksWithQuota,
    chunkResults: Array<Array<(typeof dueProgressRows)[number]["card"]>>,
  ) => {
    for (let i = 0; i < chunkDecks.length && newCards.length < MAX_NEW_BATCH; i++) {
      const deckId = chunkDecks[i].id;
      const cards = chunkResults[i];
      for (const c of cards) {
        if (newCards.length >= MAX_NEW_BATCH) break;
        newCards.push({ deckId, card: c, p: null });
      }
    }
  };

  appendDeckCards(firstDeckChunk, firstChunkNewCards);

  for (
    let offset = DECK_QUERY_CHUNK;
    offset < decksWithQuota.length && newCards.length < MAX_NEW_BATCH;
    offset += DECK_QUERY_CHUNK
  ) {
    const chunk = decksWithQuota.slice(offset, offset + DECK_QUERY_CHUNK);
    const chunkResults = await Promise.all(
      chunk.map((d) =>
        prisma.vocabCard.findMany({
          where: {
            deckId: d.id,
            progress: { none: { userId: user.id, reps: { gt: 0 } } },
          },
          orderBy: { orderIndex: "asc" },
          take: d.quota,
        }),
      ),
    );
    appendDeckCards(chunk, chunkResults);
  }

  // Include due reviews without truncating at 60, and align new cards with per-deck daily quotas
  const batch = [...dueReviewCards, ...newCards];
  // Trigger missing IPA backfill & low-priority audio pre-warming asynchronously so SSR never blocks
  void backfillMissingIpaInDb(batch.map((b) => b.card)).catch(() => {});
  void prewarmVocabAudioInBackground(
    batch.slice(0, 25).map((b) => b.card),
    { accent: settings.defaultVoiceAccent, includeExamples: true, maxItems: 40 },
  ).catch(() => {});

  const defaultNewPreviews: Record<string, string> =
    newCards.length > 0
      ? ((await previewFsrs7Intervals(null, "new-card", now, locale)) as Record<string, string>)
      : {};

  const cardsWithPreviews = await Promise.all(
    batch.map(async ({ deckId, card: c, p }) => {
      const previews: Record<string, string> = p
        ? ((await previewFsrs7Intervals(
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
            c.id,
            now,
            locale,
          )) as Record<string, string>)
        : defaultNewPreviews;
      return {
        id: c.id,
        deckId,
        term: c.term,
        partOfSpeech: c.partOfSpeech,
        ipa: c.ipa,
        ipaUs: c.ipaUs,
        definition: localizeAutoCardDefinition(c.definition, locale),
        exampleSentence: c.exampleSentence,
        exampleTranslation: c.exampleTranslation,
        collocations: safeJsonParse<string[]>(c.collocationsJson, []),
        synonyms: safeJsonParse<string[]>(c.synonymsJson, []),
        isDue: true,
        stability: p?.stability ?? 0,
        difficulty: p?.difficulty ?? 0,
        reps: p?.reps ?? 0,
        previews,
      };
    }),
  );

  const allottedNewInBatch = newCards.length;

  return (
    <VocabStudyClient
      deckId="all"
      isCrossDeck
      deckTitle={t.vocab.reviewAllDue}
      backHref="/vocab"
      initialMode="flashcards"
      initialVoice={settings.defaultVoiceAccent}
      emptyReason="no-due"
      cards={cardsWithPreviews}
      newCardsPerDay={visibleTodayNewCount + allottedNewInBatch}
      newReviewedToday={visibleTodayNewCount}
      bestMatchMs={null}
      bestDictationAcc={null}
    />
  );
}
