"use client";

import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import {
  OBJECTIVE_Q_TYPES,
  TEXT_COMPLETION_TYPES,
} from "@/lib/ielts/builder-readiness";

const FIELD_LABEL_CLS = "mb-1.5 block text-xs font-semibold text-vibe-sub";
const INPUT_CLS = "vibe-input";
const TEXTAREA_CLS = "vibe-textarea";
const SELECT_CLS = "vibe-select font-medium";

export function IeltsBulkPasteModal({
  open,
  groupTitle,
  bulkType,
  bulkMaxWords,
  bulkQuestionsText,
  bulkAnswersText,
  questionCount,
  matchedAnswers,
  qTypeLabels,
  onChangeType,
  onChangeMaxWords,
  onChangeQuestionsText,
  onChangeAnswersText,
  onClose,
  onApply,
}: {
  open: boolean;
  groupTitle: string;
  bulkType: string;
  bulkMaxWords: string;
  bulkQuestionsText: string;
  bulkAnswersText: string;
  questionCount: number;
  matchedAnswers: number;
  qTypeLabels: Record<string, string>;
  onChangeType: (nextType: string) => void;
  onChangeMaxWords: (val: string) => void;
  onChangeQuestionsText: (val: string) => void;
  onChangeAnswersText: (val: string) => void;
  onClose: () => void;
  onApply: (modeType: "append" | "replace") => void;
}) {
  const { t, locale } = useLocale();
  const showMaxWords = TEXT_COMPLETION_TYPES.has(bulkType);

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
              }}
              className={SELECT_CLS}
            >
              {OBJECTIVE_Q_TYPES.map((qt) => (
                <option key={qt} value={qt}>
                  {qTypeLabels[qt] ?? qt}
                </option>
              ))}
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
              placeholder={
                "1. First statement...\n2. Second statement...\n3. Third statement..."
              }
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
              placeholder={"1. TRUE\n2. FALSE\n3. solar panels | panels"}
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
