import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { previewFsrs7Intervals } from "@/lib/vocab/fsrs7";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { VocabStudyClient } from "@/components/vocab/VocabStudyClient";
import { Card, Heading } from "@/components/ui/amplify";

export default async function ReviewAllDuePage() {
  const [user, settings, { t }] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    getServerMessages(),
  ]);

  if (!settings.enableVocabSection && user.role !== "ADMIN") {
    return (
      <Card variation="outlined" padding="2rem" className="mx-auto max-w-xl text-center">
        <Heading level={4} className="font-bold">
          {settings.navVocabLabel} is currently disabled
        </Heading>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-bold text-[#1D4E89] underline">
          Return to Dashboard →
        </Link>
      </Card>
    );
  }

  const memberships = await prisma.classroomMember.findMany({
    where: { studentId: user.id },
    select: { classroomId: true },
  });
  const classroomIds = memberships.map((m) => m.classroomId);

  const decks = await prisma.vocabDeck.findMany({
    where:
      user.role === "ADMIN"
        ? {}
        : {
            OR: [
              { authorId: user.id },
              { visibility: "PUBLIC_TEMPLATE" },
              ...(classroomIds.length > 0
                ? [{ visibility: "CLASSROOM", classroomId: { in: classroomIds } }]
                : []),
            ],
          },
    include: {
      cards: {
        orderBy: { orderIndex: "asc" },
        include: { progress: { where: { userId: user.id }, take: 1 } },
      },
    },
  });

  const now = new Date();
  const dueCards = [];
  for (const deck of decks) {
    for (const c of deck.cards) {
      const p = c.progress[0] ?? null;
      const isDue = !p || p.reps === 0 || p.dueAt.getTime() <= now.getTime();
      if (!isDue) continue;
      dueCards.push({ deckId: deck.id, card: c, p });
    }
  }

  // Cap single combined session to keep things calm and responsive
  const batch = dueCards.slice(0, 60);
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
      deckId={batch[0]?.deckId ?? "all"}
      deckTitle={t.vocab.reviewAllDue}
      backHref="/vocab"
      initialMode="flashcards"
      initialVoice={settings.defaultVoiceAccent}
      cards={cardsWithPreviews}
      newCardsPerDay={Math.max(settings.defaultNewCardsPerDay, batch.length)}
      newReviewedToday={0}
      bestMatchMs={null}
      bestDictationAcc={null}
    />
  );
}
