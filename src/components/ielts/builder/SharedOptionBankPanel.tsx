"use client";

import { memo, useMemo, useState } from "react";
import { ArrowRightLeft, ClipboardPaste, Layers, Plus, Trash2 } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { IELTS_BUILDER_LIMITS } from "@/lib/ielts/builder-readiness";
import {
  OPTIONAL_WORD_BANK_TYPES,
  resolveQuestionInteraction,
  type QuestionInteractionLike,
} from "@/lib/ielts/question-interaction";
import { parseOptionBankText } from "@/lib/ielts/test-importer";

const ICON_BTN_DANGER_CLS = "vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger";

const CHOICE_GROUP_TYPES = new Set(["SINGLE_CHOICE", "MULTIPLE_CHOICE"]);
const VERDICT_GROUP_TYPES = new Set(["TRUE_FALSE_NOT_GIVEN", "YES_NO_NOT_GIVEN"]);
const MATCHING_GROUP_TYPES = new Set(["MATCHING_HEADINGS", "MATCHING_INFO"]);
const COMPLETION_GROUP_TYPES = new Set([
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
]);
const MANUAL_GROUP_TYPES = new Set(["FREE_WRITING", "SPEAKING_AUDIO", "FILE_UPLOAD"]);

export interface QuestionTypeGroupLabels {
  choice: string;
  verdict: string;
  matching: string;
  completion: string;
  manual?: string;
}

export function QuestionTypeOptGroups({
  allowedTypes,
  qTypeLabels,
  groupLabels,
}: {
  allowedTypes: readonly string[];
  qTypeLabels: Record<string, string>;
  groupLabels: QuestionTypeGroupLabels;
}) {
  if (allowedTypes.length <= 2) {
    return (
      <>
        {allowedTypes.map((qType) => (
          <option key={qType} value={qType}>
            {qTypeLabels[qType] ?? qType.replace(/_/g, " ")}
          </option>
        ))}
      </>
    );
  }

  const choiceTypes = allowedTypes.filter((qt) => CHOICE_GROUP_TYPES.has(qt));
  const verdictTypes = allowedTypes.filter((qt) => VERDICT_GROUP_TYPES.has(qt));
  const matchingTypes = allowedTypes.filter((qt) => MATCHING_GROUP_TYPES.has(qt));
  const completionTypes = allowedTypes.filter((qt) => COMPLETION_GROUP_TYPES.has(qt));
  const manualTypes = allowedTypes.filter((qt) => MANUAL_GROUP_TYPES.has(qt));
  const otherTypes = allowedTypes.filter(
    (qt) =>
      !CHOICE_GROUP_TYPES.has(qt) &&
      !VERDICT_GROUP_TYPES.has(qt) &&
      !MATCHING_GROUP_TYPES.has(qt) &&
      !COMPLETION_GROUP_TYPES.has(qt) &&
      !MANUAL_GROUP_TYPES.has(qt),
  );

  const renderOpts = (types: string[]) =>
    types.map((qt) => (
      <option key={qt} value={qt}>
        {qTypeLabels[qt] ?? qt.replace(/_/g, " ")}
      </option>
    ));

  return (
    <>
      {choiceTypes.length > 0 && (
        <optgroup label={groupLabels.choice}>{renderOpts(choiceTypes)}</optgroup>
      )}
      {verdictTypes.length > 0 && (
        <optgroup label={groupLabels.verdict}>{renderOpts(verdictTypes)}</optgroup>
      )}
      {matchingTypes.length > 0 && (
        <optgroup label={groupLabels.matching}>{renderOpts(matchingTypes)}</optgroup>
      )}
      {completionTypes.length > 0 && (
        <optgroup label={groupLabels.completion}>{renderOpts(completionTypes)}</optgroup>
      )}
      {manualTypes.length > 0 &&
        (groupLabels.manual ? (
          <optgroup label={groupLabels.manual}>{renderOpts(manualTypes)}</optgroup>
        ) : (
          renderOpts(manualTypes)
        ))}
      {otherTypes.length > 0 && renderOpts(otherTypes)}
    </>
  );
}

export interface InteractionBadgeLabels {
  interactionRadio: string;
  interactionCheckboxes: string;
  interactionVerdictBar: string;
  interactionDropdownDrag: string;
  interactionDropdown: string;
  interactionWordBank: string;
  interactionInlineBlank: string;
  interactionTextAnswer: string;
}

export function getBuilderInteractionBadgeLabel(
  question: QuestionInteractionLike,
  inSharedBank: boolean,
  labels: InteractionBadgeLabels,
): string | null {
  if (OPTIONAL_WORD_BANK_TYPES.has(question.type) && question.options.length > 0) {
    return labels.interactionWordBank;
  }
  const mode = resolveQuestionInteraction(question, { inSharedBank });
  switch (mode) {
    case "shared_bank_matching":
      return OPTIONAL_WORD_BANK_TYPES.has(question.type)
        ? labels.interactionWordBank
        : labels.interactionDropdownDrag;
    case "dropdown":
      return OPTIONAL_WORD_BANK_TYPES.has(question.type)
        ? labels.interactionWordBank
        : labels.interactionDropdown;
    case "radio":
      return labels.interactionRadio;
    case "checkbox":
      return labels.interactionCheckboxes;
    case "verdict_pills":
      return labels.interactionVerdictBar;
    case "inline_gap":
      return labels.interactionInlineBlank;
    case "text_input":
      return labels.interactionTextAnswer;
    default:
      return null;
  }
}

export interface SharedOptionBankPanelProps {
  questionType: string;
  isLegacySingleChoiceBank: boolean;
  startNumber: number;
  endNumber: number;
  options: Array<{ _uid: string; key: string; label: string }>;
  maxOptions?: number;
  onRenameKey: (optionIndex: number, oldKey: string, newKey: string) => void;
  onChangeLabel: (optionIndex: number, nextLabel: string) => void;
  onAddOption: () => void;
  onRemoveOption: (optionIndex: number) => void;
  onReplaceOptions: (nextOptions: Array<{ key: string; label: string }>) => void;
  onConvertToMatching?: () => void;
  onRemoveWordBank?: () => void;
}

export const SharedOptionBankPanel = memo(function SharedOptionBankPanel({
  questionType,
  isLegacySingleChoiceBank,
  startNumber,
  endNumber,
  options,
  maxOptions = IELTS_BUILDER_LIMITS.maxOptionsPerQuestion,
  onRenameKey,
  onChangeLabel,
  onAddOption,
  onRemoveOption,
  onReplaceOptions,
  onConvertToMatching,
  onRemoveWordBank,
}: SharedOptionBankPanelProps) {
  const { t } = useLocale();
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pendingKeys, setPendingKeys] = useState<Record<string, string>>({});
  const [pendingEmptyLabels, setPendingEmptyLabels] = useState<Record<string, string>>({});

  const parsedPasteOptions = useMemo(
    () => (pasteOpen && pasteText.trim() ? parseOptionBankText(pasteText, questionType) : []),
    [pasteOpen, pasteText, questionType],
  );

  const isWordBank = OPTIONAL_WORD_BANK_TYPES.has(questionType);
  const rangeLabel = t.ielts.sharedBankQuestionRange
    .replace("{start}", String(startNumber))
    .replace("{end}", String(endNumber));

  return (
    <div className="space-y-2.5 rounded-xl border border-vibe-border bg-vibe-surface p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Layers className="h-4 w-4 shrink-0 text-vibe-brand" />
          <span className="text-xs font-bold text-vibe-ink">
            {isWordBank ? t.ielts.sharedWordBankTitle : t.ielts.sharedBankBuilderTitle}
          </span>
          <span className="rounded-full border border-vibe-border bg-vibe-canvas px-2 py-0.5 font-tabular text-[11px] font-semibold text-vibe-sub">
            {rangeLabel}
          </span>
          <span className="rounded-full border border-vibe-border bg-vibe-canvas px-2 py-0.5 font-mono font-tabular text-[11px] font-semibold text-vibe-sub">
            {options.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isLegacySingleChoiceBank && onConvertToMatching && (
            <button
              type="button"
              onClick={onConvertToMatching}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>{t.ielts.convertToMatchingBtn}</span>
            </button>
          )}
          {isWordBank && onRemoveWordBank && (
            <button
              type="button"
              onClick={onRemoveWordBank}
              className="vibe-btn-ghost vibe-btn-sm"
            >
              <span>{t.ielts.removeWordBankBtn}</span>
            </button>
          )}
          <button
            type="button"
            aria-expanded={pasteOpen}
            onClick={() => setPasteOpen((prev) => !prev)}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span>{t.ielts.pasteOptionsBtn}</span>
          </button>
          <button
            type="button"
            disabled={options.length >= maxOptions}
            onClick={onAddOption}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t.ielts.addOptionBtn}</span>
          </button>
        </div>
      </div>

      <p className="text-xs text-vibe-sub">{t.ielts.sharedBankBuilderHint}</p>

      {pasteOpen && (
        <div className="space-y-2 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
          <textarea
            rows={4}
            aria-label={t.ielts.pasteOptionsBtn}
            placeholder={t.ielts.pasteOptionsPh}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            className="vibe-textarea font-mono text-xs"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setPasteOpen(false);
                setPasteText("");
              }}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={parsedPasteOptions.length < 2}
              onClick={() => {
                if (parsedPasteOptions.length < 2) return;
                onReplaceOptions(parsedPasteOptions.slice(0, maxOptions));
                setPendingKeys({});
                setPendingEmptyLabels({});
                setPasteOpen(false);
                setPasteText("");
              }}
              className="vibe-btn-primary vibe-btn-sm"
            >
              {t.ielts.applyPastedOptionsBtn}
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((opt, oi) => {
          const hasPendingKey = Object.prototype.hasOwnProperty.call(pendingKeys, opt._uid);
          const displayKey = hasPendingKey ? pendingKeys[opt._uid] : opt.key;
          const hasPendingLabel = Object.prototype.hasOwnProperty.call(
            pendingEmptyLabels,
            opt._uid,
          );
          const displayLabel = hasPendingLabel ? pendingEmptyLabels[opt._uid] : opt.label;

          return (
            <div key={opt._uid} className="flex min-w-0 items-center gap-2">
              <input
                type="text"
                maxLength={IELTS_BUILDER_LIMITS.optionKeyMax}
                aria-label={`${t.ielts.optionsLabel} ${oi + 1}`}
                value={displayKey}
                onChange={(e) => {
                  const raw = e.target.value;
                  const trimmed = raw.trim();
                  const collides =
                    trimmed.length > 0 &&
                    options.some(
                      (other, idx) =>
                        idx !== oi && other.key.trim().toLowerCase() === trimmed.toLowerCase(),
                    );
                  if (!trimmed || collides) {
                    setPendingKeys((prev) => ({ ...prev, [opt._uid]: raw }));
                    return;
                  }
                  if (hasPendingKey) {
                    setPendingKeys((prev) => {
                      const next = { ...prev };
                      delete next[opt._uid];
                      return next;
                    });
                  }
                  onRenameKey(oi, opt.key, raw);
                }}
                onBlur={() => {
                  if (!hasPendingKey) return;
                  setPendingKeys((prev) => {
                    const next = { ...prev };
                    delete next[opt._uid];
                    return next;
                  });
                }}
                className={`vibe-input vibe-input-sm w-14 shrink-0 text-center font-mono font-bold ${
                  hasPendingKey ? "border-amber-400 dark:border-amber-600" : ""
                }`}
              />
              <input
                type="text"
                maxLength={IELTS_BUILDER_LIMITS.optionLabelMax}
                aria-label={t.ielts.optionLabelPh}
                placeholder={t.ielts.optionLabelPh}
                value={displayLabel}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (isLegacySingleChoiceBank && !raw.trim()) {
                    setPendingEmptyLabels((prev) => ({ ...prev, [opt._uid]: raw }));
                    return;
                  }
                  if (hasPendingLabel) {
                    setPendingEmptyLabels((prev) => {
                      const next = { ...prev };
                      delete next[opt._uid];
                      return next;
                    });
                  }
                  onChangeLabel(oi, raw);
                }}
                onBlur={() => {
                  if (!hasPendingLabel) return;
                  const val = pendingEmptyLabels[opt._uid];
                  setPendingEmptyLabels((prev) => {
                    const next = { ...prev };
                    delete next[opt._uid];
                    return next;
                  });
                  onChangeLabel(oi, val);
                }}
                className="vibe-input vibe-input-sm min-w-0 flex-1"
              />
              {options.length > 2 && (
                <button
                  type="button"
                  aria-label={t.common.delete}
                  title={t.common.delete}
                  onClick={() => {
                    if (hasPendingKey) {
                      setPendingKeys((prev) => {
                        const next = { ...prev };
                        delete next[opt._uid];
                        return next;
                      });
                    }
                    if (hasPendingLabel) {
                      setPendingEmptyLabels((prev) => {
                        const next = { ...prev };
                        delete next[opt._uid];
                        return next;
                      });
                    }
                    onRemoveOption(oi);
                  }}
                  className={ICON_BTN_DANGER_CLS}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});
