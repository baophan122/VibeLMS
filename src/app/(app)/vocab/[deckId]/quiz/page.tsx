import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { buildClozePrompt } from "@/lib/vocab/cloze";
import { ClozeQuizPrintClient } from "@/components/vocab/ClozeQuizPrintClient";

export default async function VocabQuizPrintPage({
  params,
}: {
  params: Promise<{ deckId: string }>;
}) {
  const [user, settings, { deckId }] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    params,
  ]);

  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    include: { cards: { orderBy: { orderIndex: "asc" } } },
  });
  if (!deck) notFound();
  const canAccess = user.role === "ADMIN" || deck.authorId === user.id || deck.visibility !== "PRIVATE";
  if (!canAccess) notFound();

  const items = deck.cards.map((c) => {
    const cloze = buildClozePrompt(c.term, c.exampleSentence);
    return {
      id: c.id,
      before: cloze.before,
      after: cloze.after,
      answer: cloze.answer || c.term,
      partOfSpeech: c.partOfSpeech,
      definition: c.definition,
      foundInSentence: cloze.foundInSentence,
    };
  });

  return (
    <ClozeQuizPrintClient
      deckId={deck.id}
      deckTitle={deck.title}
      brandName={settings.brandName}
      items={items}
    />
  );
}
