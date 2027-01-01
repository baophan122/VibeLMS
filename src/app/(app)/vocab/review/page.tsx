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
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { localizeAutoCardDefinition } from "@/lib/i18n/auto-content";
import { VocabStudyClient } from "@/components/vocab/VocabStudyClient";
import { EmptyState } from "@/components/ui";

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

  const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;

  const decks = await prisma.vocabDeck.findMany({
    where: buildVisibleVocabDecksWhere(user, studentCtx),
    orderBy: { updatedAt: "desc" },
    include: {
      cards: {
        orderBy: { orderIndex: "asc" },
        include: { progress: { where: { userId: user.id }, take: 1 } },
      },
    },
  });

  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const todayNewLogs = await prisma.vocabReviewLog.findMany({
    where: {
      userId: user.id,
      reviewedAt: { gte: startOfToday },
      previousProgressJson: "null",
    },
    distinct: ["cardId"],
    select: { deckId: true, cardId: true },
  });
  const newReviewedToday = todayNewLogs.length;
  const newReviewedTodayByDeck = new Map<string, number>();
  for (const l of todayNewLogs) {
    newReviewedTodayByDeck.set(l.deckId, (newReviewedTodayByDeck.get(l.deckId) ?? 0) + 1);
  }

  const dueReviewCards = [];
  const newCards = [];
  for (const deck of decks) {
    const deckNewQuota = Math.max(
      0,
      deck.newCardsPerDay - (newReviewedTodayByDeck.get(deck.id) ?? 0),
    );
    let addedNewForDeck = 0;
    for (const c of deck.cards) {
      const p = c.progress[0] ?? null;
      if (!p || p.reps === 0) {
        if (addedNewForDeck < deckNewQuota) {
          newCards.push({ deckId: deck.id, card: c, p });
          addedNewForDeck++;
        }
      } else if (p.dueAt.getTime() <= now.getTime()) {
        dueReviewCards.push({ deckId: deck.id, card: c, p });
      }
    }
  }

  // Include due reviews without truncating at 60, and align new cards with per-deck daily quotas
  const batch = [...dueReviewCards.slice(0, 300), ...newCards.slice(0, 200)];
  // Trigger missing IPA backfill & low-priority audio pre-warming asynchronously so SSR never blocks
  void backfillMissingIpaInDb(batch.map((b) => b.card)).catch(() => {});
  void prewarmVocabAudioInBackground(
    batch.slice(0, 25).map((b) => b.card),
    { accent: settings.defaultVoiceAccent, includeExamples: true, maxItems: 40 },
  ).catch(() => {});
  const cardsWithPreviews = await Promise.all(
    batch.map(async ({ deckId, card: c, p }) => {
      const previews = await previewFsrs7Intervals(
        p
          ? {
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
            }
          : null,
        c.id,
        now,
      );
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
        previews: previews as Record<string, string>,
      };
    }),
  );

  const allottedNewInBatch = Math.min(newCards.length, 200);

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
      newCardsPerDay={Math.max(settings.defaultNewCardsPerDay, newReviewedToday + allottedNewInBatch)}
      newReviewedToday={newReviewedToday}
      bestMatchMs={null}
      bestDictationAcc={null}
    />
  );
}
