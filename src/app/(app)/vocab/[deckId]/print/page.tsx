import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { resolveNavLabel } from "@/lib/i18n/messages";
import {
  localizeAutoCardDefinition,
  localizeAutoDeckTitle,
  localizeAutoVocabDeck,
} from "@/lib/i18n/auto-content";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { PrintReportButton } from "@/components/ielts/PrintReportButton";
import { EmptyState } from "@/components/ui";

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
  return {
    title: `${t.vocab.printableFlashcardsTitle} — ${localizeAutoDeckTitle(deck.title, locale)}`,
  };
}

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
      cards: { orderBy: { orderIndex: "asc" } },
    },
  });
  if (!deck) notFound();
  if (!(await userCanViewVocabDeck(user, deck))) {
    notFound();
  }

  const localizedDeck = localizeAutoVocabDeck(
    {
      title: deck.title,
      levelLabel: deck.levelLabel,
    },
    locale,
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-vibe-border pb-4">
        <div className="space-y-1">
          <Link
            href={`/vocab/${deck.id}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {t.vocab.backToDeck}
          </Link>
          <h1 className="text-xl font-extrabold text-vibe-ink">
            {t.vocab.printableFlashcardsTitle} — {localizedDeck.title}
          </h1>
          <p className="text-xs text-vibe-sub">
            {t.vocab.printableFlashcardsHint}
          </p>
        </div>
        {deck.cards.length > 0 && <PrintReportButton />}
      </div>

      {deck.cards.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title={t.vocab.noCardsTitle}
          description={t.vocab.noCardsYet}
          action={
            <Link href={`/vocab/${deck.id}`} className="vibe-btn-primary">
              {t.vocab.backToDeck}
            </Link>
          }
        />
      ) : (
        <>
          <div className="hidden border-b border-slate-300 pb-2 print:block">
            <div className="text-sm font-bold text-slate-900">
              {settings.brandName} · {localizedDeck.title}
            </div>
            <div className="text-xs text-slate-600">
              {localizedDeck.levelLabel} · {deck.cards.length}{" "}
              {pickCountUnit(deck.cards.length, t.vocab.cardSingular, t.vocab.cardsUnit, locale)}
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
                  className="grid grid-cols-1 overflow-hidden rounded-lg border border-dashed border-slate-400 bg-white text-slate-900 sm:grid-cols-2 print:grid-cols-2"
                  style={{ breakInside: "avoid" }}
                >
                  <div className="border-b border-dashed border-slate-300 p-4 sm:border-b-0 sm:border-r print:border-b-0 print:border-r">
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
                    <div className="mt-1 text-sm font-semibold leading-snug">
                      {localizeAutoCardDefinition(c.definition, locale)}
                    </div>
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
        </>
      )}
    </div>
  );
}
