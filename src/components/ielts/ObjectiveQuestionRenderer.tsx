"use client";

import { Fragment, useEffect, useId, useMemo, useState } from "react";
import { Check, CheckCircle2, Flag, GripVertical, X, XCircle } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { MarkdownContent } from "@/components/ui/MarkdownContent";
import { stripMarkdownInline } from "@/lib/markdown/parse-markdown";
import {
  OPTIONAL_WORD_BANK_TYPES,
  extractExpectedSelectionCount,
  formatOptionDisplayLabel,
  groupQuestionBlocks,
  isKeyOnlyOptionBank,
  parseInstructionRequirements,
  resolveEffectiveOptions,
  resolveQuestionInteraction,
  splitSingleInlineBlank,
  type InlineBlankParts,
  type QuestionBlock,
  type QuestionInteractionMode,
  type QuestionOptionItem,
} from "@/lib/ielts/question-interaction";
import {
  computeSequentialQuestionNumbers,
  formatQuestionNumberTag,
  getQuestionNumberSpan,
} from "@/lib/ielts/question-numbering";

export interface ObjectiveQuestionItem {
  id: string;
  questionNumber: number | null;
  type: string;
  prompt: string;
  options: QuestionOptionItem[];
  maxWords: number | null;
  points?: number;
}

export interface ObjectiveAnswerValue {
  responseText: string;
  selectedOptions: string[];
  flagged?: boolean;
}

function normalizeLookupToken(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function findMatchingOption(
  rawValue: string | null | undefined,
  options: readonly QuestionOptionItem[],
  allowLabelFallback: boolean,
): QuestionOptionItem | null {
  const norm = normalizeLookupToken(rawValue ?? "");
  if (!norm) return null;
  const byKey = options.find((opt) => normalizeLookupToken(opt.key) === norm);
  if (byKey) return byKey;
  if (allowLabelFallback) {
    return options.find((opt) => normalizeLookupToken(opt.label) === norm) ?? null;
  }
  return null;
}

/**
 * Renders group-level question requirements cleanly:
 * - When instructions contain question-range prefixes ("Questions 21 and 22: ...",
 *   "Questions 25–30: ...", "Câu 1–5: ..."), each sub-group requirement renders on
 *   its own distinct badge-prefixed row (highlighting the active range when focused).
 * - Plain general instructions without range prefixes render as a clean single block.
 */
export function GroupInstructionRequirements({
  instructions,
  activeQuestionNumber = null,
  activeQuestionSpan = null,
  metaFontSizeClass = "text-xs",
  variant = "card",
  className = "",
}: {
  instructions: string | null | undefined;
  activeQuestionNumber?: number | null;
  activeQuestionSpan?: { start: number; end: number } | null;
  metaFontSizeClass?: string;
  variant?: "card" | "inset";
  className?: string;
}) {
  const items = useMemo(
    () => parseInstructionRequirements(instructions),
    [instructions],
  );
  if (items.length === 0) return null;

  const rowRadiusClass = variant === "inset" ? "rounded-lg" : "rounded-xl";
  const hasRangeBadges = items.some((item) => item.badgeLabel !== null);
  if (!hasRangeBadges) {
    return (
      <div
        className={`${rowRadiusClass} border border-vibe-border bg-vibe-surface px-3.5 py-2.5 ${className}`}
      >
        <div
          className={`break-words font-semibold leading-6 text-vibe-ink ${metaFontSizeClass}`}
        >
          <MarkdownContent content={items.map((item) => item.body).join("\n")} />
        </div>
      </div>
    );
  }

  const activeStart = activeQuestionSpan?.start ?? activeQuestionNumber;
  const activeEnd = activeQuestionSpan?.end ?? activeQuestionNumber;
  const alignMultiBadges = items.filter((item) => item.badgeLabel !== null).length > 1;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {items.map((item) => {
        const isActive =
          activeStart != null &&
          activeEnd != null &&
          item.rangeStart != null &&
          item.rangeEnd != null &&
          activeStart <= item.rangeEnd &&
          activeEnd >= item.rangeStart;
        return (
          <div
            key={item.id}
            className={`flex flex-col gap-1.5 ${rowRadiusClass} border px-3 py-2 transition sm:flex-row sm:items-start sm:gap-2.5 ${
              isActive
                ? "border-vibe-brand/50 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))]"
                : "border-vibe-border bg-vibe-surface"
            }`}
          >
            {item.badgeLabel && (
              <span
                className={`inline-flex h-6 shrink-0 items-center justify-center self-start whitespace-nowrap rounded-md px-2.5 font-tabular text-[11px] font-extrabold leading-none tracking-wide ${
                  alignMultiBadges ? "sm:min-w-[6.75rem]" : ""
                } ${
                  isActive
                    ? "vibe-brand-bg"
                    : "border border-vibe-border-strong bg-vibe-canvas text-vibe-brand"
                }`}
              >
                {item.badgeLabel}
              </span>
            )}
            {item.body && (
              <div
                className={`min-w-0 flex-1 break-words font-medium leading-6 text-vibe-ink ${metaFontSizeClass}`}
              >
                <MarkdownContent content={item.body} inline />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export interface ObjectiveQuestionInputProps {
  question: ObjectiveQuestionItem;
  displayNumber: number;
  value: { responseText: string; selectedOptions: string[] };
  onChange: (next: { responseText: string; selectedOptions: string[] }) => void;
  interactionMode?: Exclude<QuestionInteractionMode, "shared_bank_matching">;
  inlineBlank?: InlineBlankParts | null;
  isKeyOnlyBank?: boolean;
  groupInstructions?: string | null;
  fontSizeClass?: string;
  metaFontSizeClass?: string;
  surfaceVariant?: "exam" | "exercise";
  disabled?: boolean;
  examStrictInput?: boolean;
  onEnterSubmit?: () => void;
}

/**
 * Renders the optimal CD-IELTS control for a single standalone objective question:
 * - `verdict_pills` (TRUE/FALSE/NOT GIVEN, YES/NO/NOT GIVEN)
 * - `dropdown` (standalone Matching, Word-Bank completion/diagram, 6+ options)
 * - `inline_gap` (single `___` blank rendered inline inside the prompt)
 * - `text_input` (standard fill-in-the-blank / short answer)
 * - `radio` (`SINGLE_CHOICE` with clean wrapping & zero clipping)
 * - `checkbox` (`MULTIPLE_CHOICE` with selection target count hint)
 */
export function ObjectiveQuestionInput({
  question,
  displayNumber,
  value,
  onChange,
  interactionMode: explicitMode,
  inlineBlank: explicitInlineBlank,
  isKeyOnlyBank: explicitKeyOnly,
  groupInstructions,
  fontSizeClass = "text-sm",
  metaFontSizeClass = "text-xs",
  surfaceVariant = "exercise",
  disabled = false,
  examStrictInput = false,
  onEnterSubmit,
}: ObjectiveQuestionInputProps) {
  const { t } = useLocale();
  const radioScopeId = useId();
  const effectiveOptions = useMemo(
    () => resolveEffectiveOptions(question.type, question.options),
    [question.type, question.options],
  );
  const mode = useMemo(
    () =>
      explicitMode ??
      (resolveQuestionInteraction(
        {
          id: question.id,
          questionNumber: question.questionNumber,
          type: question.type,
          prompt: question.prompt,
          options: effectiveOptions,
        },
        { inSharedBank: false },
      ) as Exclude<QuestionInteractionMode, "shared_bank_matching">),
    [explicitMode, question.id, question.questionNumber, question.type, question.prompt, effectiveOptions],
  );

  const inlineBlank = useMemo(() => {
    if (explicitInlineBlank !== undefined) return explicitInlineBlank;
    if (
      mode === "inline_gap" ||
      (mode === "dropdown" && OPTIONAL_WORD_BANK_TYPES.has(question.type))
    ) {
      return splitSingleInlineBlank(question.prompt);
    }
    return null;
  }, [explicitInlineBlank, mode, question.type, question.prompt]);

  const keyOnly = explicitKeyOnly ?? isKeyOnlyOptionBank(effectiveOptions);
  const questionSpan = useMemo(
    () =>
      getQuestionNumberSpan(
        {
          type: question.type,
          questionNumber: displayNumber,
          points: question.points,
        },
        displayNumber,
      ),
    [question.type, displayNumber, question.points],
  );
  const rawSelected = (value.selectedOptions[0] ?? value.responseText ?? "").trim();
  const allowLabelFallback = OPTIONAL_WORD_BANK_TYPES.has(question.type);
  const selectedOption = useMemo(
    () => findMatchingOption(rawSelected, effectiveOptions, allowLabelFallback),
    [rawSelected, effectiveOptions, allowLabelFallback],
  );
  const selectedKey = selectedOption?.key ?? "";

  const inputAriaLabel = `${t.ielts.questionUnit} ${questionSpan.label}${
    question.prompt ? ` — ${stripMarkdownInline(question.prompt)}` : ""
  }`;
  const placeholderText =
    surfaceVariant === "exam" ? t.ielts.typeAnswerPh : t.exercises.typeAnswerPh;
  const radioGroupName = `q-${question.id}-${radioScopeId}`;

  const handleTextKeyDown = onEnterSubmit
    ? (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === "Enter") {
          e.preventDefault();
          onEnterSubmit();
        }
      }
    : undefined;

  if (mode === "verdict_pills") {
    return (
      <div
        role="radiogroup"
        aria-label={inputAriaLabel}
        className="grid grid-cols-3 gap-1.5 sm:inline-flex sm:flex-wrap"
      >
        {effectiveOptions.map((opt, idx) => {
          const checked = selectedOption
            ? selectedOption.key === opt.key
            : value.selectedOptions.includes(opt.key);
          return (
            <label
              key={`${opt.key}-${idx}`}
              data-disabled={disabled ? "true" : undefined}
              className={`vibe-verdict-option ${checked ? "vibe-verdict-option-active" : ""}`}
            >
              <input
                type="radio"
                className="sr-only"
                name={radioGroupName}
                disabled={disabled}
                checked={checked}
                onChange={() =>
                  onChange({
                    selectedOptions: [opt.key],
                    responseText: opt.key,
                  })
                }
              />
              {checked && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              <span>{opt.label}</span>
            </label>
          );
        })}
      </div>
    );
  }

  if (mode === "dropdown") {
    const selectControl = (
      <div
        className={
          inlineBlank
            ? "inline-flex max-w-full items-center gap-1 align-baseline"
            : "flex min-w-0 max-w-lg items-center gap-1.5"
        }
      >
        <select
          aria-label={inputAriaLabel}
          title={
            selectedOption
              ? stripMarkdownInline(formatOptionDisplayLabel(selectedOption, keyOnly))
              : undefined
          }
          disabled={disabled}
          value={selectedOption?.key ?? selectedKey}
          onChange={(e) => {
            const nextKey = e.target.value;
            onChange({
              selectedOptions: nextKey ? [nextKey] : [],
              responseText: nextKey,
            });
          }}
          className={`vibe-select vibe-select-sm ${
            inlineBlank
              ? keyOnly
                ? "w-28"
                : "w-44 sm:w-52"
              : keyOnly
                ? "w-36"
                : "min-w-0 flex-1"
          }`}
        >
          <option value="">{t.ielts.selectOptionPlaceholder}</option>
          {effectiveOptions.map((opt, idx) => (
            <option key={`${opt.key}-${idx}`} value={opt.key}>
              {stripMarkdownInline(formatOptionDisplayLabel(opt, keyOnly))}
            </option>
          ))}
        </select>
        {selectedKey && !disabled && (
          <button
            type="button"
            onClick={() => onChange({ selectedOptions: [], responseText: "" })}
            aria-label={t.ielts.clearSelectionLabel}
            title={t.ielts.clearSelectionLabel}
            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );

    if (inlineBlank) {
      return (
        <div className="min-w-0 space-y-1.5">
          <div className={`min-w-0 break-words leading-relaxed text-vibe-ink ${fontSizeClass}`}>
            {inlineBlank.before && (
              <MarkdownContent content={inlineBlank.before} inline className="font-semibold" />
            )}
            <span className="mx-1 inline-block align-baseline">{selectControl}</span>
            {inlineBlank.after && (
              <MarkdownContent content={inlineBlank.after} inline className="font-semibold" />
            )}
          </div>
          {!keyOnly && selectedOption && selectedOption.label.length > 48 && (
            <div className={`min-w-0 break-words rounded-md border border-vibe-border bg-vibe-surface/70 px-2.5 py-1 text-vibe-sub ${metaFontSizeClass}`}>
              <span className="font-mono font-bold text-vibe-brand">{selectedOption.key}</span> —{" "}
              <MarkdownContent content={selectedOption.label} inline />
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="min-w-0 max-w-full space-y-1.5">
        {selectControl}
        {!keyOnly && selectedOption && selectedOption.label.length > 48 && (
          <div className={`min-w-0 break-words rounded-md border border-vibe-border bg-vibe-surface/70 px-2.5 py-1 text-vibe-sub ${metaFontSizeClass}`}>
            <span className="font-mono font-bold text-vibe-brand">{selectedOption.key}</span> —{" "}
            <MarkdownContent content={selectedOption.label} inline />
          </div>
        )}
      </div>
    );
  }

  if (mode === "inline_gap" && inlineBlank) {
    return (
      <div className={`min-w-0 break-words leading-relaxed text-vibe-ink ${fontSizeClass}`}>
        {inlineBlank.before && (
          <MarkdownContent content={inlineBlank.before} inline className="font-semibold" />
        )}
        <input
          type="text"
          disabled={disabled}
          spellCheck={!examStrictInput}
          autoCorrect={examStrictInput ? "off" : undefined}
          autoCapitalize={examStrictInput ? "off" : undefined}
          autoComplete="off"
          aria-label={inputAriaLabel}
          placeholder={placeholderText}
          value={value.responseText}
          onChange={(e) =>
            onChange({
              responseText: e.target.value,
              selectedOptions: [],
            })
          }
          onKeyDown={handleTextKeyDown}
          className={`vibe-input vibe-input-sm vibe-inline-blank mx-1 w-36 sm:w-44 ${fontSizeClass}`}
        />
        {inlineBlank.after && (
          <MarkdownContent content={inlineBlank.after} inline className="font-semibold" />
        )}
      </div>
    );
  }

  if (mode === "radio") {
    const optionCardBg =
      surfaceVariant === "exam"
        ? "border-vibe-border bg-vibe-canvas hover:border-vibe-border-strong"
        : "border-vibe-border bg-vibe-surface hover:border-vibe-border-strong";
    return (
      <div className={surfaceVariant === "exam" ? "space-y-1" : "space-y-1.5"}>
        {effectiveOptions.map((opt, optIdx) => {
          const checked = selectedOption
            ? selectedOption.key === opt.key
            : value.selectedOptions.includes(opt.key);
          return (
            <label
              key={`${opt.key}-${optIdx}`}
              className={`flex min-h-10 w-full max-w-full min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border px-2.5 py-1.5 text-left transition sm:min-h-8 ${fontSizeClass} ${
                checked
                  ? "border-vibe-brand bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] font-semibold"
                  : optionCardBg
              } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input
                type="radio"
                className="mt-1 shrink-0"
                disabled={disabled}
                name={radioGroupName}
                checked={checked}
                onChange={() =>
                  onChange({
                    selectedOptions: [opt.key],
                    responseText: opt.key,
                  })
                }
              />
              {opt.key !== opt.label && (
                <span className="mt-0.5 shrink-0 font-mono text-xs font-bold text-vibe-brand">
                  {opt.key}.
                </span>
              )}
              <span className="min-w-0 flex-1 break-words">
                <MarkdownContent content={opt.label} inline />
              </span>
            </label>
          );
        })}
      </div>
    );
  }

  if (mode === "checkbox") {
    const targetCount =
      extractExpectedSelectionCount(question.prompt, groupInstructions) ??
      (questionSpan.spanCount >= 2 ? questionSpan.spanCount : null);
    const chosenCount = value.selectedOptions.length;
    const optionCardBg =
      surfaceVariant === "exam"
        ? "border-vibe-border bg-vibe-canvas hover:border-vibe-border-strong"
        : "border-vibe-border bg-vibe-surface hover:border-vibe-border-strong";

    return (
      <div className="min-w-0 space-y-1.5">
        {(targetCount !== null || chosenCount > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`font-tabular inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                targetCount !== null && chosenCount === targetCount
                  ? "border-vibe-brand/40 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] text-vibe-brand"
                  : "border-vibe-border bg-vibe-canvas text-vibe-sub"
              }`}
            >
              {targetCount !== null
                ? t.ielts.multiSelectTargetCount
                    .replace("{count}", String(chosenCount))
                    .replace("{target}", String(targetCount))
                : t.ielts.multiSelectedCount.replace("{count}", String(chosenCount))}
            </span>
          </div>
        )}
        <div className={surfaceVariant === "exam" ? "space-y-1" : "space-y-1.5"}>
          {effectiveOptions.map((opt, optIdx) => {
            const checked = value.selectedOptions.includes(opt.key);
            return (
              <label
                key={`${opt.key}-${optIdx}`}
                className={`flex min-h-10 w-full max-w-full min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border px-2.5 py-1.5 text-left transition sm:min-h-8 ${fontSizeClass} ${
                  checked
                    ? "border-vibe-brand bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] font-semibold"
                    : optionCardBg
                } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <input
                  type="checkbox"
                  className="mt-1 shrink-0"
                  disabled={disabled}
                  checked={checked}
                  onChange={() => {
                    const next = checked
                      ? value.selectedOptions.filter((k) => k !== opt.key)
                      : [...value.selectedOptions, opt.key];
                    onChange({
                      selectedOptions: next,
                      responseText: next.join(", "),
                    });
                  }}
                />
                {opt.key !== opt.label && (
                  <span className="mt-0.5 shrink-0 font-mono text-xs font-bold text-vibe-brand">
                    {opt.key}.
                  </span>
                )}
                <span className="min-w-0 flex-1 break-words">
                  <MarkdownContent content={opt.label} inline />
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <input
      type="text"
      disabled={disabled}
      spellCheck={!examStrictInput}
      autoCorrect={examStrictInput ? "off" : undefined}
      autoCapitalize={examStrictInput ? "off" : undefined}
      autoComplete="off"
      aria-label={inputAriaLabel}
      placeholder={placeholderText}
      value={value.responseText}
      onChange={(e) =>
        onChange({
          responseText: e.target.value,
          selectedOptions: [],
        })
      }
      onKeyDown={handleTextKeyDown}
      className={
        surfaceVariant === "exam"
          ? `vibe-input vibe-input-sm max-w-sm ${fontSizeClass}`
          : "vibe-input sm:max-w-md"
      }
    />
  );
}

interface SharedOptionBankBlockProps {
  block: Extract<QuestionBlock<ObjectiveQuestionItem>, { kind: "shared_bank" }>;
  answers: Record<string, ObjectiveAnswerValue>;
  onChangeAnswer: (
    questionId: string,
    patch: { responseText: string; selectedOptions: string[] },
  ) => void;
  getDisplayNumber: (q: ObjectiveQuestionItem, indexInGroup: number) => number;
  focusedQuestionId?: string | null;
  onFocusQuestion?: (questionId: string) => void;
  showFlag?: boolean;
  onToggleFlag?: (questionId: string) => void;
  showPoints?: boolean;
  resultByQuestionId?: Record<string, boolean> | null;
  fontSizeClass: string;
  metaFontSizeClass: string;
  surfaceVariant: "exam" | "exercise";
  disabled: boolean;
}

function SharedOptionBankBlock({
  block,
  answers,
  onChangeAnswer,
  getDisplayNumber,
  focusedQuestionId,
  onFocusQuestion,
  showFlag,
  onToggleFlag,
  showPoints,
  resultByQuestionId,
  fontSizeClass,
  metaFontSizeClass,
  surfaceVariant,
  disabled,
}: SharedOptionBankBlockProps) {
  const { t } = useLocale();
  const [armedOptionKey, setArmedOptionKey] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOverQuestionId, setDragOverQuestionId] = useState<string | null>(null);

  useEffect(() => {
    if (!armedOptionKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setArmedOptionKey(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [armedOptionKey]);

  const isWordBank = OPTIONAL_WORD_BANK_TYPES.has(block.questionType);

  const usageByOptionKey = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const item of block.questions) {
      const ans = answers[item.question.id];
      const rawKey = (ans?.selectedOptions?.[0] ?? ans?.responseText ?? "").trim();
      if (!rawKey) continue;
      const matched = findMatchingOption(rawKey, block.options, isWordBank);
      if (!matched) continue;
      const upper = matched.key.toUpperCase();
      const displayNum = getDisplayNumber(item.question, item.indexInGroup);
      const list = map.get(upper) ?? [];
      list.push(displayNum);
      map.set(upper, list);
    }
    return map;
  }, [block.questions, block.options, answers, isWordBank, getDisplayNumber]);

  const avgLabelLen = useMemo(() => {
    if (block.options.length === 0) return 0;
    const total = block.options.reduce((sum, o) => sum + o.label.length, 0);
    return total / block.options.length;
  }, [block.options]);
  const useCompactWrapLayout = block.isKeyOnlyBank || avgLabelLen <= 22;

  const firstDisplayNum = getDisplayNumber(
    block.questions[0].question,
    block.questions[0].indexInGroup,
  );
  const lastEntry = block.questions[block.questions.length - 1];
  const lastDisplayNum = getDisplayNumber(lastEntry.question, lastEntry.indexInGroup);

  function assignOptionToQuestion(questionId: string, rawKey: string) {
    if (disabled) return;
    const matched = findMatchingOption(rawKey, block.options, isWordBank);
    if (!matched) {
      setDragOverQuestionId(null);
      return;
    }
    onChangeAnswer(questionId, {
      selectedOptions: [matched.key],
      responseText: matched.key,
    });
    onFocusQuestion?.(questionId);
    setArmedOptionKey(null);
    setDraggingKey(null);
    setDragOverQuestionId(null);
  }

  const containerClass =
    surfaceVariant === "exam"
      ? "vibe-card min-w-0 max-w-full space-y-2.5 p-3"
      : "min-w-0 max-w-full space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:p-4";

  const bankSurfaceClass =
    surfaceVariant === "exam"
      ? "rounded-lg border border-vibe-border bg-vibe-canvas p-2.5"
      : "rounded-lg border border-vibe-border bg-vibe-surface p-3";

  return (
    <div className={containerClass}>
      {/* Shared Option / Word Bank rendered ONCE for the entire block */}
      <div className={bankSurfaceClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-vibe-brand">
              {isWordBank ? t.ielts.sharedWordBankTitle : t.ielts.sharedOptionBankTitle}
            </span>
            <span className="font-tabular rounded-md border border-vibe-border bg-vibe-surface px-1.5 py-0.5 text-[11px] font-semibold text-vibe-sub">
              {t.ielts.sharedBankQuestionRange
                .replace("{start}", String(firstDisplayNum))
                .replace("{end}", String(lastDisplayNum))}
            </span>
          </div>
          {block.allowReuseHint && (
            <span className="text-[11px] font-medium text-vibe-dim">
              {t.ielts.optionReuseAllowedHint}
            </span>
          )}
        </div>

        <p
          className={`mt-1 text-[11px] leading-snug ${
            armedOptionKey ? "font-semibold text-vibe-brand" : "text-vibe-dim"
          }`}
        >
          {armedOptionKey
            ? t.ielts.armedOptionHint.replace("{key}", armedOptionKey)
            : t.ielts.dragOrSelectHint}
        </p>

        <div
          className={
            useCompactWrapLayout
              ? "mt-2 flex min-w-0 flex-wrap gap-1.5"
              : "mt-2 grid min-w-0 gap-1.5 sm:grid-cols-2"
          }
        >
          {block.options.map((opt, optIdx) => {
            const upper = opt.key.toUpperCase();
            const usedNums = usageByOptionKey.get(upper) ?? [];
            const isUsed = usedNums.length > 0;
            const isArmed = armedOptionKey?.toUpperCase() === upper;
            return (
              <button
                key={`${opt.key}-${optIdx}`}
                type="button"
                disabled={disabled}
                draggable={!disabled}
                aria-pressed={isArmed}
                onClick={() => {
                  if (disabled) return;
                  setArmedOptionKey((prev) => (prev?.toUpperCase() === upper ? null : opt.key));
                }}
                onDragStart={(e) => {
                  if (disabled) return;
                  e.dataTransfer.setData("text/plain", opt.key);
                  e.dataTransfer.effectAllowed = "copyMove";
                  setDraggingKey(opt.key);
                  setArmedOptionKey(null);
                }}
                onDragEnd={() => {
                  setDraggingKey(null);
                  setDragOverQuestionId(null);
                }}
                className={`vibe-option-chip min-w-0 ${!useCompactWrapLayout ? "w-full" : ""} ${
                  isArmed
                    ? "vibe-option-chip-armed"
                    : isUsed && !block.allowReuseHint
                      ? "vibe-option-chip-used"
                      : ""
                }`}
              >
                {!block.isKeyOnlyBank && (
                  <GripVertical
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-vibe-dim"
                    aria-hidden="true"
                  />
                )}
                <span className="mt-0.5 shrink-0 font-mono text-xs font-extrabold text-vibe-brand">
                  {opt.key}
                </span>
                {!block.isKeyOnlyBank && (
                  <span className={`min-w-0 flex-1 break-words ${fontSizeClass}`}>
                    <MarkdownContent content={opt.label} inline />
                  </span>
                )}
                {isUsed && (
                  <span className="font-tabular ml-auto shrink-0 rounded border border-vibe-border bg-vibe-canvas px-1.5 py-0.5 text-[10px] font-bold text-vibe-sub">
                    {usedNums.length === 1
                      ? t.ielts.optionUsedInQ.replace("{num}", String(usedNums[0]))
                      : t.ielts.optionUsedCount.replace("{count}", String(usedNums.length))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Per-Question Drop-Slot + Dropdown Rows */}
      <div className="space-y-1.5">
        {block.questions.map(({ question: q, indexInGroup, inlineBlank }) => {
          const displayNum = getDisplayNumber(q, indexInGroup);
          const ans = answers[q.id] ?? { responseText: "", selectedOptions: [], flagged: false };
          const rawSelected = (ans.selectedOptions[0] ?? ans.responseText ?? "").trim();
          const matchedOpt = findMatchingOption(rawSelected, block.options, isWordBank);
          const selectedKey = matchedOpt?.key ?? "";
          const isFocusedRow = focusedQuestionId === q.id;
          const isDragOver = dragOverQuestionId === q.id;
          const isTargetActive = !disabled && (Boolean(armedOptionKey) || Boolean(draggingKey));
          const hasResult = resultByQuestionId != null && q.id in resultByQuestionId;
          const resultOk = hasResult ? resultByQuestionId[q.id] : false;

          const selectAriaLabel = `${t.ielts.questionUnit} ${displayNum}${
            q.prompt ? ` — ${stripMarkdownInline(q.prompt)}` : ""
          }`;

          const selectEl = (
            <div
              className={`vibe-drop-slot min-w-0 ${
                isDragOver
                  ? "vibe-drop-slot-over"
                  : isTargetActive
                    ? "vibe-drop-slot-active"
                    : ""
              } ${
                inlineBlank
                  ? block.isKeyOnlyBank
                    ? "inline-block w-24 align-baseline"
                    : "inline-block w-44 align-baseline sm:w-52"
                  : block.isKeyOnlyBank
                    ? "flex-1 sm:w-28 sm:flex-none"
                    : "flex-1 sm:w-60 sm:flex-none md:w-72"
              }`}
            >
              <select
                aria-label={selectAriaLabel}
                title={
                  matchedOpt
                    ? stripMarkdownInline(formatOptionDisplayLabel(matchedOpt, block.isKeyOnlyBank))
                    : undefined
                }
                disabled={disabled}
                value={selectedKey}
                onChange={(e) => {
                  const nextKey = e.target.value;
                  onChangeAnswer(q.id, {
                    selectedOptions: nextKey ? [nextKey] : [],
                    responseText: nextKey,
                  });
                }}
                className={`vibe-select vibe-select-sm ${
                  armedOptionKey && !disabled ? "pointer-events-none" : ""
                }`}
              >
                <option value="">{t.ielts.selectOptionPlaceholder}</option>
                {block.options.map((opt, idx) => {
                  const usedByOthers = (usageByOptionKey.get(opt.key.toUpperCase()) ?? []).filter(
                    (num) => num !== displayNum,
                  );
                  const baseLabel = stripMarkdownInline(
                    formatOptionDisplayLabel(opt, block.isKeyOnlyBank),
                  );
                  const optionLabel =
                    usedByOthers.length > 0 && !block.allowReuseHint
                      ? `${baseLabel} ${t.ielts.optionUsedInQuestions.replace(
                          "{questions}",
                          usedByOthers
                            .map((num) => formatQuestionNumberTag(num, t.ielts.questionNumberTag))
                            .join(", "),
                        )}`
                      : baseLabel;
                  return (
                    <option key={`${opt.key}-${idx}`} value={opt.key}>
                      {optionLabel}
                    </option>
                  );
                })}
              </select>
            </div>
          );

          const rowActions = (
            <div className="flex shrink-0 items-center gap-1">
              {!disabled &&
                (selectedKey ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChangeAnswer(q.id, { selectedOptions: [], responseText: "" });
                    }}
                    aria-label={t.ielts.clearSelectionLabel}
                    title={t.ielts.clearSelectionLabel}
                    className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <span
                    className="inline-block h-10 w-10 shrink-0 sm:h-[2.125rem] sm:w-[2.125rem]"
                    aria-hidden="true"
                  />
                ))}
              {showFlag && onToggleFlag && (
                <button
                  type="button"
                  aria-pressed={Boolean(ans.flagged)}
                  aria-label={ans.flagged ? t.ielts.flagged : t.ielts.flag}
                  title={ans.flagged ? t.ielts.flagged : t.ielts.flag}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFlag(q.id);
                  }}
                  className={
                    ans.flagged
                      ? "vibe-icon-btn vibe-icon-btn-sm border-amber-300 bg-amber-100 text-amber-800 hover:bg-amber-200 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950"
                      : "vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                  }
                >
                  <Flag className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );

          return (
            <div
              key={q.id}
              id={`q-${q.id}`}
              onClick={() => {
                onFocusQuestion?.(q.id);
                if (armedOptionKey && !disabled) {
                  assignOptionToQuestion(q.id, armedOptionKey);
                }
              }}
              onFocusCapture={() => onFocusQuestion?.(q.id)}
              onDragOver={(e) => {
                if (disabled) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
                if (dragOverQuestionId !== q.id) setDragOverQuestionId(q.id);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                if (dragOverQuestionId === q.id) setDragOverQuestionId(null);
              }}
              onDrop={(e) => {
                if (disabled) return;
                e.preventDefault();
                const droppedKey = e.dataTransfer.getData("text/plain") || draggingKey || "";
                if (droppedKey) {
                  assignOptionToQuestion(q.id, droppedKey);
                } else {
                  setDragOverQuestionId(null);
                }
              }}
              className={`min-w-0 max-w-full rounded-lg border px-2.5 py-2 transition ${
                surfaceVariant === "exam" ? "bg-vibe-surface" : "bg-vibe-surface"
              } ${
                isDragOver
                  ? "border-vibe-brand bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))]"
                  : isFocusedRow
                    ? "border-vibe-brand/50 ring-2 ring-vibe-brand/25"
                    : "border-vibe-border"
              } ${armedOptionKey && !disabled ? "cursor-pointer hover:border-vibe-brand" : ""}`}
            >
              {inlineBlank ? (
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span className="vibe-nav-active mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center whitespace-nowrap rounded px-1.5 font-mono font-tabular text-[11px] font-extrabold">
                      {displayNum}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className={`min-w-0 break-words leading-relaxed text-vibe-ink ${fontSizeClass}`}>
                        {inlineBlank.before && (
                          <MarkdownContent content={inlineBlank.before} inline className="font-semibold" />
                        )}
                        <span className="mx-1 inline-block align-baseline">{selectEl}</span>
                        {inlineBlank.after && (
                          <MarkdownContent content={inlineBlank.after} inline className="font-semibold" />
                        )}
                      </div>
                      {(showPoints || hasResult) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {showPoints && q.points != null && (
                            <span className={`font-tabular font-semibold text-vibe-dim ${metaFontSizeClass}`}>
                              {q.points}{" "}
                              {q.points === 1
                                ? t.exercises.pointUnitSingular
                                : t.exercises.pointsUnitShort}
                            </span>
                          )}
                          {hasResult &&
                            (resultOk ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" /> {t.reports.correct}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                                <XCircle className="h-3 w-3" /> {t.reports.incorrect}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                  {rowActions}
                </div>
              ) : (
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span className="vibe-nav-active mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center whitespace-nowrap rounded px-1.5 font-mono font-tabular text-[11px] font-extrabold">
                      {displayNum}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className={`min-w-0 break-words font-semibold text-vibe-ink ${fontSizeClass}`}>
                        <MarkdownContent content={q.prompt} inline />
                      </div>
                      {(showPoints || hasResult) && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-2">
                          {showPoints && q.points != null && (
                            <span className="font-tabular text-[11px] font-semibold text-vibe-dim">
                              {q.points}{" "}
                              {q.points === 1
                                ? t.exercises.pointUnitSingular
                                : t.exercises.pointsUnitShort}
                            </span>
                          )}
                          {hasResult &&
                            (resultOk ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" /> {t.reports.correct}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                                <XCircle className="h-3 w-3" /> {t.reports.incorrect}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex w-full min-w-0 shrink-0 items-center gap-1.5 sm:w-auto">
                    {selectEl}
                    {rowActions}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface ObjectiveQuestionGroupRendererProps {
  questions: ObjectiveQuestionItem[];
  answers: Record<string, ObjectiveAnswerValue>;
  onChangeAnswer: (
    questionId: string,
    patch: { responseText: string; selectedOptions: string[] },
  ) => void;
  groupInstructions?: string | null;
  groupPassageText?: string | null;
  getDisplayNumber?: (q: ObjectiveQuestionItem, indexInGroup: number) => number;
  focusedQuestionId?: string | null;
  onFocusQuestion?: (questionId: string) => void;
  showFlag?: boolean;
  onToggleFlag?: (questionId: string) => void;
  showPoints?: boolean;
  /** Only honored when surfaceVariant !== "exam" (CD-IELTS exam runner never shows per-question maxWords hints). */
  showMaxWordsHint?: boolean;
  resultByQuestionId?: Record<string, boolean> | null;
  fontSizeClass?: string;
  metaFontSizeClass?: string;
  surfaceVariant?: "exam" | "exercise";
  disabled?: boolean;
  examStrictInput?: boolean;
  renderCustomQuestion?: (
    q: ObjectiveQuestionItem,
    meta: { indexInGroup: number; displayNumber: number },
  ) => React.ReactNode;
}

/**
 * Shared CD-IELTS & Exercise question-group renderer used by both ExamRunnerClient
 * and ExerciseRunnerClient. Groups consecutive shared-bank matching / word-bank sets
 * into a single SharedOptionBankBlock while delegating essay/speaking/file-upload
 * questions cleanly via `renderCustomQuestion`.
 */
export function ObjectiveQuestionGroupRenderer({
  questions,
  answers,
  onChangeAnswer,
  groupInstructions,
  groupPassageText,
  getDisplayNumber,
  focusedQuestionId,
  onFocusQuestion,
  showFlag = false,
  onToggleFlag,
  showPoints = false,
  showMaxWordsHint = false,
  resultByQuestionId = null,
  fontSizeClass = "text-sm",
  metaFontSizeClass = "text-xs",
  surfaceVariant = "exam",
  disabled = false,
  examStrictInput = false,
  renderCustomQuestion,
}: ObjectiveQuestionGroupRendererProps) {
  const { t, locale } = useLocale();

  const fallbackSpans = useMemo(
    () => computeSequentialQuestionNumbers(questions),
    [questions],
  );

  const resolveDisplayNumber = useMemo(
    () =>
      getDisplayNumber ??
      ((q: ObjectiveQuestionItem, idx: number) =>
        q.questionNumber ?? fallbackSpans[idx]?.start ?? idx + 1),
    [getDisplayNumber, fallbackSpans],
  );

  const blocks = useMemo(
    () =>
      groupQuestionBlocks(questions, {
        instructions: groupInstructions,
        passageText: groupPassageText,
        mode: "runner",
      }),
    [questions, groupInstructions, groupPassageText],
  );

  // STRICT CD-IELTS rule: never display per-question maxWords hints or live word-limit warnings in IELTS exam runner.
  const allowMaxWordsBadge = surfaceVariant !== "exam" && showMaxWordsHint;

  return (
    <>
      {blocks.map((block) => {
        if (block.kind === "shared_bank") {
          return (
            <SharedOptionBankBlock
              key={block.blockKey}
              block={block}
              answers={answers}
              onChangeAnswer={onChangeAnswer}
              getDisplayNumber={resolveDisplayNumber}
              focusedQuestionId={focusedQuestionId}
              onFocusQuestion={onFocusQuestion}
              showFlag={showFlag}
              onToggleFlag={onToggleFlag}
              showPoints={showPoints}
              resultByQuestionId={resultByQuestionId}
              fontSizeClass={fontSizeClass}
              metaFontSizeClass={metaFontSizeClass}
              surfaceVariant={surfaceVariant}
              disabled={disabled}
            />
          );
        }

        const q = block.question;
        const displayNum = resolveDisplayNumber(q, block.indexInGroup);
        const span = getQuestionNumberSpan(
          { type: q.type, questionNumber: displayNum, points: q.points },
          displayNum,
        );

        if (
          block.interactionMode === "essay" ||
          block.interactionMode === "speaking_audio" ||
          block.interactionMode === "file_upload"
        ) {
          return (
            <Fragment key={block.blockKey}>
              {renderCustomQuestion?.(q, {
                indexInGroup: block.indexInGroup,
                displayNumber: displayNum,
              })}
            </Fragment>
          );
        }

        const ans = answers[q.id] ?? { responseText: "", selectedOptions: [], flagged: false };
        const isFocusedCard = focusedQuestionId === q.id;
        const hasResult = resultByQuestionId != null && q.id in resultByQuestionId;
        const resultOk = hasResult ? resultByQuestionId[q.id] : false;
        const usesInlinePrompt =
          block.inlineBlank !== null &&
          (block.interactionMode === "inline_gap" || block.interactionMode === "dropdown");
        const showWordLimit =
          allowMaxWordsBadge &&
          q.maxWords != null &&
          q.maxWords > 0 &&
          (block.interactionMode === "inline_gap" || block.interactionMode === "text_input");

        if (surfaceVariant === "exam") {
          return (
            <div
              key={block.blockKey}
              id={`q-${q.id}`}
              onClick={() => onFocusQuestion?.(q.id)}
              onFocusCapture={() => onFocusQuestion?.(q.id)}
              className={`vibe-card min-w-0 max-w-full p-3 transition ${
                isFocusedCard ? "border-vibe-brand/50 ring-2 ring-vibe-brand/25" : ""
              }`}
            >
              {usesInlinePrompt ? (
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span className="vibe-nav-active mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center whitespace-nowrap rounded px-1.5 font-mono font-tabular text-[11px] font-extrabold">
                      {span.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <ObjectiveQuestionInput
                        question={q}
                        displayNumber={displayNum}
                        value={ans}
                        onChange={(next) => onChangeAnswer(q.id, next)}
                        interactionMode={block.interactionMode}
                        inlineBlank={block.inlineBlank}
                        isKeyOnlyBank={block.isKeyOnlyBank}
                        groupInstructions={groupInstructions}
                        fontSizeClass={fontSizeClass}
                        metaFontSizeClass={metaFontSizeClass}
                        surfaceVariant="exam"
                        disabled={disabled}
                        examStrictInput={examStrictInput}
                      />
                    </div>
                  </div>
                  {showFlag && onToggleFlag && (
                    <button
                      type="button"
                      aria-pressed={Boolean(ans.flagged)}
                      aria-label={ans.flagged ? t.ielts.flagged : t.ielts.flag}
                      title={ans.flagged ? t.ielts.flagged : t.ielts.flag}
                      onClick={() => onToggleFlag(q.id)}
                      className={`inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold sm:min-h-[26px] ${
                        ans.flagged
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                          : "text-vibe-dim hover:bg-vibe-muted"
                      }`}
                    >
                      <Flag className="h-3 w-3" />
                      <span className="hidden sm:inline">
                        {ans.flagged ? t.ielts.flagged : t.ielts.flag}
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <span className="vibe-nav-active mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center whitespace-nowrap rounded px-1.5 font-mono font-tabular text-[11px] font-extrabold">
                        {span.label}
                      </span>
                      <div
                        className={`min-w-0 flex-1 break-words font-semibold text-vibe-ink ${fontSizeClass}`}
                      >
                        <MarkdownContent content={q.prompt} inline />
                      </div>
                    </div>
                    {showFlag && onToggleFlag && (
                      <button
                        type="button"
                        aria-pressed={Boolean(ans.flagged)}
                        aria-label={ans.flagged ? t.ielts.flagged : t.ielts.flag}
                        title={ans.flagged ? t.ielts.flagged : t.ielts.flag}
                        onClick={() => onToggleFlag(q.id)}
                        className={`inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold sm:min-h-[26px] ${
                          ans.flagged
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            : "text-vibe-dim hover:bg-vibe-muted"
                        }`}
                      >
                        <Flag className="h-3 w-3" />
                        <span className="hidden sm:inline">
                          {ans.flagged ? t.ielts.flagged : t.ielts.flag}
                        </span>
                      </button>
                    )}
                  </div>
                  <ObjectiveQuestionInput
                    question={q}
                    displayNumber={displayNum}
                    value={ans}
                    onChange={(next) => onChangeAnswer(q.id, next)}
                    interactionMode={block.interactionMode}
                    inlineBlank={block.inlineBlank}
                    isKeyOnlyBank={block.isKeyOnlyBank}
                    groupInstructions={groupInstructions}
                    fontSizeClass={fontSizeClass}
                    metaFontSizeClass={metaFontSizeClass}
                    surfaceVariant="exam"
                    disabled={disabled}
                    examStrictInput={examStrictInput}
                  />
                </>
              )}
            </div>
          );
        }

        // Exercise surface variant
        return (
          <div
            key={block.blockKey}
            id={`q-${q.id}`}
            onClick={() => onFocusQuestion?.(q.id)}
            onFocusCapture={() => onFocusQuestion?.(q.id)}
            className="min-w-0 max-w-full rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:p-4"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-tabular text-xs font-bold text-vibe-brand">
                  <span>{formatQuestionNumberTag(span.label, t.ielts.questionNumberTag)}</span>
                  {showPoints && q.points != null && (
                    <>
                      {" "}
                      · {q.points}{" "}
                      {q.points === 1
                        ? t.exercises.pointUnitSingular
                        : t.exercises.pointsUnitShort}
                    </>
                  )}
                </span>
                {hasResult &&
                  (resultOk ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> {t.reports.correct}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                      <XCircle className="h-3 w-3" /> {t.reports.incorrect}
                    </span>
                  ))}
              </div>
              {showWordLimit && q.maxWords != null && (
                <span className="font-tabular text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                  {t.exercises.maxWordsHint} {q.maxWords}{" "}
                  {pickCountUnit(
                    q.maxWords,
                    t.exercises.wordUnitSingular,
                    t.exercises.wordsUnit,
                    locale,
                  )}
                </span>
              )}
            </div>

            {!usesInlinePrompt && (
              <div className="mb-3 break-words text-sm font-semibold text-vibe-ink">
                <MarkdownContent content={q.prompt} inline />
              </div>
            )}

            <ObjectiveQuestionInput
              question={q}
              displayNumber={displayNum}
              value={ans}
              onChange={(next) => onChangeAnswer(q.id, next)}
              interactionMode={block.interactionMode}
              inlineBlank={block.inlineBlank}
              isKeyOnlyBank={block.isKeyOnlyBank}
              groupInstructions={groupInstructions}
              fontSizeClass={fontSizeClass}
              metaFontSizeClass={metaFontSizeClass}
              surfaceVariant="exercise"
              disabled={disabled}
              examStrictInput={false}
            />
          </div>
        );
      })}
    </>
  );
}
