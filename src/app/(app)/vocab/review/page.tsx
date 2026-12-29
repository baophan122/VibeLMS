import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { previewFsrs7Intervals } from "@/lib/vocab/fsrs7";
import { backfillMissingIpaInDb } from "@/lib/vocab/auto-ipa";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { VocabStudyClient } from "@/components/vocab/VocabStudyClient";
import { Card, Heading } from "@/components/ui/amplify";

export default async function ReviewAllDuePage() {
  const [user, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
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
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-bold text-[#1D4E89] underline">
          {t.vocab.returnToDashboard}
        </Link>
      </Card>
    );
  }

  const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
  const classroomIds = studentCtx?.classroomIds ?? [];

  const decks = await prisma.vocabDeck.findMany({
    where:
      user.role === "ADMIN"
        ? {}
        : {
            OR: [
              { authorId: user.id },
              { visibility: "PUBLIC_TEMPLATE" },
              ...(user.role === "TEACHER"
                ? [{ visibility: "CLASSROOM", classroom: { teacherId: user.id, isArchived: false } }]
                : []),
              ...(classroomIds.length > 0
                ? [{ visibility: "CLASSROOM", classroomId: { in: classroomIds } }]
                : []),
              ...(studentCtx && !studentCtx.isIeltsStudent && studentCtx.assignedTeacherId
                ? [{ visibility: "GENERAL_STUDENTS", authorId: studentCtx.assignedTeacherId }]
                : []),
            ],
          },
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
    select: { cardId: true },
  });
  const newReviewedToday = todayNewLogs.length;

  const dueReviewCards = [];
  const newCards = [];
  for (const deck of decks) {
    for (const c of deck.cards) {
      const p = c.progress[0] ?? null;
      if (!p || p.reps === 0) {
        newCards.push({ deckId: deck.id, card: c, p });
      } else if (p.dueAt.getTime() <= now.getTime()) {
        dueReviewCards.push({ deckId: deck.id, card: c, p });
      }
    }
  }

  // Include due reviews without truncating at 60, and slice new cards independently by daily quota
  const remainingNewQuota = Math.max(0, settings.defaultNewCardsPerDay - newReviewedToday);
  const batch = [...dueReviewCards.slice(0, 300), ...newCards.slice(0, remainingNewQuota)];
  // Trigger missing IPA backfill asynchronously so SSR never blocks on Kokoro cold start
  void backfillMissingIpaInDb(batch.map((b) => b.card)).catch(() => {});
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
        definition: c.definition,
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

  return (
    <VocabStudyClient
      deckId="all"
      isCrossDeck
      deckTitle={t.vocab.reviewAllDue}
      backHref="/vocab"
      initialMode="flashcards"
      initialVoice={settings.defaultVoiceAccent}
      cards={cardsWithPreviews}
      newCardsPerDay={settings.defaultNewCardsPerDay}
      newReviewedToday={newReviewedToday}
      bestMatchMs={null}
      bestDictationAcc={null}
    />
  );
}
