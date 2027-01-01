import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { PrintReportButton } from "@/components/ielts/PrintReportButton";
import { Card, Heading } from "@/components/ui/amplify";

export default async function VocabPrintPage({
  params,
}: {
  params: Promise<{ deckId: string }>;
}) {
  const [user, { deckId }, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
    params,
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
    include: { cards: { orderBy: { orderIndex: "asc" } } },
  });
  if (!deck) notFound();
  if (!(await userCanViewVocabDeck(user, deck))) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-vibe-border pb-4">
        <div className="space-y-1">
          <Link
            href={`/vocab/${deck.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {t.vocab.backToDeck}
          </Link>
          <h1 className="text-xl font-extrabold text-vibe-ink">
            {t.vocab.printableFlashcardsTitle} — {deck.title}
          </h1>
          <p className="text-xs text-vibe-sub">
            {t.vocab.printableFlashcardsHint}
          </p>
        </div>
        <PrintReportButton />
      </div>

      <div className="hidden border-b border-slate-300 pb-2 print:block">
        <div className="text-sm font-bold text-slate-900">
          {settings.brandName} · {deck.title}
        </div>
        <div className="text-xs text-slate-600">
          {deck.levelLabel} · {deck.cards.length} {t.vocab.cardsUnit}
        </div>
      </div>

      <div className="space-y-3 dark:rounded-xl dark:border dark:border-slate-700/80 dark:bg-slate-900/50 dark:p-4 print:border-0 print:bg-transparent print:p-0">
        <div className="no-print hidden items-center gap-2 dark:flex">
          <span className="inline-flex items-center rounded-full border border-slate-600 bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-200">
            {t.vocab.paperPreviewBadge}
          </span>
        </div>
        {deck.cards.map((c, idx) => {
          const collocations = safeJsonParse<string[]>(c.collocationsJson, []);
          return (
            <div
              key={c.id}
              className="grid grid-cols-1 overflow-hidden rounded-lg border border-dashed border-slate-400 bg-white text-slate-900 sm:grid-cols-2"
              style={{ breakInside: "avoid" }}
            >
              <div className="border-b border-dashed border-slate-300 p-4 sm:border-b-0 sm:border-r">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>#{idx + 1} · {c.partOfSpeech || t.vocab.term}</span>
                  <span>{t.vocab.frontSide}</span>
                </div>
                <div className="mt-2 text-lg font-extrabold">{c.term}</div>
                {(c.ipa || c.ipaUs) && (
                  <div className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-600">
                    {c.ipa && <div>UK: {c.ipa}</div>}
                    {c.ipaUs && <div>US: {c.ipaUs}</div>}
                  </div>
                )}
              </div>
              <div className="p-4">
                <div className="text-right text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t.vocab.backSide}
                </div>
                <div className="mt-1 text-sm font-semibold leading-snug">{c.definition}</div>
                {(c.exampleSentence || c.exampleTranslation) && (
                  <div className="mt-2 space-y-0.5 border-l-2 border-slate-300 pl-2 text-xs leading-relaxed text-slate-600">
                    {c.exampleSentence && <div>&ldquo;{c.exampleSentence}&rdquo;</div>}
                    {c.exampleTranslation && (
                      <div className="text-[11px] text-slate-500">{c.exampleTranslation}</div>
                    )}
                  </div>
                )}
                {collocations.length > 0 && (
                  <div className="mt-2 text-[10px] font-semibold text-slate-500">
                    {t.vocab.collocationsLabel}: {collocations.join(" · ")}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
