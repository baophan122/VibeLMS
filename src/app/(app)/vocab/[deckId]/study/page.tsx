import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { previewFsrs7Intervals } from "@/lib/vocab/fsrs7";
import { backfillMissingIpaInDb } from "@/lib/vocab/auto-ipa";
import { prewarmVocabAudioInBackground } from "@/lib/vocab/tts-prewarm";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import {
  localizeAutoCardDefinition,
  localizeAutoDeckTitle,
} from "@/lib/i18n/auto-content";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { BookOpen } from "lucide-react";
import { VocabStudyClient } from "@/components/vocab/VocabStudyClient";
import { EmptyState } from "@/components/ui";
import Link from "next/link";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ deckId: string }>;
}): Promise<Metadata> {
  const [user, settings, { t, locale }, { deckId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const fallback = resolveNavLabel(settings.navVocabLabel, "vocab", locale);
  if (!user || (!settings.enableVocabSection && user.role !== "ADMIN")) {
    return { title: fallback };
  }
  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    select: {
      title: true,
      authorId: true,
      visibility: true,
      classroomId: true,
      targetStudentId: true,
      author: {
        select: {
          role: true,
          assignedTeacherId: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            select: { classroom: { select: { teacherId: true } } },
          },
        },
      },
    },
  });
  if (!deck || !(await userCanViewVocabDeck(user, deck))) {
    return { title: fallback };
  }
  return { title: `${t.vocab.study}: ${localizeAutoDeckTitle(deck.title, locale)}` };
}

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

  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    include: {
      author: {
        select: {
          role: true,
          assignedTeacherId: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            select: { classroom: { select: { teacherId: true } } },
          },
        },
      },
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

  const needsFsrsPreviews = initialMode === "flashcards" || initialMode === "learn";
  const hasUnseenCards =
    needsFsrsPreviews &&
    targetCards.some((c) => {
      const p = c.progress[0];
      return !p || p.reps === 0;
    });
  const defaultNewPreviews: Record<string, string> = hasUnseenCards
    ? ((await previewFsrs7Intervals(null, "new-card", now)) as Record<string, string>)
    : {};

  const cardsWithPreviews = await Promise.all(
    targetCards.map(async (c) => {
      const p = c.progress[0] ?? null;
      let previews: Record<string, string> = {};
      if (needsFsrsPreviews) {
        if (!p || p.reps === 0) {
          previews = defaultNewPreviews;
        } else {
          previews = (await previewFsrs7Intervals(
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
          )) as Record<string, string>;
        }
      }
      return {
        id: c.id,
        term: c.term,
        partOfSpeech: c.partOfSpeech,
        ipa: c.ipa,
        ipaUs: c.ipaUs,
        definition: localizeAutoCardDefinition(c.definition, locale),
        exampleSentence: c.exampleSentence,
        exampleTranslation: c.exampleTranslation,
        collocations: safeJsonParse<string[]>(c.collocationsJson, []),
        synonyms: safeJsonParse<string[]>(c.synonymsJson, []),
        isDue: !p || p.reps === 0 || p.dueAt.getTime() <= now.getTime(),
        stability: p?.stability ?? 0,
        difficulty: p?.difficulty ?? 0,
        reps: p?.reps ?? 0,
        previews,
      };
    }),
  );

  const displayDeckTitle = localizeAutoDeckTitle(deck.title, locale);

  return (
    <VocabStudyClient
      deckId={deck.id}
      deckTitle={filter === "hard" ? `${displayDeckTitle} — ${t.vocab.hardestWords}` : displayDeckTitle}
      initialMode={initialMode}
      initialVoice={initialVoice}
      hasExplicitVoice={voice === "us" || voice === "gb"}
      includeAllInQueue={filter === "hard"}
      emptyReason={filter === "hard" ? "no-hard" : "no-cards"}
      cards={cardsWithPreviews}
      newCardsPerDay={deck.newCardsPerDay}
      newReviewedToday={newReviewedToday}
      bestMatchMs={deck.bestScores.find((b) => b.mode === "MATCH")?.bestMs ?? null}
      bestDictationAcc={deck.bestScores.find((b) => b.mode === "DICTATION")?.bestAccuracy ?? null}
    />
  );
}
