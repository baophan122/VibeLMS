import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { previewFsrs7Intervals } from "@/lib/vocab/fsrs7";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { VocabStudyClient } from "@/components/vocab/VocabStudyClient";
import { Card, Heading } from "@/components/ui/amplify";
import Link from "next/link";

export default async function VocabStudyPage({
  params,
  searchParams,
}: {
  params: Promise<{ deckId: string }>;
  searchParams: Promise<{ mode?: string; voice?: string }>;
}) {
  const user = await requireUserPage();
  const { deckId } = await params;
  const { mode, voice } = await searchParams;
  const settings = await getSiteSettings();

  if (!settings.enableVocabSection && user.role !== "ADMIN") {
    return (
      <Card variation="outlined" padding="2rem" className="mx-auto max-w-xl text-center">
        <Heading level={4} className="font-bold">
          {settings.navVocabLabel} is currently disabled
        </Heading>
        <p className="mt-2 text-sm text-vibe-sub">
          Your administrator has temporarily turned off Vocabulary Studio.
        </p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-bold text-[#1D4E89] underline">
          Return to Dashboard →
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

  const canAccess = user.role === "ADMIN" || deck.authorId === user.id || deck.visibility !== "PRIVATE";
  if (!canAccess) notFound();

  const now = new Date();
  const cardsWithPreviews = await Promise.all(
    deck.cards.map(async (c) => {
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
    mode === "learn" || mode === "match" || mode === "dictation" ? mode : "flashcards";
  const initialVoice =
    voice === "us" ? "us" : voice === "gb" ? "gb" : settings.defaultVoiceAccent;

  return (
    <VocabStudyClient
      deckId={deck.id}
      deckTitle={deck.title}
      initialMode={initialMode}
      initialVoice={initialVoice}
      cards={cardsWithPreviews}
      bestMatchMs={deck.bestScores.find((b) => b.mode === "MATCH")?.bestMs ?? null}
      bestDictationAcc={deck.bestScores.find((b) => b.mode === "DICTATION")?.bestAccuracy ?? null}
    />
  );
}
