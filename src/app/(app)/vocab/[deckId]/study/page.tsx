import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { previewFsrs7Intervals } from "@/lib/vocab/fsrs7";
import { backfillMissingIpaInDb } from "@/lib/vocab/auto-ipa";
import { prewarmVocabAudioInBackground } from "@/lib/vocab/tts-prewarm";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { VocabStudyClient } from "@/components/vocab/VocabStudyClient";
import { Card, Heading } from "@/components/ui/amplify";
import Link from "next/link";

export default async function VocabStudyPage({
  params,
  searchParams,
}: {
  params: Promise<{ deckId: string }>;
  searchParams: Promise<{ mode?: string; voice?: string; filter?: string }>;
}) {
  const [user, { deckId }, { mode, voice, filter }, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
    params,
    searchParams,
    getSiteSettings(),
    getServerMessages(),
  ]);

  if (!settings.enableVocabSection && user.role !== "ADMIN") {
    const vocabLabel = resolveNavLabel(settings.navVocabLabel, "vocab", locale);
    return (
      <Card variation="outlined" padding="2rem" className="mx-auto max-w-xl text-center">
        <Heading level={4} className="font-bold">
          {t.vocab.sectionDisabledTitle.replace("{section}", vocabLabel)}
        </Heading>
        <p className="mt-2 text-sm text-vibe-sub">
          {t.vocab.sectionDisabledBody}
        </p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-bold text-[var(--vibe-primary,#1D4E89)] underline dark:text-[#93C5FD]">
          {t.vocab.returnToDashboard}
        </Link>
      </Card>
    );
  }

  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    include: {
      cards: {
        orderBy: { orderIndex: "asc" },
        include: { progress: { where: { userId: user.id }, take: 1 } },
      },
      bestScores: { where: { userId: user.id } },
    },
  });
  if (!deck) notFound();
  if (!(await userCanViewVocabDeck(user, deck))) {
    notFound();
  }

  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const [missedLogs, todayNewLogs] = await Promise.all([
    prisma.vocabReviewLog.findMany({
      where: { userId: user.id, deckId: deck.id, rating: 1 },
      distinct: ["cardId"],
      select: { cardId: true },
    }),
    prisma.vocabReviewLog.findMany({
      where: {
        userId: user.id,
        deckId: deck.id,
        reviewedAt: { gte: startOfToday },
        previousProgressJson: "null",
      },
      distinct: ["cardId"],
      select: { cardId: true },
    }),
  ]);
  const missedCardIds = new Set(missedLogs.map((l) => l.cardId));
  const newReviewedToday = todayNewLogs.length;

  const targetCards =
    filter === "hard"
      ? deck.cards.filter(
          (c) => (c.progress[0]?.lapses ?? 0) >= 1 || missedCardIds.has(c.id),
        )
      : deck.cards;

  // Trigger IPA backfill and low-priority audio pre-warming asynchronously so study page renders immediately
  void backfillMissingIpaInDb(targetCards).catch(() => {});
  void prewarmVocabAudioInBackground(targetCards.slice(0, 25), {
    accent: voice === "us" || voice === "gb" ? voice : settings.defaultVoiceAccent,
    includeExamples: true,
    maxItems: 40,
  }).catch(() => {});

  const cardsWithPreviews = await Promise.all(
    targetCards.map(async (c) => {
      const p = c.progress[0] ?? null;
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
        term: c.term,
        partOfSpeech: c.partOfSpeech,
        ipa: c.ipa,
        ipaUs: c.ipaUs,
        definition: c.definition,
        exampleSentence: c.exampleSentence,
        exampleTranslation: c.exampleTranslation,
        collocations: safeJsonParse<string[]>(c.collocationsJson, []),
        synonyms: safeJsonParse<string[]>(c.synonymsJson, []),
        isDue: !p || p.reps === 0 || p.dueAt.getTime() <= now.getTime(),
        stability: p?.stability ?? 0,
        difficulty: p?.difficulty ?? 0,
        reps: p?.reps ?? 0,
        previews: previews as Record<string, string>,
      };
    }),
  );

  const initialMode =
    mode === "learn" ||
    mode === "match" ||
    mode === "dictation" ||
    mode === "cloze" ||
    mode === "shadowing" ||
    mode === "audio"
      ? mode
      : "flashcards";
  const initialVoice =
    voice === "us" ? "us" : voice === "gb" ? "gb" : settings.defaultVoiceAccent;

  return (
    <VocabStudyClient
      deckId={deck.id}
      deckTitle={filter === "hard" ? `${deck.title} — ${t.vocab.hardestWords}` : deck.title}
      initialMode={initialMode}
      initialVoice={initialVoice}
      hasExplicitVoice={voice === "us" || voice === "gb"}
      includeAllInQueue={filter === "hard"}
      cards={cardsWithPreviews}
      newCardsPerDay={deck.newCardsPerDay}
      newReviewedToday={newReviewedToday}
      bestMatchMs={deck.bestScores.find((b) => b.mode === "MATCH")?.bestMs ?? null}
      bestDictationAcc={deck.bestScores.find((b) => b.mode === "DICTATION")?.bestAccuracy ?? null}
    />
  );
}
