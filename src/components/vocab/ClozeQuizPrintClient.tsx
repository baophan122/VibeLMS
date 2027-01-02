"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { PrintReportButton } from "@/components/ielts/PrintReportButton";
import { useLocale } from "@/components/providers/LocaleProvider";

export interface ClozePrintItem {
  id: string;
  before: string;
  after: string;
  answer: string;
  partOfSpeech: string | null;
  definition: string;
  foundInSentence: boolean;
}

export function ClozeQuizPrintClient({
  deckId,
  deckTitle,
  brandName,
  items,
}: {
  deckId: string;
  deckTitle: string;
  brandName: string;
  items: ClozePrintItem[];
}) {
  const { t } = useLocale();
  const [showKey, setShowKey] = useState(false);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-vibe-border pb-4">
        <div className="space-y-1">
          <Link
            href={`/vocab/${deckId}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {deckTitle}
          </Link>
          <h1 className="text-xl font-extrabold text-vibe-ink">
            {t.vocab.clozeQuizSheet} — {deckTitle}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={showKey}
            onClick={() => setShowKey((v) => !v)}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            {showKey ? (
              <>
                <EyeOff className="h-3.5 w-3.5" /> {t.vocab.hideAnswerKey}
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" /> {t.vocab.showAnswerKey}
              </>
            )}
          </button>
          <PrintReportButton />
        </div>
      </div>

      <div className="space-y-4 dark:rounded-xl dark:border dark:border-slate-700/80 dark:bg-slate-900/50 dark:p-4 print:border-0 print:bg-transparent print:p-0">
        <div className="no-print hidden items-center gap-2 dark:flex">
          <span className="inline-flex items-center rounded-full border border-slate-600 bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-200">
            {t.vocab.paperPreviewBadge}
          </span>
        </div>

        <div className="border-b border-slate-300 pb-3">
          <div className="text-sm font-bold text-slate-900 dark:text-vibe-ink print:text-slate-900">
            {brandName} · {deckTitle}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600 dark:text-vibe-sub print:text-slate-600">
            <span>{t.reports.nameSheetLabel}: ______________________</span>
            <span>{t.reports.dateSheetLabel}: ______________</span>
          </div>
        </div>

        {items.length === 0 ? (
          <p className="text-sm text-vibe-sub">{t.vocab.noClozeSentences}</p>
        ) : (
          <div className="space-y-4">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-300 bg-white p-4 text-sm text-slate-900"
                style={{ breakInside: "avoid" }}
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-mono font-tabular text-xs font-bold text-slate-500">{idx + 1}.</span>
                  <p className="min-w-0 break-words leading-relaxed">
                    {item.foundInSentence ? (
                      <>
                        {item.before}
                        <span
                          aria-hidden="true"
                          className="inline-block min-w-[100px] border-b-2 border-slate-800 px-2 align-baseline sm:min-w-[140px]"
                        >
                          &nbsp;
                        </span>
                        {item.after}
                      </>
                    ) : (
                      <>
                        {item.definition} →{" "}
                        <span
                          aria-hidden="true"
                          className="inline-block min-w-[100px] border-b-2 border-slate-800 px-2 align-baseline sm:min-w-[140px]"
                        >
                          &nbsp;
                        </span>
                      </>
                    )}
                  </p>
                </div>
                {item.partOfSpeech && (
                  <div className="mt-1 pl-6 text-[11px] italic text-slate-500">
                    ({item.partOfSpeech})
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {showKey && items.length > 0 && (
          <div
            className="rounded-lg border border-slate-300 bg-slate-50 p-5 text-slate-900"
            style={{ breakBefore: "page" }}
          >
            <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wider">
              {t.vocab.answerKey}
            </h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 font-mono text-xs sm:grid-cols-3">
              {items.map((item, idx) => (
                <div key={item.id}>
                  <strong>{idx + 1}.</strong> {item.answer}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
