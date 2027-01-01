import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import {
  localizeAutoCardDefinition,
  localizeAutoDeckTitle,
} from "@/lib/i18n/auto-content";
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
      definition: localizeAutoCardDefinition(c.definition, locale),
      foundInSentence: cloze.foundInSentence,
    };
  });

  return (
    <ClozeQuizPrintClient
      deckId={deck.id}
      deckTitle={localizeAutoDeckTitle(deck.title, locale)}
      brandName={settings.brandName}
      items={items}
    />
  );
}
