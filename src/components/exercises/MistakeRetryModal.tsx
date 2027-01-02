"use client";

import { useMemo, useState } from "react";
import { Badge } from "@aws-amplify/ui-react";
import { Check, CheckCircle2, Eye, RotateCcw, Sparkles, XCircle } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { gradeQuestionAnswer } from "@/lib/ielts/answer-grader";
import { formatOptionAnswerDisplay } from "@/lib/ielts/exam-policy";
import {
  formatQuestionNumberTag,
  getQuestionNumberSpan,
} from "@/lib/ielts/question-numbering";
import { formatQuestionTypeLabel } from "@/lib/ielts/question-type-analytics";
import {
  OPTIONAL_WORD_BANK_TYPES,
  resolveEffectiveOptions,
  resolveQuestionInteraction,
  splitSingleInlineBlank,
  type QuestionInteractionMode,
} from "@/lib/ielts/question-interaction";
import { ObjectiveQuestionInput } from "@/components/ielts/ObjectiveQuestionRenderer";
import { MarkdownContent } from "@/components/ui/MarkdownContent";
import { pickCountUnit } from "@/lib/i18n/helpers";

export interface RetryQuestionItem {
  id: string;
  questionNumber: number | null;
  groupTitle: string;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  acceptedAnswers: string[];
  maxWords: number | null;
  points: number;
  explanation: string | null;
  previousAnswer: string;
  expectedDisplay: string | null;
}

export function MistakeRetryModal({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: RetryQuestionItem[];
}) {
  const { t, locale } = useLocale();
  const [responses, setResponses] = useState<
    Record<string, { text: string; selected: string[] }>
  >({});
  const [results, setResults] = useState<
    Record<string, { isCorrect: boolean; revealed?: boolean }>
  >({});

  const fixedCount = useMemo(
    () => items.filter((item) => results[item.id]?.isCorrect).length,
    [items, results],
  );
  const pct = items.length > 0 ? Math.round((fixedCount / items.length) * 100) : 0;

  function setItemAnswer(id: string, next: { responseText: string; selectedOptions: string[] }) {
    setResponses((prev) => ({
      ...prev,
      [id]: { text: next.responseText, selected: next.selectedOptions },
    }));
  }

  function checkItem(item: RetryQuestionItem) {
    const ans = responses[item.id] ?? { text: "", selected: [] };
    const effectiveOptions = resolveEffectiveOptions(item.type, item.options);
    const graded = gradeQuestionAnswer(
      {
        type: item.type,
        points: item.points,
        maxWords: item.maxWords,
        acceptedAnswers: item.acceptedAnswers,
        options: effectiveOptions,
      },
      {
        responseText: ans.text,
        selectedOptions: ans.selected,
      },
    );
    setResults((prev) => ({
      ...prev,
      [item.id]: {
        isCorrect: Boolean(graded.isCorrect),
        revealed: prev[item.id]?.revealed,
      },
    }));
  }

  function revealItem(id: string) {
    setResults((prev) => ({
      ...prev,
      [id]: {
        isCorrect: prev[id]?.isCorrect ?? false,
        revealed: true,
      },
    }));
  }

  function resetDrill() {
    setResponses({});
    setResults({});
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.reports.retryMissedTitle}
      subtitle={t.reports.retryMissedSubtitle}
      wide
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-vibe-ink">
              <span className="font-mono font-tabular font-bold text-vibe-brand">
                {fixedCount}/{items.length}
              </span>{" "}
              {t.reports.retryFixedProgress}
            </span>
            <span className="font-mono font-tabular font-bold text-vibe-sub">{pct}%</span>
          </div>
          <progress
            className="vibe-progress mt-2 w-full"
            value={pct}
            max={100}
            aria-label={`${fixedCount}/${items.length} ${t.reports.retryFixedProgress}`}
            style={{ "--progress-bar-fill": "#059669" } as React.CSSProperties}
          />
          {items.length > 0 && fixedCount === items.length && (
            <div className="mt-2 flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              {t.reports.retryAllFixedTitle}
            </div>
          )}
        </div>

        <div className="max-h-[58vh] space-y-3 overflow-y-auto pr-1">
          {items.map((item, idx) => {
            const ans = responses[item.id] ?? { text: "", selected: [] };
            const res = results[item.id];
            const effectiveOptions = resolveEffectiveOptions(item.type, item.options);
            const interactionMode = resolveQuestionInteraction(
              {
                id: item.id,
                questionNumber: item.questionNumber,
                type: item.type,
                prompt: item.prompt,
                options: effectiveOptions,
              },
              { inSharedBank: false },
            ) as Exclude<QuestionInteractionMode, "shared_bank_matching">;
            const inlineBlank =
              interactionMode === "inline_gap" ||
              (interactionMode === "dropdown" && OPTIONAL_WORD_BANK_TYPES.has(item.type))
                ? splitSingleInlineBlank(item.prompt)
                : null;
            const usesInlinePrompt =
              inlineBlank !== null &&
              (interactionMode === "inline_gap" || interactionMode === "dropdown");
            const showWordLimit =
              item.maxWords != null &&
              item.maxWords > 0 &&
              (interactionMode === "inline_gap" || interactionMode === "text_input");
            const displayNum = item.questionNumber ?? idx + 1;
            const questionSpan =
              item.questionNumber != null &&
              Number.isFinite(item.questionNumber) &&
              item.questionNumber > 0
                ? getQuestionNumberSpan(
                    {
                      type: item.type,
                      questionNumber: item.questionNumber,
                      points: item.points,
                    },
                    item.questionNumber,
                  )
                : null;
            const questionTag = formatQuestionNumberTag(
              questionSpan ? questionSpan.label : "—",
              t.ielts.questionNumberTag,
            );
            const formattedPrev = formatOptionAnswerDisplay(item.previousAnswer, effectiveOptions);
            const formattedExpected = formatOptionAnswerDisplay(
              item.expectedDisplay,
              effectiveOptions,
            );

            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  res?.isCorrect
                    ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-900/70 dark:bg-emerald-950/25"
                    : res && !res.isCorrect
                      ? "border-red-300 bg-red-50/50 dark:border-red-900/70 dark:bg-red-950/20"
                      : "border-vibe-border bg-vibe-surface"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-tabular font-bold text-vibe-brand">
                      {questionTag}
                    </span>
                    {item.groupTitle && (
                      <span className="text-vibe-dim">· {item.groupTitle}</span>
                    )}
                    <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                      {formatQuestionTypeLabel(item.type, locale)}
                    </Badge>
                    {showWordLimit && item.maxWords != null && (
                      <span className="font-tabular text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        · {t.exercises.maxWordsHint} {item.maxWords}{" "}
                        {pickCountUnit(
                          item.maxWords,
                          t.exercises.wordUnitSingular,
                          t.exercises.wordsUnit,
                          locale,
                        )}
                      </span>
                    )}
                  </div>
                  {res && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        res.isCorrect
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                      }`}
                    >
                      {res.isCorrect ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" /> {t.reports.correct}
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3.5 w-3.5" /> {t.reports.incorrect}
                        </>
                      )}
                    </span>
                  )}
                </div>

                {!usesInlinePrompt && (
                  <div className="mt-2 break-words text-sm font-semibold text-vibe-ink">
                    <MarkdownContent content={item.prompt} inline />
                  </div>
                )}

                {formattedPrev && (
                  <p className="mt-1 break-words text-xs text-vibe-dim">
                    {t.reports.retryPrevWrongPrefix}:{" "}
                    <span className="line-through">
                      <MarkdownContent content={formattedPrev} inline />
                    </span>
                  </p>
                )}

                <div className="mt-3">
                  <ObjectiveQuestionInput
                    question={{
                      id: item.id,
                      questionNumber: item.questionNumber,
                      type: item.type,
                      prompt: item.prompt,
                      options: effectiveOptions,
                      maxWords: item.maxWords,
                      points: item.points,
                    }}
                    displayNumber={displayNum}
                    value={{
                      responseText: ans.text,
                      selectedOptions: ans.selected,
                    }}
                    onChange={(next) => setItemAnswer(item.id, next)}
                    interactionMode={interactionMode}
                    inlineBlank={inlineBlank}
                    surfaceVariant="exercise"
                    onEnterSubmit={() => checkItem(item)}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => checkItem(item)}
                      className="vibe-btn-primary vibe-btn-sm"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t.reports.retryCheckBtn}
                    </button>
                    {!res?.isCorrect && !res?.revealed && item.expectedDisplay && (
                      <button
                        type="button"
                        onClick={() => revealItem(item.id)}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {t.reports.retryShowAnswer}
                      </button>
                    )}
                  </div>
                </div>

                {(res?.isCorrect || res?.revealed) && (
                  <div className="mt-2.5 space-y-1 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs">
                    {formattedExpected && (
                      <div className="break-words font-semibold text-emerald-700 dark:text-emerald-400">
                        {t.ielts.keyPrefix}:{" "}
                        <MarkdownContent content={formattedExpected} inline />
                      </div>
                    )}
                    {item.explanation && (
                      <div className="text-vibe-sub">
                        <MarkdownContent content={item.explanation} inline />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
          <button type="button" onClick={resetDrill} className="vibe-btn-secondary">
            <RotateCcw className="h-4 w-4" />
            {t.reports.retryResetBtn}
          </button>
          <button type="button" onClick={onClose} className="vibe-btn-primary">
            {t.common.close}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

export function MistakeRetryTriggerButton({
  items,
  size = "sm",
}: {
  items: RetryQuestionItem[];
  size?: "sm" | "md";
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);

  if (items.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={size === "sm" ? "vibe-btn-primary vibe-btn-sm" : "vibe-btn-primary"}
      >
        <RotateCcw className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
        {t.reports.retryMissedBtn} ({items.length})
      </button>
      <MistakeRetryModal open={open} onClose={() => setOpen(false)} items={items} />
    </>
  );
}
