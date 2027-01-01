import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { buildClozePrompt } from "@/lib/vocab/cloze";
import { ClozeQuizPrintClient } from "@/components/vocab/ClozeQuizPrintClient";

export default async function VocabQuizPrintPage({
  params,
}: {
  params: Promise<{ deckId: string }>;
}) {
  const [user, settings, { deckId }, { t, locale }] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    params,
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
    include: { cards: { orderBy: { orderIndex: "asc" } } },
  });
  if (!deck) notFound();
  if (!(await userCanViewVocabDeck(user, deck))) {
    notFound();
  }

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
