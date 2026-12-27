import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { DeckDetailClient } from "@/components/vocab/DeckDetailClient";
import { Card, Heading } from "@/components/ui/amplify";
import Link from "next/link";

export default async function VocabDeckPage({
  params,
}: {
  params: Promise<{ deckId: string }>;
}) {
  const user = await requireUserPage();
  const { deckId } = await params;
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
      classroom: { select: { id: true, title: true } },
      cards: {
        orderBy: { orderIndex: "asc" },
        include: { progress: { where: { userId: user.id }, take: 1 } },
      },
      bestScores: { where: { userId: user.id } },
    },
  });
  if (!deck) notFound();

  const canEdit = user.role === "ADMIN" || deck.authorId === user.id;
  if (!canEdit && deck.visibility === "PRIVATE") notFound();

  const matchBest = deck.bestScores.find((b) => b.mode === "MATCH")?.bestMs ?? null;
  const dictBest = deck.bestScores.find((b) => b.mode === "DICTATION")?.bestAccuracy ?? null;

  return (
    <DeckDetailClient
      deck={{
        id: deck.id,
        title: deck.title,
        description: deck.description,
        levelLabel: deck.levelLabel,
        topicTag: deck.topicTag,
        classroomTitle: deck.classroom?.title ?? null,
      }}
      canEdit={canEdit}
      defaultVoice={settings.defaultVoiceAccent}
      bestMatchMs={matchBest}
      bestDictationAcc={dictBest}
      initialCards={deck.cards.map((c) => ({
        id: c.id,
        term: c.term,
        partOfSpeech: c.partOfSpeech,
        ipa: c.ipa,
        ipaUs: c.ipaUs,
        definition: c.definition,
        exampleSentence: c.exampleSentence,
        collocations: safeJsonParse<string[]>(c.collocationsJson, []),
        synonyms: safeJsonParse<string[]>(c.synonymsJson, []),
        state: c.progress[0]?.state ?? 0,
        stability: c.progress[0]?.stability ?? 0,
        difficulty: c.progress[0]?.difficulty ?? 0,
        isMastered: c.progress[0]?.isMastered ?? false,
        reps: c.progress[0]?.reps ?? 0,
      }))}
    />
  );
}
