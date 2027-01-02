"use client";

import { memo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Layers, Plus, Trash2 } from "lucide-react";
import type { IeltsSkillKey } from "@/lib/ielts/builder-types";
import {
  normalizeTfYnKey,
  parseSelectedOptionKeys,
  toggleMultiChoiceKey,
} from "@/lib/ielts/answer-key-ui";
import {
  EDITABLE_OPTION_TYPES,
  IELTS_BUILDER_LIMITS,
  MATCHING_OPTION_TYPES,
  TEXT_COMPLETION_TYPES,
  getNextOptionKey,
  isQuestionAnswerKeyValidForOptions,
  pruneAnswerOnOptionDelete,
  syncAnswersOnOptionKeyRename,
  transitionQuestionType,
  type InternalQuestion,
} from "@/lib/ielts/builder-readiness";

const FIELD_LABEL_CLS = "mb-1.5 block text-xs font-semibold text-vibe-sub";
const INPUT_CLS = "vibe-input";
const SELECT_CLS = "vibe-select font-medium";
const ICON_BTN_CLS = "vibe-icon-btn vibe-icon-btn-sm";
const ICON_BTN_DANGER_CLS = "vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger";

export interface QuestionCardLabels {
  questionUnit: string;
  questionTypeAriaLabel: string;
  duplicateQuestionLabel: string;
  moveUpLabel: string;
  moveDownLabel: string;
  removeQuestionLabel: string;
  questionPromptLabel: string;
  questionPromptPh: string;
  optionsLabel: string;
  addOptionBtn: string;
  optionLabelPh: string;
  deleteLabel: string;
  acceptedAnswersLabel: string;
  answerKeySingleLabel: string;
  answersPipePh: string;
  answerKeySelectPh: string;
  answerKeyMultiHint: string;
  answerKeyNoOptions: string;
  maxWordsLabel: string;
  questionPointsLabel: string;
  applyOptionsToGroupBtn: string;
  explanationLabel: string;
  explanationPh: string;
  addExplanationBtn: string;
}

export const IeltsQuestionCard = memo(function IeltsQuestionCard({
  sectionSkill,
  groupUid,
  question: q,
  questionIndex: qi,
  totalInGroup,
  isObjectiveSkill,
  allowedTypes,
  qTypeLabels,
  labels,
  onUpdateQuestion,
  onBlurQuestionNumber,
  onDuplicateQuestion,
  onMoveQuestion,
  onRemoveQuestion,
  onApplyOptionsToGroup,
  onCreateOptionUid,
}: {
  sectionSkill: IeltsSkillKey;
  groupUid: string;
  question: InternalQuestion;
  questionIndex: number;
  totalInGroup: number;
  isObjectiveSkill: boolean;
  allowedTypes: readonly string[];
  qTypeLabels: Record<string, string>;
  labels: QuestionCardLabels;
  onUpdateQuestion: (
    skill: IeltsSkillKey,
    groupUid: string,
    questionUid: string,
    updater: (qq: InternalQuestion) => InternalQuestion,
  ) => void;
  onBlurQuestionNumber: (skill: IeltsSkillKey, groupUid: string, questionUid: string) => void;
  onDuplicateQuestion: (skill: IeltsSkillKey, groupUid: string, questionUid: string) => void;
  onMoveQuestion: (
    skill: IeltsSkillKey,
    groupUid: string,
    questionUid: string,
    dir: -1 | 1,
  ) => void;
  onRemoveQuestion: (skill: IeltsSkillKey, groupUid: string, questionUid: string) => void;
  onApplyOptionsToGroup?: (
    skill: IeltsSkillKey,
    groupUid: string,
    sourceOptions: Array<{ key: string; label: string }>,
  ) => void;
  onCreateOptionUid: () => string;
}) {
  const qUid = q._uid;
  const [explanationExpanded, setExplanationExpanded] = useState(false);
  const showExplanationField = explanationExpanded || q.explanation.trim().length > 0;
  const isCompletion = TEXT_COMPLETION_TYPES.has(q.type);
  const isMatching = MATCHING_OPTION_TYPES.has(q.type);
  const hasAnswerKey = isObjectiveSkill
    ? isQuestionAnswerKeyValidForOptions(q.type, q.acceptedAnswersText, q.options)
    : true;
  const filledOptionCount = q.options.filter((o) => o.key.trim() && o.label.trim()).length;

  return (
    <div className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-4">
      {/* Question Row 1: Number + Type + Reorder/Duplicate/Delete */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-vibe-dim">#</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={IELTS_BUILDER_LIMITS.maxQuestionNumber}
              aria-label={`${labels.questionUnit} ${qi + 1}`}
              className="vibe-input vibe-input-sm w-16 text-center font-mono font-tabular font-bold"
              value={q.questionNumber === 0 ? "" : q.questionNumber}
              onChange={(e) => {
                const raw = e.target.value;
                const val =
                  raw === ""
                    ? 0
                    : Math.min(
                        IELTS_BUILDER_LIMITS.maxQuestionNumber,
                        Math.max(1, Math.round(Number(raw) || 0)),
                      );
                onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                  ...qq,
                  questionNumber: val,
                }));
              }}
              onBlur={() => {
                if (
                  q.questionNumber >= 1 &&
                  q.questionNumber <= IELTS_BUILDER_LIMITS.maxQuestionNumber
                ) {
                  return;
                }
                onBlurQuestionNumber(sectionSkill, groupUid, qUid);
              }}
            />
          </div>

          <select
            aria-label={labels.questionTypeAriaLabel.replace(
              "{n}",
              String(q.questionNumber || qi + 1),
            )}
            className="vibe-select vibe-select-sm font-medium sm:w-auto sm:min-w-[200px]"
            value={allowedTypes.includes(q.type) ? q.type : allowedTypes[0]}
            onChange={(e) => {
              const nextType = e.target.value;
              onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) =>
                transitionQuestionType(qq, nextType, onCreateOptionUid),
              );
            }}
          >
            {allowedTypes.map((qType) => (
              <option key={qType} value={qType}>
                {qTypeLabels[qType] ?? qType.replace(/_/g, " ")}
              </option>
            ))}
          </select>

          {isObjectiveSkill && !hasAnswerKey && (
            <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
              {labels.answerKeySelectPh.replace(/\.\.\.$/, "")}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {sectionSkill !== "WRITING" && (
            <button
              type="button"
              title={labels.duplicateQuestionLabel}
              aria-label={labels.duplicateQuestionLabel}
              onClick={() => onDuplicateQuestion(sectionSkill, groupUid, qUid)}
              className={ICON_BTN_CLS}
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          {totalInGroup > 1 && (
            <>
              <button
                type="button"
                disabled={qi === 0}
                aria-label={labels.moveUpLabel}
                title={labels.moveUpLabel}
                onClick={() => onMoveQuestion(sectionSkill, groupUid, qUid, -1)}
                className={ICON_BTN_CLS}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={qi === totalInGroup - 1}
                aria-label={labels.moveDownLabel}
                title={labels.moveDownLabel}
                onClick={() => onMoveQuestion(sectionSkill, groupUid, qUid, 1)}
                className={ICON_BTN_CLS}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={labels.removeQuestionLabel}
                title={labels.removeQuestionLabel}
                onClick={() => onRemoveQuestion(sectionSkill, groupUid, qUid)}
                className={ICON_BTN_DANGER_CLS}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Question Row 2: Full-width Readable Prompt */}
      <div>
        <label htmlFor={`ielts-q-${qUid}-prompt`} className={FIELD_LABEL_CLS}>
          {labels.questionPromptLabel}
        </label>
        <input
          id={`ielts-q-${qUid}-prompt`}
          type="text"
          maxLength={IELTS_BUILDER_LIMITS.promptMax}
          placeholder={labels.questionPromptPh}
          className={INPUT_CLS}
          value={q.prompt}
          onChange={(e) => {
            const val = e.target.value;
            onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
              ...qq,
              prompt: val,
            }));
          }}
        />
      </div>

      {/* Answer Options (for Choice & Matching types) */}
      {EDITABLE_OPTION_TYPES.has(q.type) && (
        <div className="space-y-2 border-t border-vibe-border pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-vibe-sub">{labels.optionsLabel}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {isMatching &&
                totalInGroup > 1 &&
                filledOptionCount >= 2 &&
                onApplyOptionsToGroup && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyOptionsToGroup(
                        sectionSkill,
                        groupUid,
                        q.options.map((o) => ({ key: o.key, label: o.label })),
                      )
                    }
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>{labels.applyOptionsToGroupBtn}</span>
                  </button>
                )}
              <button
                type="button"
                disabled={q.options.length >= IELTS_BUILDER_LIMITS.maxOptionsPerQuestion}
                onClick={() =>
                  onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => {
                    if (qq.options.length >= IELTS_BUILDER_LIMITS.maxOptionsPerQuestion) {
                      return qq;
                    }
                    const nextKey = getNextOptionKey(qq.options);
                    return {
                      ...qq,
                      options: [
                        ...qq.options,
                        { key: nextKey, label: "", _uid: onCreateOptionUid() },
                      ],
                    };
                  })
                }
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{labels.addOptionBtn}</span>
              </button>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((opt, oi) => (
              <div key={opt._uid} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={IELTS_BUILDER_LIMITS.optionKeyMax}
                  aria-label={`${labels.optionsLabel} ${oi + 1}`}
                  value={opt.key}
                  onChange={(e) => {
                    const val = e.target.value;
                    const oldKey = opt.key;
                    onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => {
                      const nextOptions = qq.options.map((oo) =>
                        oo._uid === opt._uid ? { ...oo, key: val } : oo,
                      );
                      return {
                        ...qq,
                        options: nextOptions,
                        acceptedAnswersText: syncAnswersOnOptionKeyRename(
                          qq.type,
                          qq.acceptedAnswersText,
                          oldKey,
                          val,
                          nextOptions,
                        ),
                      };
                    });
                  }}
                  className="vibe-input vibe-input-sm w-14 shrink-0 text-center font-mono font-bold"
                />
                <input
                  type="text"
                  maxLength={IELTS_BUILDER_LIMITS.optionLabelMax}
                  aria-label={labels.optionLabelPh}
                  placeholder={labels.optionLabelPh}
                  value={opt.label}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                      ...qq,
                      options: qq.options.map((oo) =>
                        oo._uid === opt._uid ? { ...oo, label: val } : oo,
                      ),
                    }));
                  }}
                  className="vibe-input vibe-input-sm flex-1"
                />
                {q.options.length > 2 && (
                  <button
                    type="button"
                    aria-label={labels.deleteLabel}
                    title={labels.deleteLabel}
                    onClick={() =>
                      onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => {
                        const remaining = qq.options.filter((oo) => oo._uid !== opt._uid);
                        return {
                          ...qq,
                          options: remaining,
                          acceptedAnswersText: pruneAnswerOnOptionDelete(
                            qq.type,
                            qq.acceptedAnswersText,
                            opt.key,
                            remaining,
                          ),
                        };
                      })
                    }
                    className={ICON_BTN_DANGER_CLS}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Question Row 3: Accepted Answers + Max Words + Points (+ collapsible Explanation) */}
      {isObjectiveSkill && (
        <div className="space-y-3 border-t border-vibe-border pt-3">
          <div className="grid items-end gap-3 md:grid-cols-12 [&>*]:min-w-0">
            <div className={isCompletion ? "md:col-span-8" : "md:col-span-10"}>
              {q.type === "MULTIPLE_CHOICE" ? (
                <>
                  <div id={`ielts-q-${qUid}-answers-label`} className={FIELD_LABEL_CLS}>
                    {labels.acceptedAnswersLabel}
                  </div>
                  {(() => {
                    const validOptions = q.options.filter((o) => o.key.trim().length > 0);
                    if (validOptions.length === 0) {
                      return (
                        <p className="py-2 text-xs text-vibe-dim">{labels.answerKeyNoOptions}</p>
                      );
                    }
                    const selectedUpperSet = new Set(
                      parseSelectedOptionKeys(q.acceptedAnswersText, validOptions).map((k) =>
                        k.toUpperCase(),
                      ),
                    );
                    return (
                      <>
                        <div
                          role="group"
                          aria-labelledby={`ielts-q-${qUid}-answers-label`}
                          className="flex flex-wrap gap-1.5"
                        >
                          {validOptions.map((opt) => {
                            const optKey = opt.key.trim();
                            const optLabel = opt.label.trim();
                            const isSelected = selectedUpperSet.has(optKey.toUpperCase());
                            return (
                              <button
                                key={opt._uid}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => {
                                  onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                                    ...qq,
                                    acceptedAnswersText: toggleMultiChoiceKey(
                                      qq.acceptedAnswersText,
                                      optKey,
                                      qq.options,
                                    ),
                                  }));
                                }}
                                className={`vibe-pill ${isSelected ? "vibe-pill-active" : ""}`}
                              >
                                <span className="font-mono font-bold">{optKey}</span>
                                {optLabel ? (
                                  <span className="max-w-[160px] truncate">{optLabel}</span>
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                        <p className="mt-1 text-xs text-vibe-dim">{labels.answerKeyMultiHint}</p>
                      </>
                    );
                  })()}
                </>
              ) : q.type === "TRUE_FALSE_NOT_GIVEN" || q.type === "YES_NO_NOT_GIVEN" ? (
                <>
                  <label htmlFor={`ielts-q-${qUid}-answers`} className={FIELD_LABEL_CLS}>
                    {labels.answerKeySingleLabel}
                  </label>
                  <select
                    id={`ielts-q-${qUid}-answers`}
                    aria-label={labels.answerKeySingleLabel}
                    className={SELECT_CLS}
                    value={normalizeTfYnKey(q.type, q.acceptedAnswersText)}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                        ...qq,
                        acceptedAnswersText: val,
                      }));
                    }}
                  >
                    <option value="">{labels.answerKeySelectPh}</option>
                    {(q.type === "TRUE_FALSE_NOT_GIVEN"
                      ? ["TRUE", "FALSE", "NOT GIVEN"]
                      : ["YES", "NO", "NOT GIVEN"]
                    ).map((choice) => (
                      <option key={choice} value={choice}>
                        {choice}
                      </option>
                    ))}
                  </select>
                </>
              ) : q.type === "SINGLE_CHOICE" ||
                q.type === "MATCHING_HEADINGS" ||
                q.type === "MATCHING_INFO" ? (
                <>
                  <label htmlFor={`ielts-q-${qUid}-answers`} className={FIELD_LABEL_CLS}>
                    {labels.answerKeySingleLabel}
                  </label>
                  {(() => {
                    const validOptions = q.options.filter((o) => o.key.trim().length > 0);
                    const trimmedAnswer = q.acceptedAnswersText.trim();
                    const matchedOpt = validOptions.find(
                      (o) => o.key.trim().toUpperCase() === trimmedAnswer.toUpperCase(),
                    );
                    const selectValue = matchedOpt ? matchedOpt.key.trim() : "";
                    return (
                      <select
                        id={`ielts-q-${qUid}-answers`}
                        aria-label={labels.answerKeySingleLabel}
                        className={SELECT_CLS}
                        value={selectValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                            ...qq,
                            acceptedAnswersText: val,
                          }));
                        }}
                      >
                        <option value="">{labels.answerKeySelectPh}</option>
                        {validOptions.map((opt) => {
                          const optKey = opt.key.trim();
                          const optLabel = opt.label.trim();
                          return (
                            <option key={opt._uid} value={optKey}>
                              {optLabel ? `${optKey} — ${optLabel}` : optKey}
                            </option>
                          );
                        })}
                      </select>
                    );
                  })()}
                </>
              ) : (
                <>
                  <label htmlFor={`ielts-q-${qUid}-answers`} className={FIELD_LABEL_CLS}>
                    {labels.acceptedAnswersLabel}
                  </label>
                  <input
                    id={`ielts-q-${qUid}-answers`}
                    type="text"
                    placeholder={labels.answersPipePh}
                    className={INPUT_CLS}
                    value={q.acceptedAnswersText}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                        ...qq,
                        acceptedAnswersText: val,
                      }));
                    }}
                  />
                </>
              )}
            </div>

            {isCompletion && (
              <div className="md:col-span-2">
                <label htmlFor={`ielts-q-${qUid}-max-words`} className={FIELD_LABEL_CLS}>
                  {labels.maxWordsLabel}
                </label>
                <input
                  id={`ielts-q-${qUid}-max-words`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10}
                  placeholder="—"
                  value={q.maxWords}
                  onChange={(e) => {
                    const raw = e.target.value;
                    let nextVal = "";
                    if (raw.trim() !== "") {
                      const n = Math.round(Number(raw));
                      if (Number.isFinite(n) && n >= 1) {
                        nextVal = String(Math.min(10, n));
                      }
                    }
                    onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                      ...qq,
                      maxWords: nextVal,
                    }));
                  }}
                  onBlur={() => {
                    if (!q.maxWords.trim()) return;
                    const n = Math.round(Number(q.maxWords));
                    const clamped =
                      Number.isFinite(n) && n >= 1 ? String(Math.min(10, n)) : "";
                    if (clamped !== q.maxWords) {
                      onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                        ...qq,
                        maxWords: clamped,
                      }));
                    }
                  }}
                  className={`${INPUT_CLS} text-center font-tabular`}
                />
              </div>
            )}

            <div className="md:col-span-2">
              <label htmlFor={`ielts-q-${qUid}-points`} className={FIELD_LABEL_CLS}>
                {labels.questionPointsLabel}
              </label>
              <input
                id={`ielts-q-${qUid}-points`}
                type="number"
                inputMode="numeric"
                min={IELTS_BUILDER_LIMITS.minPoints}
                max={IELTS_BUILDER_LIMITS.maxPoints}
                value={q.points}
                onChange={(e) => {
                  const raw = e.target.value;
                  onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                    ...qq,
                    points: raw,
                  }));
                }}
                onBlur={() => {
                  const parsed = Math.round(Number(q.points));
                  const clamped =
                    Number.isFinite(parsed) && parsed >= IELTS_BUILDER_LIMITS.minPoints
                      ? String(Math.min(IELTS_BUILDER_LIMITS.maxPoints, parsed))
                      : "1";
                  if (clamped !== q.points) {
                    onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                      ...qq,
                      points: clamped,
                    }));
                  }
                }}
                className={`${INPUT_CLS} text-center font-tabular`}
              />
            </div>
          </div>

          {showExplanationField ? (
            <div>
              <label htmlFor={`ielts-q-${qUid}-explanation`} className={FIELD_LABEL_CLS}>
                {labels.explanationLabel}
              </label>
              <input
                id={`ielts-q-${qUid}-explanation`}
                type="text"
                maxLength={IELTS_BUILDER_LIMITS.explanationMax}
                placeholder={labels.explanationPh}
                value={q.explanation}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                    ...qq,
                    explanation: val,
                  }));
                }}
                className={INPUT_CLS}
              />
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setExplanationExpanded(true)}
                className="inline-flex min-h-[40px] items-center gap-1 text-xs font-medium text-vibe-sub transition hover:text-vibe-ink sm:min-h-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{labels.addExplanationBtn}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
