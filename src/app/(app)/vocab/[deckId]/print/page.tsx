import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { PrintReportButton } from "@/components/ielts/PrintReportButton";

export default async function VocabPrintPage({
  params,
}: {
  params: Promise<{ deckId: string }>;
}) {
  const user = await requireUserPage();
  const { deckId } = await params;
  const settings = await getSiteSettings();

  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    include: { cards: { orderBy: { orderIndex: "asc" } } },
  });
  if (!deck) notFound();
  const canAccess = user.role === "ADMIN" || deck.authorId === user.id || deck.visibility !== "PRIVATE";
  if (!canAccess) notFound();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-vibe-border pb-4">
        <div className="space-y-1">
          <Link
            href={`/vocab/${deck.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Deck
          </Link>
          <h1 className="text-xl font-extrabold text-vibe-ink">
            Printable Flashcards — {deck.title}
          </h1>
          <p className="text-xs text-vibe-sub">
            Print or save as PDF, then fold along the center line or cut each dashed row.
          </p>
        </div>
        <PrintReportButton />
      </div>

      <div className="hidden border-b border-slate-300 pb-2 print:block">
        <div className="text-sm font-bold text-slate-900">
          {settings.brandName} · {deck.title}
        </div>
        <div className="text-xs text-slate-600">
          {deck.levelLabel} · {deck.cards.length} cards
        </div>
      </div>

      <div className="space-y-3">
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
                  <span>#{idx + 1} · {c.partOfSpeech || "Term"}</span>
                  <span>FRONT</span>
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
                  BACK
                </div>
                <div className="mt-1 text-sm font-semibold leading-snug">{c.definition}</div>
                {c.exampleSentence && (
                  <div className="mt-2 font-serif text-xs italic text-slate-600">
                    &ldquo;{c.exampleSentence}&rdquo;
                  </div>
                )}
                {collocations.length > 0 && (
                  <div className="mt-2 text-[10px] font-semibold text-slate-500">
                    Collocations: {collocations.join(" · ")}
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
