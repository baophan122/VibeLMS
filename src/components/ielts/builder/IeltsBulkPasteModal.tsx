"use client";

import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import {
  MATCHING_OPTION_TYPES,
  OBJECTIVE_Q_TYPES,
  OPTIONAL_WORD_BANK_TYPES,
  TEXT_COMPLETION_TYPES,
} from "@/lib/ielts/builder-readiness";
import { QuestionTypeOptGroups } from "@/components/ielts/builder/SharedOptionBankPanel";

const FIELD_LABEL_CLS = "mb-1.5 block text-xs font-semibold text-vibe-sub";
const INPUT_CLS = "vibe-input";
const TEXTAREA_CLS = "vibe-textarea";
const SELECT_CLS = "vibe-select font-medium";

function getBulkPlaceholders(bulkType: string, usesSharedBank: boolean): {
  questions: string;
  answers: string;
  sharedOptions: string | null;
} {
  if (bulkType === "MATCHING_HEADINGS") {
    return {
      sharedOptions: "i. Early trade routes\nii. Urban expansion\niii. Coastal defence",
      questions: "1. Paragraph A\n2. Paragraph B\n3. Paragraph C",
      answers: "1. ii\n2. i\n3. iii",
    };
  }
  if (bulkType === "MATCHING_INFO" || usesSharedBank) {
    return {
      sharedOptions: null,
      questions: "25. the cycle helmet\n26. the padded shorts\n27. the water bottle",
      answers: "25. C\n26. A\n27. F",
    };
  }
  if (bulkType === "YES_NO_NOT_GIVEN") {
    return {
      sharedOptions: null,
      questions: "1. First claim...\n2. Second claim...\n3. Third claim...",
      answers: "1. YES\n2. NO\n3. NOT GIVEN",
    };
  }
  if (bulkType === "TRUE_FALSE_NOT_GIVEN") {
    return {
      sharedOptions: null,
      questions: "1. First statement...\n2. Second statement...\n3. Third statement...",
      answers: "1. TRUE\n2. FALSE\n3. NOT GIVEN",
    };
  }
  if (bulkType === "SINGLE_CHOICE" || bulkType === "MULTIPLE_CHOICE") {
    return {
      sharedOptions: null,
      questions: "1. Which factor mattered most?\nA. Cost\nB. Speed\nC. Safety",
      answers: bulkType === "MULTIPLE_CHOICE" ? "1. A | C\n2. B | D" : "1. B\n2. A",
    };
  }
  return {
    sharedOptions: null,
    questions: "1. The museum opened in ___.\n2. Visitors receive a free ___.",
    answers: "1. 1924\n2. map | guidebook",
  };
}

export function IeltsBulkPasteModal({
  open,
  groupTitle,
  bulkType,
  bulkMaxWords,
  includeSharedBank,
  sharedOptionsText,
  sharedOptionCount,
  bulkQuestionsText,
  bulkAnswersText,
  questionCount,
  matchedAnswers,
  qTypeLabels,
  onChangeType,
  onChangeMaxWords,
  onChangeIncludeSharedBank,
  onChangeSharedOptionsText,
  onChangeQuestionsText,
  onChangeAnswersText,
  onClose,
  onApply,
}: {
  open: boolean;
  groupTitle: string;
  bulkType: string;
  bulkMaxWords: string;
  includeSharedBank: boolean;
  sharedOptionsText: string;
  sharedOptionCount: number;
  bulkQuestionsText: string;
  bulkAnswersText: string;
  questionCount: number;
  matchedAnswers: number;
  qTypeLabels: Record<string, string>;
  onChangeType: (nextType: string) => void;
  onChangeMaxWords: (val: string) => void;
  onChangeIncludeSharedBank: (checked: boolean) => void;
  onChangeSharedOptionsText: (val: string) => void;
  onChangeQuestionsText: (val: string) => void;
  onChangeAnswersText: (val: string) => void;
  onClose: () => void;
  onApply: (modeType: "append" | "replace") => void;
}) {
  const { t, locale } = useLocale();
  const isMatching = MATCHING_OPTION_TYPES.has(bulkType);
  const isOptionalWordBank = OPTIONAL_WORD_BANK_TYPES.has(bulkType);
  const showSharedBankArea = isMatching || (isOptionalWordBank && includeSharedBank);
  const showMaxWords = TEXT_COMPLETION_TYPES.has(bulkType) && !showSharedBankArea;
  const placeholders = getBulkPlaceholders(bulkType, showSharedBankArea);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.ielts.bulkPasteModalTitle}
      subtitle={groupTitle}
    >
      <div className="space-y-4">
        <div
          className={`grid items-end gap-3 [&>*]:min-w-0 ${
            showMaxWords ? "sm:grid-cols-3" : "sm:grid-cols-1"
          }`}
        >
          <div className={showMaxWords ? "sm:col-span-2" : ""}>
            <label htmlFor="ielts-bulk-type" className={FIELD_LABEL_CLS}>
              {t.ielts.bulkDefaultTypeLabel}
            </label>
            <select
              id="ielts-bulk-type"
              value={bulkType}
              onChange={(e) => {
                const nextType = e.target.value;
                onChangeType(nextType);
                if (!TEXT_COMPLETION_TYPES.has(nextType)) {
                  onChangeMaxWords("");
                }
                if (!OPTIONAL_WORD_BANK_TYPES.has(nextType)) {
                  onChangeIncludeSharedBank(false);
                }
              }}
              className={SELECT_CLS}
            >
              <QuestionTypeOptGroups
                allowedTypes={OBJECTIVE_Q_TYPES}
                qTypeLabels={qTypeLabels}
                groupLabels={{
                  choice: t.ielts.qGroupChoice,
                  verdict: t.ielts.qGroupVerdict,
                  matching: t.ielts.qGroupMatching,
                  completion: t.ielts.qGroupCompletion,
                }}
              />
            </select>
          </div>
          {showMaxWords && (
            <div>
              <label htmlFor="ielts-bulk-max-words" className={FIELD_LABEL_CLS}>
                {t.ielts.maxWordsLabel}
              </label>
              <input
                id="ielts-bulk-max-words"
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                placeholder="2"
                value={bulkMaxWords}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === "") {
                    onChangeMaxWords("");
                    return;
                  }
                  const n = Math.min(10, Math.max(1, Math.round(Number(raw) || 1)));
                  onChangeMaxWords(String(n));
                }}
                className={`${INPUT_CLS} font-tabular`}
              />
            </div>
          )}
        </div>

        {isOptionalWordBank && (
          <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-medium text-vibe-ink sm:min-h-0">
            <input
              type="checkbox"
              checked={includeSharedBank}
              onChange={(e) => {
                const checked = e.target.checked;
                onChangeIncludeSharedBank(checked);
                if (checked) {
                  onChangeMaxWords("");
                }
              }}
              className="h-3.5 w-3.5 rounded border-vibe-border accent-[var(--vibe-primary)]"
            />
            <span>{t.ielts.includeSharedBankLabel}</span>
          </label>
        )}

        {showSharedBankArea && (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="ielts-bulk-shared-options"
                className="text-xs font-semibold text-vibe-sub"
              >
                {isOptionalWordBank ? t.ielts.sharedWordBankTitle : t.ielts.sharedBankBuilderTitle}
              </label>
              {sharedOptionCount > 0 && (
                <span className="rounded-full border border-vibe-border bg-vibe-canvas px-2 py-0.5 font-mono font-tabular text-[11px] font-semibold text-vibe-sub">
                  {sharedOptionCount}
                </span>
              )}
            </div>
            <textarea
              id="ielts-bulk-shared-options"
              rows={4}
              value={sharedOptionsText}
              onChange={(e) => onChangeSharedOptionsText(e.target.value)}
              placeholder={placeholders.sharedOptions ?? t.ielts.pasteOptionsPh}
              className={`${TEXTAREA_CLS} font-mono text-xs`}
            />
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
          <div>
            <label htmlFor="ielts-bulk-questions" className={FIELD_LABEL_CLS}>
              {t.ielts.bulkQuestionsLabel}
            </label>
            <textarea
              id="ielts-bulk-questions"
              rows={8}
              value={bulkQuestionsText}
              onChange={(e) => onChangeQuestionsText(e.target.value)}
              placeholder={placeholders.questions}
              className={TEXTAREA_CLS}
            />
          </div>
          <div>
            <label htmlFor="ielts-bulk-answers" className={FIELD_LABEL_CLS}>
              {t.ielts.bulkAnswerKeyLabel}
            </label>
            <textarea
              id="ielts-bulk-answers"
              rows={8}
              value={bulkAnswersText}
              onChange={(e) => onChangeAnswersText(e.target.value)}
              placeholder={placeholders.answers}
              className={TEXTAREA_CLS}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
          <span className="text-xs font-semibold text-vibe-sub">
            {questionCount > 0 ? (
              <span className="font-tabular text-emerald-700 dark:text-emerald-400">
                {questionCount}{" "}
                {pickCountUnit(
                  questionCount,
                  t.ielts.itemUnitSingular,
                  t.ielts.itemsUnit,
                  locale,
                )}{" "}
                · {matchedAnswers} {t.ielts.answersMatchedLabel}
              </span>
            ) : (
              t.ielts.bulkPasteHint
            )}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onClose} className="vibe-btn-secondary">
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={questionCount === 0}
              onClick={() => onApply("replace")}
              className="vibe-btn-secondary"
            >
              {t.ielts.replaceGroupBtn}
            </button>
            <button
              type="button"
              disabled={questionCount === 0}
              onClick={() => onApply("append")}
              className="vibe-btn-primary"
            >
              {t.ielts.appendQuestionsBtn}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
