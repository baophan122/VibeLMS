"use client";

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Alert, Badge } from "@aws-amplify/ui-react";
import {
  Save,
  Upload,
  Download,
  Plus,
  Trash2,
  ClipboardPaste,
  Headphones,
  BookOpen,
  PenTool,
  Mic,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  ListOrdered,
  Copy,
  FileText,
  Merge,
  MoreHorizontal,
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Clock,
  SlidersHorizontal,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  ConfirmDialog,
  ModalDialog,
  PageHeader,
  isTopOverlayLayer,
  popOverlayLayer,
  pushOverlayLayer,
} from "@/components/ui";
import {
  AudienceSelector,
  type AudienceClassroomOption,
  type AudienceStudentOption,
} from "@/components/ui/AudienceSelector";
import { SyncedTranscriptPanel } from "@/components/media/SyncedTranscriptPanel";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";

const IeltsImportModal = dynamic(
  () => import("@/components/ielts/IeltsImportModal").then((m) => m.IeltsImportModal),
  { ssr: false },
);
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { compressImageFile } from "@/lib/media/compress";
import { formatDateTime } from "@/lib/utils";
import {
  clearBuilderDraft,
  getBuilderDraftKey,
  readBuilderDraft,
  writeBuilderDraft,
} from "@/lib/builders/draft-storage";
import {
  normalizeTfYnKey,
  parseSelectedOptionKeys,
  toggleMultiChoiceKey,
} from "@/lib/ielts/answer-key-ui";
import type { AudienceScope } from "@/lib/auth/audience-types";
import {
  consolidateSectionGroups,
  mergeIeltsGroups,
  parseBulkGroupQuestions,
  type ImportedIeltsTest,
} from "@/lib/ielts/test-importer";
import type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
  IeltsSkillKey,
  ListeningAudioMode,
} from "@/lib/ielts/builder-types";
import { parseCanonicalAcceptedAnswers } from "@/lib/importers/accepted-answers";

export type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
  IeltsSkillKey,
  ListeningAudioMode,
};

const SKILL_ORDER: IeltsSkillKey[] = ["LISTENING", "READING", "WRITING", "SPEAKING"];

const SKILL_ICONS: Record<IeltsSkillKey, typeof Headphones> = {
  LISTENING: Headphones,
  READING: BookOpen,
  WRITING: PenTool,
  SPEAKING: Mic,
};

const Q_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE_NOT_GIVEN",
  "YES_NO_NOT_GIVEN",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
  "FREE_WRITING",
  "SPEAKING_AUDIO",
];

const OBJECTIVE_Q_TYPES = Q_TYPES.filter(
  (qt) => qt !== "FREE_WRITING" && qt !== "SPEAKING_AUDIO",
);
const WRITING_Q_TYPES = ["FREE_WRITING"] as const;
const SPEAKING_Q_TYPES = ["SPEAKING_AUDIO"] as const;

const EDITABLE_OPTION_TYPES = new Set([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
]);

const TEXT_COMPLETION_TYPES = new Set([
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
]);

interface InternalOption {
  key: string;
  label: string;
  _uid: string;
}

interface InternalQuestion extends Omit<IeltsBuilderQuestion, "options"> {
  _uid: string;
  options: InternalOption[];
}

interface InternalGroup extends Omit<IeltsBuilderGroup, "questions"> {
  _uid: string;
  questions: InternalQuestion[];
}

interface InternalSection extends Omit<IeltsBuilderSection, "groups"> {
  groups: InternalGroup[];
}

function getNextOptionKey(options: Array<{ key: string }>): string {
  const used = new Set(options.map((o) => o.key.trim().toUpperCase()));
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i);
    if (!used.has(letter)) return letter;
  }
  let n = 1;
  while (used.has(String(n))) n++;
  return String(n);
}

function getNextQuestionNumber(section: {
  groups: Array<{ questions: Array<{ questionNumber: number }> }>;
}): number {
  let maxNum = 0;
  for (const g of section.groups) {
    for (const q of g.questions) {
      if (Number.isFinite(q.questionNumber) && q.questionNumber > maxNum) {
        maxNum = q.questionNumber;
      }
    }
  }
  return Math.min(200, maxNum + 1);
}

function sanitizeAnswersForType(nextType: string, currentText: string): string {
  if (nextType === "FREE_WRITING" || nextType === "SPEAKING_AUDIO") {
    return "";
  }
  if (nextType === "TRUE_FALSE_NOT_GIVEN" || nextType === "YES_NO_NOT_GIVEN") {
    const parts = currentText
      .split("|")
      .map((p) => p.trim().toUpperCase())
      .filter(Boolean);
    const valid: string[] = [];
    for (const p of parts) {
      let mapped: string | null = null;
      if (nextType === "TRUE_FALSE_NOT_GIVEN") {
        if (p === "T" || p === "TRUE") mapped = "TRUE";
        else if (p === "F" || p === "FALSE") mapped = "FALSE";
        else if (p === "NG" || p === "NOT GIVEN" || p === "NOT_GIVEN") mapped = "NOT GIVEN";
      } else {
        if (p === "Y" || p === "YES") mapped = "YES";
        else if (p === "N" || p === "NO") mapped = "NO";
        else if (p === "NG" || p === "NOT GIVEN" || p === "NOT_GIVEN") mapped = "NOT GIVEN";
      }
      if (mapped && !valid.includes(mapped)) valid.push(mapped);
    }
    return valid.join(" | ");
  }
  return currentText;
}

function clampPromptMeta(
  skill: IeltsSkillKey,
  meta: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!meta) return null;
  const next: Record<string, unknown> = { ...meta };
  const clampField = (key: string, min: number, max: number) => {
    const val = next[key];
    if (val === undefined || val === null || val === "") {
      delete next[key];
      return;
    }
    const n = Number(val);
    if (!Number.isFinite(n)) {
      delete next[key];
      return;
    }
    next[key] = Math.min(max, Math.max(min, Math.round(n)));
  };
  if (skill === "WRITING") {
    clampField("minWords", 50, 1000);
    clampField("recommendedMinutes", 5, 120);
  } else if (skill === "SPEAKING") {
    clampField("part", 1, 3);
    clampField("prepSec", 0, 300);
    clampField("talkSec", 15, 600);
  }
  return Object.keys(next).length > 0 ? next : null;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function hydrateQuestion(
  q: IeltsBuilderQuestion & { _uid?: string },
  makeUid: (prefix: string) => string,
): InternalQuestion {
  return {
    ...q,
    _uid: q._uid || makeUid("q"),
    options: (q.options ?? []).map((o) => {
      const optWithUid = o as { key: string; label: string; _uid?: string };
      return {
        key: optWithUid.key,
        label: optWithUid.label,
        _uid: optWithUid._uid || makeUid("opt"),
      };
    }),
  };
}

function hydrateGroup(
  g: IeltsBuilderGroup & { _uid?: string },
  makeUid: (prefix: string) => string,
): InternalGroup {
  return {
    ...g,
    _uid: g._uid || makeUid("g"),
    questions: g.questions.map((q) => hydrateQuestion(q, makeUid)),
  };
}

function hydrateSections(
  rawSections: IeltsBuilderSection[],
  makeUid: (prefix: string) => string,
): InternalSection[] {
  return rawSections.map((s) => ({
    ...s,
    groups: s.groups.map((g) => hydrateGroup(g, makeUid)),
  }));
}

function hydrateInitialSections(
  rawSections: IeltsBuilderSection[] | undefined,
  baseId: string,
): InternalSection[] {
  let seq = 0;
  const makeUid = (prefix: string) => `${baseId}-${prefix}-${++seq}`;
  return hydrateSections(rawSections ?? defaultSections(), makeUid);
}

interface QuestionCardLabels {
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
  multiChoiceAndHint: string;
  maxWordsLabel: string;
  explanationLabel: string;
  explanationPh: string;
}

const IeltsQuestionCard = memo(function IeltsQuestionCard({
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
  onDuplicateQuestion,
  onMoveQuestion,
  onRemoveQuestion,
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
  onDuplicateQuestion: (skill: IeltsSkillKey, groupUid: string, questionUid: string) => void;
  onMoveQuestion: (
    skill: IeltsSkillKey,
    groupUid: string,
    questionUid: string,
    dir: -1 | 1,
  ) => void;
  onRemoveQuestion: (skill: IeltsSkillKey, groupUid: string, questionUid: string) => void;
  onCreateOptionUid: () => string;
}) {
  const qUid = q._uid;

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
              max={200}
              aria-label={`${labels.questionUnit} ${qi + 1}`}
              className="vibe-input vibe-input-sm w-16 text-center font-mono font-tabular font-bold"
              value={q.questionNumber === 0 ? "" : q.questionNumber}
              onChange={(e) => {
                const raw = e.target.value;
                const val =
                  raw === ""
                    ? 0
                    : Math.min(200, Math.max(1, Math.round(Number(raw) || 0)));
                onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                  ...qq,
                  questionNumber: val,
                }));
              }}
              onBlur={() => {
                if (q.questionNumber >= 1 && q.questionNumber <= 200) return;
                onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                  ...qq,
                  questionNumber: Math.min(200, Math.max(1, qi + 1)),
                }));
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
              onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => {
                const needsOptions =
                  EDITABLE_OPTION_TYPES.has(nextType) && qq.options.length === 0;
                return {
                  ...qq,
                  type: nextType,
                  maxWords: TEXT_COMPLETION_TYPES.has(nextType) ? qq.maxWords : "",
                  acceptedAnswersText: sanitizeAnswersForType(nextType, qq.acceptedAnswersText),
                  options: needsOptions
                    ? [
                        { key: "A", label: "", _uid: onCreateOptionUid() },
                        { key: "B", label: "", _uid: onCreateOptionUid() },
                        { key: "C", label: "", _uid: onCreateOptionUid() },
                        { key: "D", label: "", _uid: onCreateOptionUid() },
                      ]
                    : qq.options,
                };
              });
            }}
          >
            {allowedTypes.map((qType) => (
              <option key={qType} value={qType}>
                {qTypeLabels[qType] ?? qType.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title={labels.duplicateQuestionLabel}
            aria-label={labels.duplicateQuestionLabel}
            onClick={() => onDuplicateQuestion(sectionSkill, groupUid, qUid)}
            className={ICON_BTN_CLS}
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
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
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-vibe-sub">{labels.optionsLabel}</span>
            <button
              type="button"
              onClick={() =>
                onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => {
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

          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((opt, oi) => (
              <div key={opt._uid} className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label={`${labels.optionsLabel} ${oi + 1}`}
                  value={opt.key}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                      ...qq,
                      options: qq.options.map((oo) =>
                        oo._uid === opt._uid ? { ...oo, key: val } : oo,
                      ),
                    }));
                  }}
                  className="vibe-input vibe-input-sm w-14 shrink-0 text-center font-mono font-bold"
                />
                <input
                  type="text"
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
                      onUpdateQuestion(sectionSkill, groupUid, qUid, (qq) => ({
                        ...qq,
                        options: qq.options.filter((oo) => oo._uid !== opt._uid),
                      }))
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

      {/* Question Row 3: Accepted Answers + Max Words + Explanation */}
      {isObjectiveSkill && (
        <div className="grid gap-3 border-t border-vibe-border pt-3 md:grid-cols-12 [&>*]:min-w-0">
          <div className={TEXT_COMPLETION_TYPES.has(q.type) ? "md:col-span-5" : "md:col-span-6"}>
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
                  const selectValue = matchedOpt ? matchedOpt.key.trim() : trimmedAnswer;
                  const hasLegacyValue = Boolean(trimmedAnswer) && !matchedOpt;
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
                      {hasLegacyValue && (
                        <option value={trimmedAnswer}>{trimmedAnswer}</option>
                      )}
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

          {TEXT_COMPLETION_TYPES.has(q.type) && (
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
                className={`${INPUT_CLS} text-center tabular-nums`}
              />
            </div>
          )}

          <div className={TEXT_COMPLETION_TYPES.has(q.type) ? "md:col-span-5" : "md:col-span-6"}>
            <label htmlFor={`ielts-q-${qUid}-explanation`} className={FIELD_LABEL_CLS}>
              {labels.explanationLabel}
            </label>
            <input
              id={`ielts-q-${qUid}-explanation`}
              type="text"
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
        </div>
      )}
    </div>
  );
});

// Unified sans-serif form control classes for consistent typography across the entire creator
const FIELD_LABEL_CLS = "mb-1.5 block text-xs font-semibold text-vibe-sub";
const INPUT_CLS = "vibe-input";
const TEXTAREA_CLS = "vibe-textarea";
const SELECT_CLS = "vibe-select font-medium";
const ICON_BTN_CLS = "vibe-icon-btn vibe-icon-btn-sm";
const ICON_BTN_DANGER_CLS = "vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger";

function createDefaultSection(skill: IeltsSkillKey): IeltsBuilderSection {
  switch (skill) {
    case "LISTENING":
      return {
        skill: "LISTENING",
        durationMin: 30,
        audioMode: "SINGLE",
        audioFileId: null,
        audioName: null,
        instructions: "",
        groups: [
          {
            title: "Part 1",
            instructions: "Write NO MORE THAN TWO WORDS.",
            passageText: "",
            mediaFileId: null,
            mediaFileName: null,
            audioFileId: null,
            audioFileName: null,
            promptMeta: null,
            questions: [
              {
                questionNumber: 1,
                type: "SHORT_ANSWER",
                prompt: "What time does the library open on Saturdays?",
                options: [],
                acceptedAnswersText: "9:00 | 9 am",
                maxWords: "2",
                points: "1",
                explanation: "",
              },
            ],
          },
        ],
      };
    case "READING":
      return {
        skill: "READING",
        durationMin: 60,
        audioMode: "SINGLE",
        audioFileId: null,
        audioName: null,
        instructions: "",
        groups: [
          {
            title: "Passage 1",
            instructions: "Read the passage and answer the questions.",
            passageText: "Paste your reading passage text here...",
            mediaFileId: null,
            mediaFileName: null,
            audioFileId: null,
            audioFileName: null,
            promptMeta: null,
            questions: [
              {
                questionNumber: 1,
                type: "TRUE_FALSE_NOT_GIVEN",
                prompt: "According to the passage, cities are planting more shade trees.",
                options: [
                  { key: "TRUE", label: "TRUE" },
                  { key: "FALSE", label: "FALSE" },
                  { key: "NOT GIVEN", label: "NOT GIVEN" },
                ],
                acceptedAnswersText: "TRUE",
                maxWords: "",
                points: "1",
                explanation: "",
              },
            ],
          },
        ],
      };
    case "WRITING":
      return {
        skill: "WRITING",
        durationMin: 60,
        audioMode: "SINGLE",
        audioFileId: null,
        audioName: null,
        instructions: "",
        groups: [
          {
            title: "Writing Task 1",
            instructions: "Write at least 150 words.",
            passageText: "Summarise the information in the chart below.",
            mediaFileId: null,
            mediaFileName: null,
            audioFileId: null,
            audioFileName: null,
            promptMeta: { minWords: 150, recommendedMinutes: 20 },
            questions: [
              {
                questionNumber: 1,
                type: "FREE_WRITING",
                prompt: "Write your Task 1 report.",
                options: [],
                acceptedAnswersText: "",
                maxWords: "",
                points: "9",
                explanation: "",
              },
            ],
          },
        ],
      };
    case "SPEAKING":
      return {
        skill: "SPEAKING",
        durationMin: 14,
        audioMode: "SINGLE",
        audioFileId: null,
        audioName: null,
        instructions: "",
        groups: [
          {
            title: "Speaking Part 2 — Cue Card",
            instructions: "1 minute prep, 2 minutes talk.",
            passageText: "Describe a memorable book you read recently.",
            mediaFileId: null,
            mediaFileName: null,
            audioFileId: null,
            audioFileName: null,
            promptMeta: { part: 2, prepSec: 60, talkSec: 120 },
            questions: [
              {
                questionNumber: 1,
                type: "SPEAKING_AUDIO",
                prompt: "Record your 2-minute Part 2 response.",
                options: [],
                acceptedAnswersText: "",
                maxWords: "",
                points: "9",
                explanation: "",
              },
            ],
          },
        ],
      };
  }
}

function defaultSections(): IeltsBuilderSection[] {
  return SKILL_ORDER.map((skill) => createDefaultSection(skill));
}

function formatQuestionRangeBadge(
  questions: IeltsBuilderQuestion[],
  itemUnitSingular: string,
  itemsUnit: string,
  locale: "en" | "vi",
): string {
  if (questions.length === 0) return `0 ${itemsUnit}`;
  const nums = questions
    .map((q) => q.questionNumber)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) {
    return `${questions.length} ${pickCountUnit(questions.length, itemUnitSingular, itemsUnit, locale)}`;
  }
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return min === max ? `Q${min}` : `Q${min}–${max}`;
}

interface IeltsDraftPayload {
  title: string;
  description: string;
  module: "ACADEMIC" | "GENERAL_TRAINING";
  audienceScope: AudienceScope;
  audienceClassroomId: string;
  audienceStudentId: string;
  sections: IeltsBuilderSection[];
  activeSkillIdx?: number;
}

export function IeltsTestBuilder({
  mode = "create",
  testId,
  hasAttempts = false,
  classrooms = [],
  students = [],
  transcriptionEnabled = true,
  initialData,
}: {
  mode?: "create" | "edit";
  testId?: string;
  hasAttempts?: boolean;
  classrooms?: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
  transcriptionEnabled?: boolean;
  initialData?: {
    title: string;
    description: string;
    module: "ACADEMIC" | "GENERAL_TRAINING";
    status?: "DRAFT" | "PUBLISHED";
    audienceScope?: AudienceScope;
    audienceClassroomId?: string | null;
    audienceStudentId?: string | null;
    sections: IeltsBuilderSection[];
  };
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const draftKey = getBuilderDraftKey("ielts", mode === "edit" ? testId : null);
  const uidPrefix = useId();
  const moreMenuOverlayId = useId();
  const uidSeqRef = useRef(0);
  const makeUid = useCallback(
    (prefix: string) => {
      uidSeqRef.current += 1;
      return `${uidPrefix}-dyn-${prefix}-${uidSeqRef.current}`;
    },
    [uidPrefix],
  );
  const createOptionUid = useCallback(() => makeUid("opt"), [makeUid]);

  const skillLabels = useMemo<Record<IeltsBuilderSection["skill"], string>>(
    () => ({
      LISTENING: t.ielts.skillListening,
      READING: t.ielts.skillReading,
      WRITING: t.ielts.skillWriting,
      SPEAKING: t.ielts.skillSpeaking,
    }),
    [
      t.ielts.skillListening,
      t.ielts.skillReading,
      t.ielts.skillWriting,
      t.ielts.skillSpeaking,
    ],
  );
  const qTypeLabels = useMemo<Record<string, string>>(
    () => ({
      SINGLE_CHOICE: t.ielts.qTypeSingleChoice,
      MULTIPLE_CHOICE: t.ielts.qTypeMultipleChoice,
      TRUE_FALSE_NOT_GIVEN: t.ielts.qTypeTfng,
      YES_NO_NOT_GIVEN: t.ielts.qTypeYnng,
      MATCHING_HEADINGS: t.ielts.qTypeMatchingHeadings,
      MATCHING_INFO: t.ielts.qTypeMatchingInfo,
      FILL_BLANK: t.ielts.qTypeFillBlank,
      SHORT_ANSWER: t.ielts.qTypeShortAnswer,
      SENTENCE_COMPLETION: t.ielts.qTypeSentenceCompletion,
      SUMMARY_COMPLETION: t.ielts.qTypeSummaryCompletion,
      TABLE_COMPLETION: t.ielts.qTypeTableCompletion,
      DIAGRAM_LABEL: t.ielts.qTypeDiagramLabel,
      FREE_WRITING: t.ielts.qTypeFreeWriting,
      SPEAKING_AUDIO: t.ielts.qTypeSpeakingAudio,
    }),
    [
      t.ielts.qTypeSingleChoice,
      t.ielts.qTypeMultipleChoice,
      t.ielts.qTypeTfng,
      t.ielts.qTypeYnng,
      t.ielts.qTypeMatchingHeadings,
      t.ielts.qTypeMatchingInfo,
      t.ielts.qTypeFillBlank,
      t.ielts.qTypeShortAnswer,
      t.ielts.qTypeSentenceCompletion,
      t.ielts.qTypeSummaryCompletion,
      t.ielts.qTypeTableCompletion,
      t.ielts.qTypeDiagramLabel,
      t.ielts.qTypeFreeWriting,
      t.ielts.qTypeSpeakingAudio,
    ],
  );
  const questionCardLabels = useMemo<QuestionCardLabels>(
    () => ({
      questionUnit: t.ielts.questionUnit,
      questionTypeAriaLabel: t.ielts.questionTypeAriaLabel,
      duplicateQuestionLabel: t.ielts.duplicateQuestionLabel,
      moveUpLabel: t.ielts.moveUpLabel,
      moveDownLabel: t.ielts.moveDownLabel,
      removeQuestionLabel: t.ielts.removeQuestionLabel,
      questionPromptLabel: t.ielts.questionPromptLabel,
      questionPromptPh: t.ielts.questionPromptPh,
      optionsLabel: t.ielts.optionsLabel,
      addOptionBtn: t.ielts.addOptionBtn,
      optionLabelPh: t.ielts.optionLabelPh,
      deleteLabel: t.common.delete,
      acceptedAnswersLabel: t.ielts.acceptedAnswersLabel,
      answerKeySingleLabel: t.ielts.answerKeySingleLabel,
      answersPipePh: t.ielts.answersPipePh,
      answerKeySelectPh: t.ielts.answerKeySelectPh,
      answerKeyMultiHint: t.ielts.answerKeyMultiHint,
      answerKeyNoOptions: t.ielts.answerKeyNoOptions,
      multiChoiceAndHint: t.exercises.multiChoiceAndHint,
      maxWordsLabel: t.ielts.maxWordsLabel,
      explanationLabel: t.ielts.explanationLabel,
      explanationPh: t.ielts.explanationPh,
    }),
    [
      t.ielts.questionUnit,
      t.ielts.questionTypeAriaLabel,
      t.ielts.duplicateQuestionLabel,
      t.ielts.moveUpLabel,
      t.ielts.moveDownLabel,
      t.ielts.removeQuestionLabel,
      t.ielts.questionPromptLabel,
      t.ielts.questionPromptPh,
      t.ielts.optionsLabel,
      t.ielts.addOptionBtn,
      t.ielts.optionLabelPh,
      t.common.delete,
      t.ielts.acceptedAnswersLabel,
      t.ielts.answerKeySingleLabel,
      t.ielts.answersPipePh,
      t.ielts.answerKeySelectPh,
      t.ielts.answerKeyMultiHint,
      t.ielts.answerKeyNoOptions,
      t.exercises.multiChoiceAndHint,
      t.ielts.maxWordsLabel,
      t.ielts.explanationLabel,
      t.ielts.explanationPh,
    ],
  );

  const [title, setTitle] = useState(initialData?.title ?? "");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [moduleType, setModuleType] = useState<"ACADEMIC" | "GENERAL_TRAINING">(
    initialData?.module ?? "ACADEMIC",
  );
  const [audienceScope, setAudienceScope] = useState<AudienceScope>(
    initialData?.audienceScope ?? "ALL",
  );
  const [audienceClassroomId, setAudienceClassroomId] = useState(
    initialData?.audienceClassroomId ?? classrooms[0]?.id ?? "",
  );
  const [audienceStudentId, setAudienceStudentId] = useState(
    initialData?.audienceStudentId ?? students[0]?.id ?? "",
  );
  const [sections, setSections] = useState<InternalSection[]>(() =>
    hydrateInitialSections(initialData?.sections, uidPrefix),
  );
  const sectionCacheRef = useRef<Partial<Record<IeltsSkillKey, InternalSection>>>({});
  const [activeSkillIdx, setActiveSkillIdx] = useState(0);
  const [durationDraft, setDurationDraft] = useState<string | null>(null);
  const [busyMode, setBusyMode] = useState<"DRAFT" | "PUBLISHED" | "DUPLICATE" | "DELETE" | null>(
    null,
  );
  const [uploadingKeys, setUploadingKeys] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<{
    savedAt: number;
    data: IeltsDraftPayload;
  } | null>(null);

  // Progressive disclosure UI state
  const [detailsOpen, setDetailsOpen] = useState(mode === "create");
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [selectedTranscriptTarget, setSelectedTranscriptTarget] = useState<string>("");
  const [transcriptRefreshKey, setTranscriptRefreshKey] = useState(0);
  const [autoTranscribeAudio, setAutoTranscribeAudio] = useState(true);
  const [transcribingListening, setTranscribingListening] = useState(false);
  const [transcriptStatusMsg, setTranscriptStatusMsg] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuPanelRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const uploadControllersRef = useRef<Set<AbortController>>(new Set());
  const transcriptControllerRef = useRef<AbortController | null>(null);
  const transcriptStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasActiveUploads = uploadingKeys.size > 0;

  useEffect(() => {
    mountedRef.current = true;
    const uploadControllers = uploadControllersRef.current;
    return () => {
      mountedRef.current = false;
      for (const ctrl of uploadControllers) {
        ctrl.abort();
      }
      uploadControllers.clear();
      transcriptControllerRef.current?.abort();
      transcriptControllerRef.current = null;
      if (transcriptStatusTimerRef.current) {
        clearTimeout(transcriptStatusTimerRef.current);
        transcriptStatusTimerRef.current = null;
      }
    };
  }, []);

  async function transcribeFileUntilReady(
    fileAssetId: string,
    signal: AbortSignal,
  ): Promise<string> {
    const startRes = await fetch(`/api/files/${fileAssetId}/transcript`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: false }),
      signal,
    });
    const startData = await startRes.json().catch(() => ({}));
    if (!startRes.ok) {
      throw new Error(startData.error ?? t.transcript.generateError);
    }
    let current = startData.transcript as {
      status?: string;
      fullText?: string;
      errorMessage?: string | null;
    } | null;

    const deadline = Date.now() + 15 * 60 * 1000;
    while (
      !signal.aborted &&
      current &&
      (current.status === "QUEUED" || current.status === "PROCESSING")
    ) {
      if (Date.now() > deadline) {
        throw new Error(t.transcript.generateError);
      }
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        };
        const timer = setTimeout(() => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        }, 2500);
        signal.addEventListener("abort", onAbort, { once: true });
      });
      if (signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const pollRes = await fetch(`/api/files/${fileAssetId}/transcript`, {
        cache: "no-store",
        signal,
      });
      const pollData = await pollRes.json().catch(() => ({}));
      if (!pollRes.ok) {
        throw new Error(pollData.error ?? t.transcript.generateError);
      }
      current = pollData.transcript ?? null;
    }

    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    if (!current || current.status !== "READY") {
      throw new Error(current?.errorMessage || t.transcript.failedFallback);
    }
    return (current.fullText ?? "").trim();
  }

  async function handleGenerateListeningTranscript() {
    const section = sections[activeSkillIdx];
    if (!section || section.skill !== "LISTENING" || transcribingListening) return;

    const modeForSection = section.audioMode ?? "SINGLE";
    const targets: Array<{ label: string; fileId: string }> =
      modeForSection === "PER_SECTION"
        ? section.groups
            .map((g, gi) => ({
              label: g.title.trim() || `${t.ielts.partUnit} ${gi + 1}`,
              fileId: g.audioFileId ?? "",
            }))
            .filter((item) => Boolean(item.fileId))
        : section.audioFileId
          ? [{ label: "", fileId: section.audioFileId }]
          : [];

    if (targets.length === 0) return;

    transcriptControllerRef.current?.abort();
    const controller = new AbortController();
    transcriptControllerRef.current = controller;
    if (transcriptStatusTimerRef.current) {
      clearTimeout(transcriptStatusTimerRef.current);
      transcriptStatusTimerRef.current = null;
    }

    setTranscribingListening(true);
    setError(null);
    setTranscriptStatusMsg(t.transcript.processingNotice);
    setTranscriptOpen(true);

    try {
      const parts: string[] = [];
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        if (targets.length > 1) {
          setTranscriptStatusMsg(
            `${t.transcript.generatingPart} ${i + 1}/${targets.length}...`,
          );
        }
        const text = await transcribeFileUntilReady(target.fileId, controller.signal);
        if (text) {
          parts.push(target.label ? `${target.label}\n${text}` : text);
        }
      }
      if (controller.signal.aborted || !mountedRef.current) return;
      const combined = parts.join("\n\n").trim();
      setTranscriptRefreshKey((k) => k + 1);
      if (combined) {
        updateSections((prev) =>
          prev.map((s) =>
            s.skill === "LISTENING" ? { ...s, transcript: combined } : s,
          ),
        );
        setTranscriptStatusMsg(t.transcript.ieltsGeneratedSuccess);
        transcriptStatusTimerRef.current = setTimeout(() => {
          transcriptStatusTimerRef.current = null;
          if (mountedRef.current) setTranscriptStatusMsg(null);
        }, 5000);
      } else {
        setTranscriptStatusMsg(null);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setTranscriptStatusMsg(null);
      if (!isAbortError(err) && !controller.signal.aborted) {
        setError(err instanceof Error ? err.message : t.transcript.generateError);
      }
    } finally {
      if (transcriptControllerRef.current === controller) {
        transcriptControllerRef.current = null;
      }
      if (mountedRef.current) {
        setTranscribingListening(false);
      }
    }
  }

  const currentStatus = initialData?.status ?? "DRAFT";

  // Warn before accidental navigation when unsaved edits exist
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Load any saved draft after mount (SSR-safe hydration)
  useEffect(() => {
    const existing = readBuilderDraft<IeltsDraftPayload>(draftKey);
    if (existing && Array.isArray(existing.data?.sections) && existing.data.sections.length > 0) {
      setPendingDraft(existing);
    } else {
      setPendingDraft(null);
    }
  }, [draftKey]);

  // Debounced draft autosave while dirty and not submitting
  useEffect(() => {
    if (!dirty || busyMode !== null) return;
    const timer = window.setTimeout(() => {
      const serializedSections: IeltsBuilderSection[] = sections.map((s) => ({
        id: s.id,
        skill: s.skill,
        durationMin: s.durationMin,
        audioMode: s.audioMode,
        audioFileId: s.audioFileId,
        audioName: s.audioName,
        instructions: s.instructions,
        transcript: s.transcript,
        groups: s.groups.map((g) => ({
          id: g.id,
          title: g.title,
          instructions: g.instructions,
          passageText: g.passageText,
          mediaFileId: g.mediaFileId,
          mediaFileName: g.mediaFileName,
          audioFileId: g.audioFileId,
          audioFileName: g.audioFileName,
          promptMeta: g.promptMeta,
          questions: g.questions.map((q) => ({
            id: q.id,
            questionNumber: q.questionNumber,
            type: q.type,
            prompt: q.prompt,
            options: q.options.map((o) => ({ key: o.key, label: o.label })),
            acceptedAnswersText: q.acceptedAnswersText,
            maxWords: q.maxWords,
            points: q.points,
            explanation: q.explanation,
          })),
        })),
      }));
      writeBuilderDraft<IeltsDraftPayload>(draftKey, {
        title,
        description,
        module: moduleType,
        audienceScope,
        audienceClassroomId,
        audienceStudentId,
        sections: serializedSections,
        activeSkillIdx,
      });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    dirty,
    busyMode,
    draftKey,
    title,
    description,
    moduleType,
    audienceScope,
    audienceClassroomId,
    audienceStudentId,
    sections,
    activeSkillIdx,
  ]);

  function handleRestoreDraft() {
    if (!pendingDraft) return;
    const d = pendingDraft.data;
    setTitle(d.title ?? "");
    setDescription(d.description ?? "");
    setModuleType(d.module === "GENERAL_TRAINING" ? "GENERAL_TRAINING" : "ACADEMIC");
    if (d.audienceScope) setAudienceScope(d.audienceScope);
    if (typeof d.audienceClassroomId === "string") setAudienceClassroomId(d.audienceClassroomId);
    if (typeof d.audienceStudentId === "string") setAudienceStudentId(d.audienceStudentId);
    if (Array.isArray(d.sections) && d.sections.length > 0) {
      sectionCacheRef.current = {};
      setSections(hydrateSections(d.sections, makeUid));
      const nextIdx =
        typeof d.activeSkillIdx === "number" &&
        d.activeSkillIdx >= 0 &&
        d.activeSkillIdx < d.sections.length
          ? d.activeSkillIdx
          : 0;
      setActiveSkillIdx(nextIdx);
    }
    setDurationDraft(null);
    setCollapsedGroups({});
    setBulkGroupUid(null);
    setDirty(true);
    setSaveSuccess(null);
    setPendingDraft(null);
  }

  function handleDiscardDraft() {
    clearBuilderDraft(draftKey);
    setPendingDraft(null);
  }

  // Close More menu on outside click or Escape via shared overlay stack, and focus first menuitem on open
  useEffect(() => {
    if (!moreMenuOpen) return;
    pushOverlayLayer(moreMenuOverlayId, { lockScroll: false });
    const firstItem = moreMenuPanelRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isTopOverlayLayer(moreMenuOverlayId)) {
        e.preventDefault();
        setMoreMenuOpen(false);
        moreTriggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      popOverlayLayer(moreMenuOverlayId);
    };
  }, [moreMenuOpen, moreMenuOverlayId]);

  function handleMoreMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      moreMenuPanelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(idx + 1 + items.length) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Escape" && isTopOverlayLayer(moreMenuOverlayId)) {
      e.preventDefault();
      setMoreMenuOpen(false);
      moreTriggerRef.current?.focus();
    }
  }

  function markDirty() {
    setDirty(true);
    setSaveSuccess(null);
  }

  const updateSections = useCallback(
    (updater: (prev: InternalSection[]) => InternalSection[]) => {
      setSections(updater);
      setDirty(true);
      setSaveSuccess(null);
    },
    [],
  );

  function moveGroup(gi: number, dir: -1 | 1) {
    updateSections((prev) =>
      prev.map((s, si) => {
        if (si !== activeSkillIdx) return s;
        const target = gi + dir;
        if (target < 0 || target >= s.groups.length) return s;
        const nextGroups = [...s.groups];
        const [moved] = nextGroups.splice(gi, 1);
        nextGroups.splice(target, 0, moved);
        return { ...s, groups: nextGroups };
      }),
    );
  }

  const handleUpdateQuestion = useCallback(
    (
      skill: IeltsSkillKey,
      groupUid: string,
      questionUid: string,
      updater: (qq: InternalQuestion) => InternalQuestion,
    ) => {
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) =>
                  gr._uid === groupUid
                    ? {
                        ...gr,
                        questions: gr.questions.map((qq) =>
                          qq._uid === questionUid ? updater(qq) : qq,
                        ),
                      }
                    : gr,
                ),
              }
            : s,
        ),
      );
    },
    [updateSections],
  );

  const handleMoveQuestion = useCallback(
    (skill: IeltsSkillKey, groupUid: string, questionUid: string, dir: -1 | 1) => {
      updateSections((prev) =>
        prev.map((s) => {
          if (s.skill !== skill) return s;
          return {
            ...s,
            groups: s.groups.map((g) => {
              if (g._uid !== groupUid) return g;
              const qi = g.questions.findIndex((q) => q._uid === questionUid);
              const target = qi + dir;
              if (qi < 0 || target < 0 || target >= g.questions.length) return g;
              const nextQs = [...g.questions];
              const [moved] = nextQs.splice(qi, 1);
              nextQs.splice(target, 0, moved);
              return { ...g, questions: nextQs };
            }),
          };
        }),
      );
    },
    [updateSections],
  );

  const handleDuplicateQuestion = useCallback(
    (skill: IeltsSkillKey, groupUid: string, questionUid: string) => {
      updateSections((prev) =>
        prev.map((s) => {
          if (s.skill !== skill) return s;
          const nextNum = getNextQuestionNumber(s);
          return {
            ...s,
            groups: s.groups.map((g) => {
              if (g._uid !== groupUid) return g;
              const qi = g.questions.findIndex((q) => q._uid === questionUid);
              const source = qi >= 0 ? g.questions[qi] : undefined;
              if (!source) return g;
              const clone: InternalQuestion = {
                ...source,
                id: undefined,
                _uid: makeUid("q"),
                questionNumber: nextNum,
                options: source.options.map((o) => ({ ...o, _uid: makeUid("opt") })),
              };
              const nextQs = [...g.questions];
              nextQs.splice(qi + 1, 0, clone);
              return { ...g, questions: nextQs };
            }),
          };
        }),
      );
    },
    [makeUid, updateSections],
  );

  const handleRemoveQuestion = useCallback(
    (skill: IeltsSkillKey, groupUid: string, questionUid: string) => {
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) =>
                  gr._uid === groupUid
                    ? {
                        ...gr,
                        questions: gr.questions.filter((qq) => qq._uid !== questionUid),
                      }
                    : gr,
                ),
              }
            : s,
        ),
      );
    },
    [updateSections],
  );

  function autoNumberActiveSection() {
    updateSections((prev) =>
      prev.map((s, si) => {
        if (si !== activeSkillIdx) return s;
        let num = 1;
        return {
          ...s,
          groups: s.groups.map((g) => ({
            ...g,
            questions: g.questions.map((q) => ({ ...q, questionNumber: Math.min(200, num++) })),
          })),
        };
      }),
    );
  }

  function consolidateActiveSection() {
    updateSections((prev) =>
      prev.map((s, si) =>
        si === activeSkillIdx
          ? {
              ...s,
              groups: consolidateSectionGroups(s.skill, s.groups).map((gr) =>
                hydrateGroup(gr as IeltsBuilderGroup & { _uid?: string }, makeUid),
              ),
            }
          : s,
      ),
    );
  }

  function mergeGroupWithPrevious(gi: number) {
    if (gi <= 0) return;
    updateSections((prev) =>
      prev.map((s, si) => {
        if (si !== activeSkillIdx) return s;
        const target = s.groups[gi - 1];
        const incoming = s.groups[gi];
        if (!target || !incoming) return s;
        const merged = hydrateGroup(
          mergeIeltsGroups(target, incoming, s.skill) as IeltsBuilderGroup & { _uid?: string },
          makeUid,
        );
        return {
          ...s,
          groups: [...s.groups.slice(0, gi - 1), merged, ...s.groups.slice(gi + 1)],
        };
      }),
    );
  }

  function updateGroupMeta(
    gi: number,
    key: string,
    value: number | undefined,
    bounds?: { min: number; max: number; clampMin?: boolean },
  ) {
    updateSections((prev) =>
      prev.map((s, si) =>
        si === activeSkillIdx
          ? {
              ...s,
              groups: s.groups.map((gr, i) => {
                if (i !== gi) return gr;
                const nextMeta: Record<string, unknown> = { ...(gr.promptMeta ?? {}) };
                if (value === undefined || !Number.isFinite(value)) {
                  delete nextMeta[key];
                } else {
                  let safeVal = Math.round(value);
                  if (bounds) {
                    safeVal = Math.min(bounds.max, safeVal);
                    if (bounds.clampMin) {
                      safeVal = Math.max(bounds.min, safeVal);
                    } else {
                      safeVal = Math.max(0, safeVal);
                    }
                  }
                  nextMeta[key] = safeVal;
                }
                return {
                  ...gr,
                  promptMeta: Object.keys(nextMeta).length > 0 ? nextMeta : null,
                };
              }),
            }
          : s,
      ),
    );
  }

  async function handleDuplicate() {
    if (!testId) return;
    setMoreMenuOpen(false);
    setBusyMode("DUPLICATE");
    setError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${testId}/duplicate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.ielts.duplicateTestError);
        return;
      }
      setDirty(false);
      router.push(`/ielts/${data.test.id}/edit`);
      router.refresh();
    } catch {
      setError(t.ielts.duplicateTestError);
    } finally {
      setBusyMode(null);
    }
  }

  async function handleConfirmDelete() {
    if (!testId || busyMode !== null) return;
    setBusyMode("DELETE");
    setError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${testId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.ielts.deleteTestError);
        setDeleteOpen(false);
        return;
      }
      clearBuilderDraft(draftKey);
      setPendingDraft(null);
      setDirty(false);
      setDeleteOpen(false);
      router.push("/ielts");
      router.refresh();
    } catch {
      setError(t.ielts.deleteTestError);
      setDeleteOpen(false);
    } finally {
      setBusyMode(null);
    }
  }

  const selectedSkills = useMemo(() => new Set(sections.map((s) => s.skill)), [sections]);

  const questionCountBySkill = useMemo(() => {
    const counts: Record<IeltsSkillKey, number> = {
      LISTENING: 0,
      READING: 0,
      WRITING: 0,
      SPEAKING: 0,
    };
    for (const s of sections) {
      counts[s.skill] = s.groups.reduce((gSum, g) => gSum + g.questions.length, 0);
    }
    return counts;
  }, [sections]);

  const totalQuestionCount = useMemo(
    () =>
      questionCountBySkill.LISTENING +
      questionCountBySkill.READING +
      questionCountBySkill.WRITING +
      questionCountBySkill.SPEAKING,
    [questionCountBySkill],
  );

  function applySkillSelection(targetSkills: IeltsSkillKey[], focusSkill?: IeltsSkillKey) {
    if (targetSkills.length === 0) return;
    const targetSet = new Set(targetSkills);
    for (const s of sections) {
      sectionCacheRef.current[s.skill] = s;
    }
    const nextSections = SKILL_ORDER.filter((sk) => targetSet.has(sk)).map(
      (sk) =>
        sections.find((s) => s.skill === sk) ??
        sectionCacheRef.current[sk] ??
        hydrateSections([createDefaultSection(sk)], makeUid)[0],
    );
    const prevActiveSkill = sections[activeSkillIdx]?.skill;
    const desiredSkill = focusSkill ?? prevActiveSkill;
    const nextIdx = desiredSkill ? nextSections.findIndex((s) => s.skill === desiredSkill) : 0;
    setSections(nextSections);
    setActiveSkillIdx(nextIdx >= 0 ? nextIdx : 0);
    setDurationDraft(null);
    markDirty();
  }

  function toggleSkill(skill: IeltsSkillKey) {
    if (selectedSkills.has(skill)) {
      if (sections.length <= 1) return;
      applySkillSelection(sections.filter((s) => s.skill !== skill).map((s) => s.skill));
    } else {
      applySkillSelection([...sections.map((s) => s.skill), skill], skill);
    }
  }

  // Per-group bulk paste state (keyed by stable group _uid)
  const [bulkGroupUid, setBulkGroupUid] = useState<string | null>(null);
  const [bulkType, setBulkType] = useState<string>("TRUE_FALSE_NOT_GIVEN");
  const [bulkMaxWords, setBulkMaxWords] = useState<string>("");
  const [bulkQuestionsText, setBulkQuestionsText] = useState<string>("");
  const [bulkAnswersText, setBulkAnswersText] = useState<string>("");

  const activeSection = sections[activeSkillIdx] ?? sections[0];
  const latestActiveSectionRef = useRef<InternalSection | undefined>(activeSection);
  latestActiveSectionRef.current = activeSection;

  const activeSectionAudioCount = useMemo(
    () => (activeSection ? activeSection.groups.filter((g) => Boolean(g.audioFileId)).length : 0),
    [activeSection],
  );

  const isActiveListeningPerSection =
    activeSection?.skill === "LISTENING" && (activeSection.audioMode ?? "SINGLE") === "PER_SECTION";

  const listeningAudioOptions = useMemo<Array<{ fileId: string; label: string }>>(() => {
    if (!activeSection || activeSection.skill !== "LISTENING") return [];
    if ((activeSection.audioMode ?? "SINGLE") === "PER_SECTION") {
      return activeSection.groups
        .map((g, gi) => ({
          fileId: g.audioFileId ?? "",
          label: `${g.title.trim() || `${t.ielts.partUnit} ${gi + 1}`}${g.audioFileName ? ` · ${g.audioFileName}` : ""}`,
        }))
        .filter((item) => Boolean(item.fileId));
    }
    return activeSection.audioFileId
      ? [
          {
            fileId: activeSection.audioFileId,
            label: activeSection.audioName || t.ielts.skillListening,
          },
        ]
      : [];
  }, [activeSection, t.ielts.partUnit, t.ielts.skillListening]);

  const effectiveTranscriptTarget = useMemo(() => {
    if (selectedTranscriptTarget === "__PLAIN_TEXT__") return "__PLAIN_TEXT__";
    if (listeningAudioOptions.some((o) => o.fileId === selectedTranscriptTarget)) {
      return selectedTranscriptTarget;
    }
    return listeningAudioOptions[0]?.fileId ?? "__PLAIN_TEXT__";
  }, [listeningAudioOptions, selectedTranscriptTarget]);

  const selectedTranscriptAudioOption = useMemo(
    () =>
      effectiveTranscriptTarget !== "__PLAIN_TEXT__"
        ? listeningAudioOptions.find((o) => o.fileId === effectiveTranscriptTarget) ?? null
        : null,
    [listeningAudioOptions, effectiveTranscriptTarget],
  );

  const consolidationSignature = useMemo(() => {
    if (!activeSection || activeSection.groups.length <= 1) return "";
    return `${activeSection.skill}||${activeSection.groups
      .map((g) => {
        let minQ = Infinity;
        let maxQ = 0;
        for (const q of g.questions) {
          if (Number.isFinite(q.questionNumber) && q.questionNumber > 0) {
            if (q.questionNumber < minQ) minQ = q.questionNumber;
            if (q.questionNumber > maxQ) maxQ = q.questionNumber;
          }
        }
        const rangePart = maxQ > 0 ? `${minQ}-${maxQ}` : "0-0";
        const passageSig =
          activeSection.skill === "READING"
            ? g.passageText.trim().replace(/\s+/g, " ")
            : "";
        return `${g.title.trim()}|${g.questions.length}|${rangePart}|${passageSig}`;
      })
      .join("##")}`;
  }, [activeSection]);

  const consolidatedGroupCount = useMemo(() => {
    const sec = latestActiveSectionRef.current;
    if (!consolidationSignature || !sec || sec.groups.length <= 1) {
      return sec?.groups.length ?? 0;
    }
    return consolidateSectionGroups(sec.skill, sec.groups).length;
  }, [consolidationSignature]);

  const bulkTargetGroupIdx = useMemo(() => {
    if (!bulkGroupUid || !activeSection) return -1;
    return activeSection.groups.findIndex((g) => g._uid === bulkGroupUid);
  }, [bulkGroupUid, activeSection]);

  const bulkStartNumber = useMemo(() => {
    if (bulkTargetGroupIdx < 0 || !activeSection) return 1;
    let maxNum = 0;
    for (let i = 0; i <= bulkTargetGroupIdx; i++) {
      for (const q of activeSection.groups[i]?.questions ?? []) {
        if (Number.isFinite(q.questionNumber) && q.questionNumber > maxNum) {
          maxNum = q.questionNumber;
        }
      }
    }
    return Math.min(200, maxNum + 1);
  }, [bulkTargetGroupIdx, activeSection]);

  const bulkPreview = useMemo(() => {
    if (bulkTargetGroupIdx < 0 || !bulkQuestionsText.trim()) {
      return { questions: [], matchedAnswers: 0 };
    }
    return parseBulkGroupQuestions(bulkQuestionsText, bulkAnswersText, {
      defaultType: bulkType,
      startNumber: bulkStartNumber,
      maxWords: bulkMaxWords.trim(),
      points: activeSection?.skill === "WRITING" || activeSection?.skill === "SPEAKING" ? "9" : "1",
    });
  }, [
    bulkTargetGroupIdx,
    bulkQuestionsText,
    bulkAnswersText,
    bulkType,
    bulkStartNumber,
    bulkMaxWords,
    activeSection?.skill,
  ]);

  function handleApplyImportedTest(imported: ImportedIeltsTest, strategy: "replace" | "merge") {
    if (strategy === "replace" || !title.trim()) {
      setTitle(imported.title);
    }
    if (strategy === "replace" || !description.trim()) {
      setDescription(imported.description);
    }
    if (strategy === "replace") {
      sectionCacheRef.current = {};
      setCollapsedGroups({});
      setBulkGroupUid(null);
      setModuleType(imported.module);
      setSections(
        hydrateSections(
          [...imported.sections].sort(
            (a, b) => SKILL_ORDER.indexOf(a.skill) - SKILL_ORDER.indexOf(b.skill),
          ),
          makeUid,
        ),
      );
      setActiveSkillIdx(0);
      setDurationDraft(null);
    } else {
      const currentActiveSkill = sections[activeSkillIdx]?.skill;
      const next: InternalSection[] = [...sections];
      for (const incoming of imported.sections) {
        const existingIdx = next.findIndex((s) => s.skill === incoming.skill);
        if (existingIdx >= 0) {
          const existing = next[existingIdx];
          const usedGroupIds = new Set<string>();
          const usedSectionQIds = new Set<string>();
          for (const g of incoming.groups) {
            if (g.id) usedGroupIds.add(g.id);
            for (const q of g.questions) {
              if (q.id) usedSectionQIds.add(q.id);
            }
          }

          const mergedGroups: InternalGroup[] = incoming.groups.map((grp, gi) => {
            const positionalGrp = existing.groups[gi];
            let prevGrp: InternalGroup | undefined;
            if (positionalGrp && (!positionalGrp.id || !usedGroupIds.has(positionalGrp.id))) {
              prevGrp = positionalGrp;
            } else {
              prevGrp = existing.groups.find((pg) => pg.id && !usedGroupIds.has(pg.id));
            }
            const resolvedGroupId =
              grp.id ?? (prevGrp?.id && !usedGroupIds.has(prevGrp.id) ? prevGrp.id : undefined);
            if (resolvedGroupId) usedGroupIds.add(resolvedGroupId);

            // Two-pass ID resolution prevents duplicate DB ID collisions across questions
            const usedQIds = new Set<string>(usedSectionQIds);
            const resolvedQIds: Array<string | undefined> = grp.questions.map((q) => q.id);

            // Pass 1: exact (questionNumber, type) match claims existing DB IDs first
            for (let qi = 0; qi < grp.questions.length; qi++) {
              if (resolvedQIds[qi]) continue;
              const q = grp.questions[qi];
              const exact = prevGrp?.questions.find(
                (pq) =>
                  Boolean(pq.id) &&
                  !usedQIds.has(pq.id!) &&
                  pq.questionNumber === q.questionNumber &&
                  pq.type === q.type,
              );
              if (exact?.id) {
                resolvedQIds[qi] = exact.id;
                usedQIds.add(exact.id);
                usedSectionQIds.add(exact.id);
              }
            }

            // Pass 2: positional fallback only for still-unused existing DB IDs of matching type
            for (let qi = 0; qi < grp.questions.length; qi++) {
              if (resolvedQIds[qi]) continue;
              const q = grp.questions[qi];
              const positionalQ = prevGrp?.questions[qi];
              if (
                positionalQ?.id &&
                positionalQ.type === q.type &&
                !usedQIds.has(positionalQ.id)
              ) {
                resolvedQIds[qi] = positionalQ.id;
                usedQIds.add(positionalQ.id);
                usedSectionQIds.add(positionalQ.id);
              }
            }

            return hydrateGroup(
              {
                ...grp,
                id: resolvedGroupId,
                mediaFileId: grp.mediaFileId ?? prevGrp?.mediaFileId ?? null,
                mediaFileName: grp.mediaFileName ?? prevGrp?.mediaFileName ?? null,
                audioFileId: grp.audioFileId ?? prevGrp?.audioFileId ?? null,
                audioFileName: grp.audioFileName ?? prevGrp?.audioFileName ?? null,
                questions: grp.questions.map((q, qi) => ({
                  ...q,
                  id: resolvedQIds[qi],
                })),
              },
              makeUid,
            );
          });

          next[existingIdx] = {
            ...incoming,
            id: existing.id,
            audioMode:
              incoming.audioMode === "PER_SECTION"
                ? "PER_SECTION"
                : (existing.audioMode ?? incoming.audioMode ?? "SINGLE"),
            audioFileId: existing.audioFileId,
            audioName: existing.audioName,
            groups: mergedGroups,
          };
        } else {
          next.push(hydrateSections([incoming], makeUid)[0]);
        }
      }
      next.sort((a, b) => SKILL_ORDER.indexOf(a.skill) - SKILL_ORDER.indexOf(b.skill));
      const nextActiveIdx = currentActiveSkill
        ? next.findIndex((s) => s.skill === currentActiveSkill)
        : 0;
      setSections(next);
      setActiveSkillIdx(nextActiveIdx >= 0 ? nextActiveIdx : 0);
      setDurationDraft(null);
    }
    const qTotal = imported.sections.reduce(
      (sum, s) => sum + s.groups.reduce((gs, g) => gs + g.questions.length, 0),
      0,
    );
    setImportSuccess(
      `${imported.sections.length} ${pickCountUnit(imported.sections.length, t.ielts.skillUnitSingular, t.ielts.skillsUnit, locale)} · ${qTotal} ${pickCountUnit(qTotal, t.ielts.itemUnitSingular, t.ielts.itemsUnit, locale)}`,
    );
    markDirty();
    setError(null);
  }

  function applyBulkGroupQuestions(modeType: "append" | "replace") {
    if (!bulkGroupUid || bulkPreview.questions.length === 0) return;
    const targetGroupUid = bulkGroupUid;
    updateSections((prev) =>
      prev.map((s, si) =>
        si === activeSkillIdx
          ? {
              ...s,
              groups: s.groups.map((gr) => {
                if (gr._uid !== targetGroupUid) return gr;
                if (modeType === "replace") {
                  const usedQIds = new Set<string>();
                  const resolvedIds: Array<string | undefined> = bulkPreview.questions.map(
                    () => undefined,
                  );
                  for (let qi = 0; qi < bulkPreview.questions.length; qi++) {
                    const q = bulkPreview.questions[qi];
                    const qNum = Math.min(200, Math.max(1, q.questionNumber || qi + 1));
                    const exact = gr.questions.find(
                      (pq) =>
                        Boolean(pq.id) &&
                        !usedQIds.has(pq.id!) &&
                        pq.questionNumber === qNum &&
                        pq.type === q.type,
                    );
                    if (exact?.id) {
                      resolvedIds[qi] = exact.id;
                      usedQIds.add(exact.id);
                    }
                  }
                  for (let qi = 0; qi < bulkPreview.questions.length; qi++) {
                    if (resolvedIds[qi]) continue;
                    const q = bulkPreview.questions[qi];
                    const positional = gr.questions[qi];
                    if (positional?.id && positional.type === q.type && !usedQIds.has(positional.id)) {
                      resolvedIds[qi] = positional.id;
                      usedQIds.add(positional.id);
                    }
                  }
                  const nextQs = bulkPreview.questions.map((q, idx) =>
                    hydrateQuestion(
                      {
                        ...q,
                        id: resolvedIds[idx],
                        questionNumber: Math.min(200, Math.max(1, q.questionNumber || idx + 1)),
                      },
                      makeUid,
                    ),
                  );
                  return { ...gr, questions: nextQs };
                }
                const appended = bulkPreview.questions.map((q, idx) =>
                  hydrateQuestion(
                    {
                      ...q,
                      questionNumber: Math.min(
                        200,
                        Math.max(1, q.questionNumber || bulkStartNumber + idx),
                      ),
                    },
                    makeUid,
                  ),
                );
                return { ...gr, questions: [...gr.questions, ...appended] };
              }),
            }
          : s,
      ),
    );
    setBulkGroupUid(null);
    setBulkQuestionsText("");
    setBulkAnswersText("");
  }

  function addUploadingKey(key: string) {
    setUploadingKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  function removeUploadingKey(key: string) {
    setUploadingKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }

  async function uploadFile(file: File, category: "AUDIO" | "IMAGE", signal: AbortSignal) {
    const targetFile = category === "IMAGE" ? (await compressImageFile(file)).file : file;
    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const fd = new FormData();
    fd.append("file", targetFile);
    fd.append("category", category);
    if (category === "AUDIO") {
      fd.append("autoTranscribe", String(autoTranscribeAudio));
    }
    const res = await fetch("/api/files/upload", { method: "POST", body: fd, signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? t.ielts.uploadFailed);
    return {
      ...(data.file as { id: string; originalName: string }),
      transcriptQueued: Boolean(data.transcriptQueued),
    };
  }

  async function handleSectionAudio(skill: IeltsSkillKey, file: File | undefined) {
    if (!file) return;
    const key = `section-audio:${skill}`;
    setError(null);
    const controller = new AbortController();
    uploadControllersRef.current.add(controller);
    addUploadingKey(key);
    try {
      const up = await uploadFile(file, "AUDIO", controller.signal);
      if (controller.signal.aborted || !mountedRef.current) return;
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill ? { ...s, audioFileId: up.id, audioName: up.originalName } : s,
        ),
      );
      if (up.transcriptQueued) {
        setTranscriptRefreshKey((k) => k + 1);
      }
    } catch (e) {
      if (isAbortError(e) || controller.signal.aborted || !mountedRef.current) return;
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    } finally {
      uploadControllersRef.current.delete(controller);
      if (mountedRef.current) removeUploadingKey(key);
    }
  }

  async function handleGroupImage(
    skill: IeltsSkillKey,
    groupUid: string,
    file: File | undefined,
  ) {
    if (!file) return;
    const key = `group-img:${groupUid}`;
    setError(null);
    const controller = new AbortController();
    uploadControllersRef.current.add(controller);
    addUploadingKey(key);
    try {
      const up = await uploadFile(file, "IMAGE", controller.signal);
      if (controller.signal.aborted || !mountedRef.current) return;
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((g) =>
                  g._uid === groupUid
                    ? { ...g, mediaFileId: up.id, mediaFileName: up.originalName }
                    : g,
                ),
              }
            : s,
        ),
      );
    } catch (e) {
      if (isAbortError(e) || controller.signal.aborted || !mountedRef.current) return;
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    } finally {
      uploadControllersRef.current.delete(controller);
      if (mountedRef.current) removeUploadingKey(key);
    }
  }

  async function handleGroupAudio(
    skill: IeltsSkillKey,
    groupUid: string,
    file: File | undefined,
  ) {
    if (!file) return;
    const key = `group-audio:${groupUid}`;
    setError(null);
    const controller = new AbortController();
    uploadControllersRef.current.add(controller);
    addUploadingKey(key);
    try {
      const up = await uploadFile(file, "AUDIO", controller.signal);
      if (controller.signal.aborted || !mountedRef.current) return;
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((g) =>
                  g._uid === groupUid
                    ? { ...g, audioFileId: up.id, audioFileName: up.originalName }
                    : g,
                ),
              }
            : s,
        ),
      );
      if (up.transcriptQueued) {
        setTranscriptRefreshKey((k) => k + 1);
      }
    } catch (e) {
      if (isAbortError(e) || controller.signal.aborted || !mountedRef.current) return;
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    } finally {
      uploadControllersRef.current.delete(controller);
      if (mountedRef.current) removeUploadingKey(key);
    }
  }

  async function handleSave(targetStatus: "DRAFT" | "PUBLISHED") {
    if (busyMode !== null || hasActiveUploads) return;
    setSaveSuccess(null);
    if (!title.trim()) {
      setDetailsOpen(true);
      setError(t.ielts.titleRequiredError);
      return;
    }
    if (title.trim().length < 3) {
      setDetailsOpen(true);
      setError(t.ielts.titleMinLengthError);
      return;
    }
    if (audienceScope === "CLASSROOM" && !audienceClassroomId) {
      setDetailsOpen(true);
      setError(t.audience.selectClassroomError);
      return;
    }
    if (audienceScope === "DIRECT_STUDENT" && !audienceStudentId) {
      setDetailsOpen(true);
      setError(t.audience.selectStudentError);
      return;
    }
    for (let si = 0; si < sections.length; si++) {
      const s = sections[si];
      for (const g of s.groups) {
        for (let qi = 0; qi < g.questions.length; qi++) {
          const q = g.questions[qi];
          if (!EDITABLE_OPTION_TYPES.has(q.type)) continue;
          const validOpts = q.options
            .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
            .filter((o) => o.key && o.label);
          const uniqueKeys = new Set(validOpts.map((o) => o.key.toLowerCase()));
          if (validOpts.length < 2 || uniqueKeys.size !== validOpts.length) {
            setActiveSkillIdx(si);
            setDurationDraft(null);
            setCollapsedGroups((prev) => (prev[g._uid] ? { ...prev, [g._uid]: false } : prev));
            const qNum = q.questionNumber || qi + 1;
            setError(`${skillLabels[s.skill]} · Q${qNum}: ${t.ielts.optionsValidationError}`);
            return;
          }
        }
      }
    }
    setBusyMode(targetStatus);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        description,
        module: moduleType,
        status: targetStatus,
        audienceScope,
        audienceClassroomId: audienceScope === "CLASSROOM" ? audienceClassroomId || null : null,
        audienceStudentId: audienceScope === "DIRECT_STUDENT" ? audienceStudentId || null : null,
        sections: sections.map((s) => {
          const effectiveAudioMode: ListeningAudioMode =
            s.skill === "LISTENING" && s.audioMode === "PER_SECTION" ? "PER_SECTION" : "SINGLE";
          const safeDurationMin =
            Number.isFinite(s.durationMin) && s.durationMin >= 1
              ? Math.min(180, Math.round(s.durationMin))
              : 30;
          return {
            ...(s.id ? { id: s.id } : {}),
            skill: s.skill,
            durationSec: Math.min(10800, Math.max(60, safeDurationMin * 60)),
            audioMode: effectiveAudioMode,
            audioFileId: effectiveAudioMode === "PER_SECTION" ? null : s.audioFileId,
            instructions: s.instructions,
            transcript: s.skill === "LISTENING" ? s.transcript?.trim() || null : null,
            groups: s.groups.map((g) => ({
              ...(g.id ? { id: g.id } : {}),
              title: g.title,
              instructions: g.instructions,
              passageText: g.passageText.trim() || null,
              mediaFileId: g.mediaFileId,
              audioFileId:
                s.skill === "LISTENING" && effectiveAudioMode === "PER_SECTION"
                  ? g.audioFileId ?? null
                  : null,
              promptMeta: clampPromptMeta(s.skill, g.promptMeta),
              questions: g.questions.map((q, qi) => {
                const parsedMaxWords =
                  TEXT_COMPLETION_TYPES.has(q.type) && q.maxWords.trim()
                    ? Number(q.maxWords)
                    : NaN;
                const safeMaxWords =
                  Number.isFinite(parsedMaxWords) && parsedMaxWords >= 1
                    ? Math.min(10, Math.round(parsedMaxWords))
                    : null;
                const parsedPoints = Number(q.points);
                const fallbackPoints = s.skill === "WRITING" || s.skill === "SPEAKING" ? 9 : 1;
                const safePoints =
                  Number.isFinite(parsedPoints) && parsedPoints > 0
                    ? Math.min(100, parsedPoints)
                    : fallbackPoints;
                const safeQNum = Math.min(
                  200,
                  Math.max(
                    1,
                    Number.isFinite(q.questionNumber) && q.questionNumber > 0
                      ? Math.floor(q.questionNumber)
                      : qi + 1,
                  ),
                );
                return {
                  ...(q.id ? { id: q.id } : {}),
                  questionNumber: safeQNum,
                  type: q.type,
                  prompt: q.prompt.trim() || "Question",
                  options:
                    q.type === "TRUE_FALSE_NOT_GIVEN"
                      ? [
                          { key: "TRUE", label: "TRUE" },
                          { key: "FALSE", label: "FALSE" },
                          { key: "NOT GIVEN", label: "NOT GIVEN" },
                        ]
                      : q.type === "YES_NO_NOT_GIVEN"
                        ? [
                            { key: "YES", label: "YES" },
                            { key: "NO", label: "NO" },
                            { key: "NOT GIVEN", label: "NOT GIVEN" },
                          ]
                        : EDITABLE_OPTION_TYPES.has(q.type)
                          ? q.options
                              .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
                              .filter((o) => o.key && o.label)
                              .slice(0, 30)
                          : [],
                  acceptedAnswers: parseCanonicalAcceptedAnswers(
                    q.type,
                    q.acceptedAnswersText,
                    q.options,
                  ),
                  maxWords: safeMaxWords,
                  points: safePoints,
                  explanation: q.explanation.trim() || null,
                };
              }),
            })),
          };
        }),
      };

      const url = mode === "edit" && testId ? `/api/ielts/tests/${testId}` : "/api/ielts/tests";
      const method = mode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.test?.id) {
        setError(data?.error ?? t.ielts.saveTestFailed);
        return;
      }
      clearBuilderDraft(draftKey);
      setPendingDraft(null);
      setDirty(false);
      if (targetStatus === "DRAFT") {
        if (mode === "edit") {
          setSaveSuccess(t.exercises.draftSaved);
        } else {
          router.push(`/ielts/${data.test.id}/edit`);
        }
      } else {
        router.push(`/ielts/${data.test.id}`);
      }
      router.refresh();
    } catch {
      setError(t.ielts.saveTestFailed);
    } finally {
      setBusyMode(null);
    }
  }

  function getPassageFieldLabel(skill: IeltsSkillKey): string {
    if (skill === "LISTENING") return t.ielts.listeningNotesPromptLabel;
    if (skill === "READING") return t.ielts.readingPassageLabel;
    if (skill === "WRITING") return t.ielts.writingPromptLabel;
    return t.ielts.speakingCueCardLabel;
  }

  return (
    <div className="space-y-6">
      {/* Header with clean, uniform 40px action bar */}
      <PageHeader
        eyebrow={t.ielts.builderEyebrow}
        title={mode === "edit" ? t.ielts.editTestTitle : t.ielts.createTestTitle}
        subtitle={t.ielts.builderSubtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {dirty && (
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
                {t.ielts.unsavedChangesBadge}
              </span>
            )}
            <button
              type="button"
              disabled={busyMode !== null}
              onClick={() => setImportOpen(true)}
              className="vibe-btn-secondary"
            >
              <Upload className="h-4 w-4" />
              <span>{t.ielts.importMockTestBtn}</span>
            </button>

            <button
              type="button"
              disabled={busyMode !== null || hasActiveUploads}
              onClick={() => void handleSave("DRAFT")}
              className="vibe-btn-secondary"
            >
              <FileText className="h-4 w-4" />
              <span>{busyMode === "DRAFT" ? t.ielts.savingStatus : t.ielts.saveDraftBtn}</span>
            </button>

            <button
              type="button"
              disabled={busyMode !== null || hasActiveUploads}
              onClick={() => void handleSave("PUBLISHED")}
              className="vibe-btn-primary"
            >
              <Save className="h-4 w-4" />
              <span>
                {busyMode === "PUBLISHED"
                  ? t.ielts.savingStatus
                  : mode === "edit" && currentStatus === "PUBLISHED"
                    ? t.ielts.saveChangesBtn
                    : t.ielts.publishMockTestBtn}
              </span>
            </button>

            {mode === "edit" && testId && (
              <div className="relative" ref={moreMenuRef}>
                <button
                  ref={moreTriggerRef}
                  type="button"
                  aria-label={t.ielts.moreActionsLabel}
                  title={t.ielts.moreActionsLabel}
                  aria-haspopup="menu"
                  aria-expanded={moreMenuOpen}
                  disabled={busyMode !== null}
                  onClick={() => setMoreMenuOpen((prev) => !prev)}
                  onKeyDown={(e) => {
                    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !moreMenuOpen) {
                      e.preventDefault();
                      setMoreMenuOpen(true);
                    }
                  }}
                  className="vibe-icon-btn"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {moreMenuOpen && (
                  <div
                    ref={moreMenuPanelRef}
                    role="menu"
                    aria-label={t.ielts.moreActionsLabel}
                    onKeyDown={handleMoreMenuKeyDown}
                    className="absolute right-0 z-30 mt-1.5 w-48 overflow-hidden rounded-xl border border-vibe-border bg-vibe-surface py-1 shadow-xl"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleDuplicate()}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-vibe-ink transition hover:bg-vibe-muted"
                    >
                      <Copy className="h-4 w-4 text-vibe-sub" />
                      <span>{t.ielts.duplicateTestBtn}</span>
                    </button>
                    <a
                      role="menuitem"
                      href={`/api/ielts/tests/${testId}/export`}
                      onClick={() => setMoreMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-vibe-ink transition hover:bg-vibe-muted"
                    >
                      <Download className="h-4 w-4 text-vibe-sub" />
                      <span>{t.ielts.exportTestBtn}</span>
                    </a>
                    <div className="my-1 border-t border-vibe-border" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setDeleteOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>{t.common.delete}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        }
      />

      {hasAttempts && <Alert variation="info">{t.ielts.hasAttemptsWarning}</Alert>}
      {saveSuccess && (
        <Alert variation="success" isDismissible onDismiss={() => setSaveSuccess(null)}>
          {saveSuccess}
        </Alert>
      )}
      {importSuccess && (
        <Alert variation="success" isDismissible onDismiss={() => setImportSuccess(null)}>
          {t.ielts.importedIntoBuilderMsg} ({importSuccess})
        </Alert>
      )}
      {error && (
        <Alert variation="error" isDismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}
      {pendingDraft && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/80 px-4 py-3 dark:border-amber-800/60 dark:bg-amber-950/40"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-bold text-amber-900 dark:text-amber-200">
              {t.builderDraft.foundTitle}
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-300">
              {t.builderDraft.foundDesc}{" "}
              <span className="font-tabular font-semibold">
                ({t.builderDraft.savedAtLabel}:{" "}
                {formatDateTime(new Date(pendingDraft.savedAt), locale)})
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreDraft}
              className="vibe-btn-primary vibe-btn-sm"
            >
              {t.builderDraft.restoreBtn}
            </button>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              {t.builderDraft.discardBtn}
            </button>
          </div>
        </div>
      )}

      {/* STEP 1: TEST DETAILS & INCLUDED SKILLS (Collapsible in Edit Mode) */}
      <section className="rounded-2xl border border-vibe-border bg-vibe-surface shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="vibe-nav-active flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold">
              1
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-vibe-ink">{t.ielts.stepSetupTitle}</h2>
                {mode === "edit" && (
                  <Badge size="small" variation={currentStatus === "DRAFT" ? "warning" : "success"}>
                    {currentStatus === "DRAFT" ? t.ielts.draftBadge : t.ielts.publishedBadge}
                  </Badge>
                )}
              </div>
              {!detailsOpen && (
                <p className="mt-0.5 truncate text-xs text-vibe-sub">
                  <strong className="font-semibold text-vibe-ink">{title || t.ielts.testTitlePh}</strong>
                  {" · "}
                  {moduleType === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule}
                  {" · "}
                  {sections.map((s) => skillLabels[s.skill]).join(", ")}
                  {" · "}
                  {totalQuestionCount}{" "}
                  {pickCountUnit(totalQuestionCount, t.ielts.itemUnitSingular, t.ielts.itemsUnit, locale)}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{detailsOpen ? t.ielts.hideDetailsBtn : t.ielts.editDetailsBtn}</span>
            {detailsOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {detailsOpen && (
          <div className="space-y-5 border-t border-vibe-border px-5 py-5">
            <div className="grid items-end gap-4 md:grid-cols-3 [&>*]:min-w-0">
              <div className="md:col-span-2">
                <label className={FIELD_LABEL_CLS} htmlFor="ielts-test-title">
                  {t.ielts.testTitleLabel} <span className="text-red-500">*</span>
                </label>
                <input
                  id="ielts-test-title"
                  type="text"
                  required
                  placeholder={t.ielts.testTitlePh}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    markDirty();
                  }}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL_CLS} htmlFor="ielts-test-module">
                  {t.ielts.moduleLabel}
                </label>
                <select
                  id="ielts-test-module"
                  value={moduleType}
                  onChange={(e) => {
                    setModuleType(e.target.value as "ACADEMIC" | "GENERAL_TRAINING");
                    markDirty();
                  }}
                  className={SELECT_CLS}
                >
                  <option value="ACADEMIC">{t.ielts.academicModule}</option>
                  <option value="GENERAL_TRAINING">{t.ielts.generalModule}</option>
                </select>
              </div>
            </div>

            <div>
              <label className={FIELD_LABEL_CLS} htmlFor="ielts-test-desc">
                {t.ielts.descriptionLabel}
              </label>
              <textarea
                id="ielts-test-desc"
                rows={2}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  markDirty();
                }}
                className={TEXTAREA_CLS}
              />
            </div>

            <AudienceSelector
              scope={audienceScope}
              classroomId={audienceClassroomId}
              studentId={audienceStudentId}
              classrooms={classrooms}
              students={students}
              onScopeChange={(val) => {
                setAudienceScope(val);
                markDirty();
              }}
              onClassroomChange={(val) => {
                setAudienceClassroomId(val);
                markDirty();
              }}
              onStudentChange={(val) => {
                setAudienceStudentId(val);
                markDirty();
              }}
            />

            {/* Single unified Skill Picker (replaces redundant preset + checkbox bars) */}
            <div className="space-y-2.5 border-t border-vibe-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-vibe-ink">
                    {t.ielts.testFormatLabel}
                  </div>
                  <p className="text-xs text-vibe-sub">{t.ielts.testFormatHint}</p>
                </div>
                {sections.length < 4 && (
                  <button
                    type="button"
                    onClick={() => applySkillSelection([...SKILL_ORDER])}
                    className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
                  >
                    {t.ielts.selectAllSkillsBtn}
                  </button>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {SKILL_ORDER.map((sk) => {
                  const active = selectedSkills.has(sk);
                  const onlyOneLeft = active && sections.length === 1;
                  const Icon = SKILL_ICONS[sk];
                  const count = questionCountBySkill[sk] ?? 0;

                  return (
                    <div
                      key={sk}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition sm:py-2.5 ${
                        active
                          ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))]"
                          : "border-vibe-border bg-vibe-canvas opacity-75 hover:opacity-100"
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        disabled={onlyOneLeft}
                        onClick={() => toggleSkill(sk)}
                        className={`flex min-h-[40px] min-w-0 flex-1 items-center gap-2.5 text-left sm:min-h-0 ${
                          onlyOneLeft ? "cursor-default" : "cursor-pointer"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                            active
                              ? "border-vibe-primary bg-vibe-primary text-white"
                              : "border-vibe-border bg-vibe-surface"
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                        </span>
                        <Icon className="h-4 w-4 shrink-0 text-vibe-brand" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-vibe-ink">
                            {skillLabels[sk]}
                          </div>
                          {active && (
                            <div className="font-tabular text-[11px] text-vibe-sub">
                              {count}{" "}
                              {pickCountUnit(count, t.ielts.itemUnitSingular, t.ielts.itemsUnit, locale)}
                            </div>
                          )}
                        </div>
                      </button>

                      {!(sections.length === 1 && sections[0]?.skill === sk) && (
                        <button
                          type="button"
                          onClick={() => applySkillSelection([sk], sk)}
                          className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-md px-2.5 py-1 text-xs font-semibold text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink sm:min-h-0 sm:px-2 sm:text-[11px]"
                        >
                          {t.ielts.onlyThisSkillBtn}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* STEP 2: SECTIONS & QUESTIONS WORKSPACE */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="vibe-nav-active flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold">
              2
            </span>
            <h2 className="text-sm font-bold text-vibe-ink">{t.ielts.stepContentTitle}</h2>
          </div>

          {/* Segmented Skill Tabs */}
          <div
            className="vibe-segmented vibe-segmented-md flex-wrap"
            role="tablist"
            aria-label={t.ielts.stepContentTitle}
            onKeyDown={(e) => {
              if (!activeSection) return;
              handleTabListKeyDown(
                e,
                sections.map((s) => s.skill),
                activeSection.skill,
                (skill) => {
                  const nextIdx = sections.findIndex((s) => s.skill === skill);
                  if (nextIdx >= 0) {
                    setActiveSkillIdx(nextIdx);
                    setDurationDraft(null);
                  }
                },
              );
            }}
          >
            {sections.map((s, idx) => {
              const Icon = SKILL_ICONS[s.skill];
              const qCount = questionCountBySkill[s.skill] ?? 0;
              const isSelected = activeSkillIdx === idx;
              return (
                <button
                  key={s.skill}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => {
                    setActiveSkillIdx(idx);
                    setDurationDraft(null);
                  }}
                  className={`vibe-segmented-btn ${
                    isSelected ? "vibe-segmented-btn-active" : ""
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{skillLabels[s.skill]}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono font-tabular text-xs font-semibold ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-vibe-muted text-vibe-sub"
                    }`}
                  >
                    {qCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {activeSection && (
          <div className="space-y-4">
            {/* Active Section Settings Bar */}
            <div className="rounded-2xl border border-vibe-border bg-vibe-surface p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {/* Duration */}
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-vibe-sub" />
                    <label
                      htmlFor="ielts-section-duration"
                      className="text-xs font-semibold text-vibe-sub"
                    >
                      {t.ielts.durationMinLabel}
                    </label>
                    <input
                      id="ielts-section-duration"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={180}
                      className="vibe-input vibe-input-sm w-20 text-center font-mono font-tabular font-semibold"
                      value={durationDraft ?? String(activeSection.durationMin)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setDurationDraft(raw);
                        const parsed = Number(raw);
                        if (raw.trim() !== "" && Number.isFinite(parsed) && parsed > 0) {
                          updateSections((prev) =>
                            prev.map((s, i) =>
                              i === activeSkillIdx
                                ? { ...s, durationMin: Math.min(180, Math.max(1, Math.round(parsed))) }
                                : s,
                            ),
                          );
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number(durationDraft);
                        const fallback = Math.min(180, Math.max(1, activeSection.durationMin || 30));
                        const finalVal =
                          durationDraft !== null &&
                          durationDraft.trim() !== "" &&
                          Number.isFinite(parsed) &&
                          parsed >= 1
                            ? Math.min(180, Math.max(1, Math.round(parsed)))
                            : fallback;
                        updateSections((prev) =>
                          prev.map((s, i) =>
                            i === activeSkillIdx ? { ...s, durationMin: finalVal } : s,
                          ),
                        );
                        setDurationDraft(null);
                      }}
                    />
                  </div>

                  {/* Listening Audio Mode & Single-File Upload */}
                  {activeSection.skill === "LISTENING" && (
                    <>
                      <div className="hidden h-5 w-px bg-vibe-border sm:block" />
                      <div
                        className="vibe-segmented"
                        role="group"
                        aria-label={t.ielts.listeningAudioModeLabel}
                      >
                        {(["SINGLE", "PER_SECTION"] as const).map((am) => {
                          const current = activeSection.audioMode ?? "SINGLE";
                          return (
                            <button
                              key={am}
                              type="button"
                              aria-pressed={current === am}
                              onClick={() =>
                                updateSections((prev) =>
                                  prev.map((s, i) =>
                                    i === activeSkillIdx ? { ...s, audioMode: am } : s,
                                  ),
                                )
                              }
                              className={`vibe-segmented-btn ${
                                current === am ? "vibe-segmented-btn-active" : ""
                              }`}
                            >
                              {am === "SINGLE"
                                ? t.ielts.audioModeSingle
                                : t.ielts.audioModePerSection}
                            </button>
                          );
                        })}
                      </div>

                      {(activeSection.audioMode ?? "SINGLE") === "SINGLE" ? (
                        <div className="flex items-center gap-1.5">
                          <label className="vibe-btn-secondary vibe-btn-sm max-w-[230px] cursor-pointer">
                            <Upload className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">
                              {uploadingKeys.has(`section-audio:${activeSection.skill}`)
                                ? t.ielts.uploadingFileLabel
                                : activeSection.audioName ?? t.ielts.uploadAudioLabel}
                            </span>
                            <input
                              type="file"
                              accept="audio/*"
                              disabled={uploadingKeys.has(`section-audio:${activeSection.skill}`)}
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                void handleSectionAudio(activeSection.skill, file);
                              }}
                            />
                          </label>
                          {activeSection.audioFileId && (
                            <button
                              type="button"
                              aria-label={t.ielts.removeAudioLabel}
                              title={t.ielts.removeAudioLabel}
                              onClick={() =>
                                updateSections((prev) =>
                                  prev.map((s, i) =>
                                    i === activeSkillIdx
                                      ? { ...s, audioFileId: null, audioName: null }
                                      : s,
                                  ),
                                )
                              }
                              className={ICON_BTN_DANGER_CLS}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-xs font-semibold text-vibe-sub">
                          <Headphones className="h-3.5 w-3.5 text-vibe-secondary" />
                          <span className="font-mono font-tabular">
                            {activeSectionAudioCount}/{activeSection.groups.length}
                          </span>{" "}
                          {t.ielts.sectionsWithAudioUnit}
                        </span>
                      )}
                    </>
                  )}
                </div>

                {/* Right-aligned uniform small actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {activeSection.groups.length > 1 &&
                    consolidatedGroupCount < activeSection.groups.length && (
                      <button
                        type="button"
                        onClick={consolidateActiveSection}
                        className="vibe-btn-primary vibe-btn-sm"
                      >
                        <Merge className="h-3.5 w-3.5" />
                        <span>
                          {t.ielts.consolidatePartsBtn} ({activeSection.groups.length} →{" "}
                          {consolidatedGroupCount})
                        </span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={autoNumberActiveSection}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <ListOrdered className="h-3.5 w-3.5" />
                    <span>{t.ielts.autoNumberBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSections((prev) =>
                        prev.map((s, i) =>
                          i === activeSkillIdx
                            ? {
                                ...s,
                                groups: [
                                  ...s.groups,
                                  {
                                    _uid: makeUid("g"),
                                    title: `${
                                      s.skill === "READING"
                                        ? "Passage"
                                        : s.skill === "WRITING"
                                          ? "Task"
                                          : "Part"
                                    } ${s.groups.length + 1}`,
                                    instructions: "",
                                    passageText: "",
                                    mediaFileId: null,
                                    mediaFileName: null,
                                    audioFileId: null,
                                    audioFileName: null,
                                    promptMeta:
                                      s.skill === "WRITING"
                                        ? {
                                            minWords: s.groups.length === 0 ? 150 : 250,
                                            recommendedMinutes: s.groups.length === 0 ? 20 : 40,
                                          }
                                        : s.skill === "SPEAKING"
                                          ? {
                                              part: Math.min(3, s.groups.length + 1),
                                              prepSec: 0,
                                              talkSec: 60,
                                            }
                                          : null,
                                    questions: [
                                      {
                                        _uid: makeUid("q"),
                                        questionNumber: getNextQuestionNumber(s),
                                        type:
                                          s.skill === "WRITING"
                                            ? "FREE_WRITING"
                                            : s.skill === "SPEAKING"
                                              ? "SPEAKING_AUDIO"
                                              : "SHORT_ANSWER",
                                        prompt: "",
                                        options: [],
                                        acceptedAnswersText: "",
                                        maxWords: "",
                                        points:
                                          s.skill === "WRITING" || s.skill === "SPEAKING"
                                            ? "9"
                                            : "1",
                                        explanation: "",
                                      },
                                    ],
                                  },
                                ],
                              }
                            : s,
                        ),
                      )
                    }
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.ielts.addGroupPassage}</span>
                  </button>
                </div>
              </div>

              {/* Listening Single-Audio Player + Collapsible Transcript */}
              {activeSection.skill === "LISTENING" && (
                <div className="mt-3 space-y-3 border-t border-vibe-border pt-3">
                  {(activeSection.audioMode ?? "SINGLE") === "SINGLE" &&
                    activeSection.audioFileId && (
                      <audio
                        controls
                        src={`/api/files/${activeSection.audioFileId}`}
                        className="h-9 w-full max-w-lg"
                      />
                    )}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        aria-expanded={transcriptOpen}
                        onClick={() => setTranscriptOpen((prev) => !prev)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-vibe-sub transition hover:text-vibe-ink sm:min-h-0"
                      >
                        {transcriptOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        <span>{t.ielts.transcriptToggleLabel}</span>
                        {activeSection.transcript?.trim() && (
                          <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                            {t.ielts.transcriptAddedBadge}
                          </Badge>
                        )}
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        {transcriptionEnabled && (
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-vibe-sub transition hover:text-vibe-ink">
                            <input
                              type="checkbox"
                              checked={autoTranscribeAudio}
                              onChange={(e) => setAutoTranscribeAudio(e.target.checked)}
                              className="h-3.5 w-3.5 rounded border-vibe-border accent-[var(--vibe-primary)]"
                            />
                            <span>{t.ielts.autoTranscribeAudioLabel}</span>
                          </label>
                        )}
                        {listeningAudioOptions.length > 0 && (
                          <select
                            aria-label={t.ielts.transcriptAudioSelectLabel}
                            value={effectiveTranscriptTarget}
                            onChange={(e) => {
                              setSelectedTranscriptTarget(e.target.value);
                              setTranscriptOpen(true);
                            }}
                            className="vibe-select vibe-select-sm w-auto max-w-[300px]"
                          >
                            {listeningAudioOptions.map((opt) => (
                              <option key={opt.fileId} value={opt.fileId}>
                                {opt.label}
                              </option>
                            ))}
                            <option value="__PLAIN_TEXT__">
                              {isActiveListeningPerSection
                                ? t.ielts.transcriptAllCombinedOption
                                : t.ielts.transcriptPlainTextOption}
                            </option>
                          </select>
                        )}

                        {transcriptionEnabled &&
                          (isActiveListeningPerSection
                            ? listeningAudioOptions.length >= 2 ||
                              effectiveTranscriptTarget === "__PLAIN_TEXT__"
                            : Boolean(activeSection.audioFileId) &&
                              effectiveTranscriptTarget === "__PLAIN_TEXT__") &&
                          listeningAudioOptions.length > 0 && (
                            <button
                              type="button"
                              disabled={transcribingListening}
                              onClick={() => void handleGenerateListeningTranscript()}
                              className="vibe-btn-secondary vibe-btn-sm disabled:opacity-60"
                            >
                              {transcribingListening ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {transcribingListening
                                  ? t.transcript.generatingBtn
                                  : isActiveListeningPerSection && listeningAudioOptions.length >= 2
                                    ? t.ielts.generateAllTranscriptsBtn
                                    : t.transcript.generateBtn}
                              </span>
                            </button>
                          )}
                      </div>
                    </div>

                    {transcriptStatusMsg && (
                      <div
                        role="status"
                        aria-live="polite"
                        className="mt-2 flex items-center gap-2 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs text-vibe-sub"
                      >
                        {transcribingListening && (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-vibe-brand" />
                        )}
                        <span>{transcriptStatusMsg}</span>
                      </div>
                    )}

                    {transcriptOpen && (
                      <div className="mt-2.5">
                        {selectedTranscriptAudioOption ? (
                          <SyncedTranscriptPanel
                            key={`${selectedTranscriptAudioOption.fileId}-${transcriptRefreshKey}`}
                            fileAssetId={selectedTranscriptAudioOption.fileId}
                            canManage
                            transcriptionEnabled={transcriptionEnabled}
                            vocabEnabled={false}
                            compact
                          />
                        ) : (
                          <textarea
                            rows={5}
                            aria-label={t.ielts.transcriptPh}
                            placeholder={t.ielts.transcriptPh}
                            value={activeSection.transcript ?? ""}
                            onChange={(e) =>
                              updateSections((prev) =>
                                prev.map((s, i) =>
                                  i === activeSkillIdx ? { ...s, transcript: e.target.value } : s,
                                ),
                              )
                            }
                            className={`${TEXTAREA_CLS} bg-vibe-canvas`}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Part / Passage / Task Cards */}
            {activeSection.groups.map((g, gi) => {
              const collapseKey = g._uid;
              const isCollapsed = Boolean(collapsedGroups[collapseKey]);
              const isObjectiveSkill =
                activeSection.skill === "LISTENING" || activeSection.skill === "READING";
              const allowedTypes =
                activeSection.skill === "WRITING"
                  ? WRITING_Q_TYPES
                  : activeSection.skill === "SPEAKING"
                    ? SPEAKING_Q_TYPES
                    : OBJECTIVE_Q_TYPES;
              const isGroupAudioUploading = uploadingKeys.has(`group-audio:${g._uid}`);
              const isGroupImgUploading = uploadingKeys.has(`group-img:${g._uid}`);

              return (
                <div
                  key={g._uid}
                  className="overflow-hidden rounded-2xl border border-vibe-border bg-vibe-surface shadow-2xs"
                >
                  {/* Group Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-vibe-border bg-vibe-canvas/60 px-4 py-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        aria-label={
                          isCollapsed ? t.ielts.expandPartLabel : t.ielts.collapsePartLabel
                        }
                        title={
                          isCollapsed ? t.ielts.expandPartLabel : t.ielts.collapsePartLabel
                        }
                        onClick={() =>
                          setCollapsedGroups((prev) => ({
                            ...prev,
                            [collapseKey]: !prev[collapseKey],
                          }))
                        }
                        className={ICON_BTN_CLS}
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <input
                        type="text"
                        aria-label={`${
                          activeSection.skill === "READING"
                            ? t.ielts.passageUnit
                            : activeSection.skill === "WRITING"
                              ? t.ielts.taskUnit
                              : t.ielts.partUnit
                        } ${gi + 1}`}
                        value={g.title}
                        onChange={(e) =>
                          updateSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi ? { ...gr, title: e.target.value } : gr,
                                    ),
                                  }
                                : s,
                            ),
                          )
                        }
                        className="vibe-input vibe-input-sm min-w-[180px] max-w-md flex-1 font-bold"
                      />

                      <span className="shrink-0 rounded-full border border-vibe-border bg-vibe-surface px-2.5 py-1 font-tabular text-xs font-semibold text-vibe-sub">
                        {formatQuestionRangeBadge(
                          g.questions,
                          t.ielts.itemUnitSingular,
                          t.ielts.itemsUnit,
                          locale,
                        )}
                      </span>
                    </div>

                    {/* Uniform Part Toolbar */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeSection.skill === "LISTENING" &&
                        activeSection.audioMode === "PER_SECTION" && (
                          <div className="flex items-center gap-1">
                            <label className="vibe-btn-secondary vibe-btn-sm max-w-[190px] cursor-pointer">
                              <Headphones className="h-3.5 w-3.5 shrink-0 text-vibe-secondary" />
                              <span className="truncate">
                                {isGroupAudioUploading
                                  ? t.ielts.uploadingFileLabel
                                  : g.audioFileName ?? t.ielts.uploadSectionAudioLabel}
                              </span>
                              <input
                                type="file"
                                accept="audio/*"
                                disabled={isGroupAudioUploading}
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  void handleGroupAudio(activeSection.skill, g._uid, file);
                                }}
                              />
                            </label>
                            {g.audioFileId && (
                              <button
                                type="button"
                                aria-label={t.ielts.removeAudioLabel}
                                title={t.ielts.removeAudioLabel}
                                onClick={() =>
                                  updateSections((prev) =>
                                    prev.map((s, si) =>
                                      si === activeSkillIdx
                                        ? {
                                            ...s,
                                            groups: s.groups.map((gr, i) =>
                                              i === gi
                                                ? { ...gr, audioFileId: null, audioFileName: null }
                                                : gr,
                                            ),
                                          }
                                        : s,
                                    ),
                                  )
                                }
                                className={ICON_BTN_DANGER_CLS}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}

                      <label className="vibe-btn-secondary vibe-btn-sm max-w-[190px] cursor-pointer">
                        <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {isGroupImgUploading
                            ? t.ielts.uploadingFileLabel
                            : g.mediaFileName ?? t.ielts.attachChartMap}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isGroupImgUploading}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            void handleGroupImage(activeSection.skill, g._uid, file);
                          }}
                        />
                      </label>

                      {activeSection.groups.length > 1 && (
                        <>
                          {gi > 0 && (
                            <button
                              type="button"
                              title={t.ielts.mergeWithPrevBtn}
                              aria-label={t.ielts.mergeWithPrevBtn}
                              onClick={() => mergeGroupWithPrevious(gi)}
                              className="vibe-btn-secondary vibe-btn-sm"
                            >
                              <Merge className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">{t.ielts.mergeWithPrevShort}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={gi === 0}
                            aria-label={t.ielts.moveUpLabel}
                            title={t.ielts.moveUpLabel}
                            onClick={() => moveGroup(gi, -1)}
                            className={ICON_BTN_CLS}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={gi === activeSection.groups.length - 1}
                            aria-label={t.ielts.moveDownLabel}
                            title={t.ielts.moveDownLabel}
                            onClick={() => moveGroup(gi, 1)}
                            className={ICON_BTN_CLS}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={t.common.delete}
                            title={t.common.delete}
                            onClick={() =>
                              updateSections((prev) =>
                                prev.map((s, si) =>
                                  si === activeSkillIdx
                                    ? { ...s, groups: s.groups.filter((_, i) => i !== gi) }
                                    : s,
                                ),
                              )
                            }
                            className={ICON_BTN_DANGER_CLS}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="space-y-5 p-5">
                      {/* Inline Media Previews (Per-Section Audio + Diagram/Chart Image) */}
                      {((activeSection.skill === "LISTENING" &&
                        activeSection.audioMode === "PER_SECTION" &&
                        g.audioFileId) ||
                        g.mediaFileId) && (
                        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                          {activeSection.skill === "LISTENING" &&
                            activeSection.audioMode === "PER_SECTION" &&
                            g.audioFileId && (
                              <audio
                                controls
                                src={`/api/files/${g.audioFileId}`}
                                className="h-9 min-w-[240px] flex-1 max-w-md"
                              />
                            )}
                          {g.mediaFileId && (
                            <div className="flex items-center gap-3 rounded-lg border border-vibe-border bg-vibe-surface p-2 pr-3">
                              <VibeZoomableImage
                                src={`/api/files/${g.mediaFileId}`}
                                alt={g.mediaFileName ?? g.title}
                                className="h-14 w-20 rounded object-cover"
                                containerClassName="shrink-0 rounded"
                              />
                              <div className="min-w-0">
                                <div className="max-w-[180px] truncate text-xs font-semibold text-vibe-ink">
                                  {g.mediaFileName ?? t.ielts.diagramMapTab}
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSections((prev) =>
                                      prev.map((s, si) =>
                                        si === activeSkillIdx
                                          ? {
                                              ...s,
                                              groups: s.groups.map((gr, i) =>
                                                i === gi
                                                  ? { ...gr, mediaFileId: null, mediaFileName: null }
                                                  : gr,
                                              ),
                                            }
                                          : s,
                                      ),
                                    )
                                  }
                                  className="mt-1 inline-flex min-h-[40px] items-center text-xs font-semibold text-red-600 hover:underline dark:text-red-400 sm:min-h-0"
                                >
                                  {t.common.delete}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Writing / Speaking Timing Metadata */}
                      {activeSection.skill === "WRITING" && (
                        <div className="grid max-w-md gap-4 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`ielts-g-${g._uid}-min-words`}
                              className={FIELD_LABEL_CLS}
                            >
                              {t.ielts.minWordsLabel}
                            </label>
                            <input
                              id={`ielts-g-${g._uid}-min-words`}
                              type="number"
                              inputMode="numeric"
                              min={50}
                              max={1000}
                              placeholder="150"
                              value={
                                typeof g.promptMeta?.minWords === "number"
                                  ? String(g.promptMeta.minWords)
                                  : ""
                              }
                              onChange={(e) =>
                                updateGroupMeta(
                                  gi,
                                  "minWords",
                                  e.target.value !== "" ? Number(e.target.value) : undefined,
                                  { min: 50, max: 1000 },
                                )
                              }
                              onBlur={() => {
                                if (typeof g.promptMeta?.minWords === "number") {
                                  updateGroupMeta(gi, "minWords", g.promptMeta.minWords, {
                                    min: 50,
                                    max: 1000,
                                    clampMin: true,
                                  });
                                }
                              }}
                              className={`${INPUT_CLS} tabular-nums`}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`ielts-g-${g._uid}-rec-mins`}
                              className={FIELD_LABEL_CLS}
                            >
                              {t.ielts.recommendedMinsLabel}
                            </label>
                            <input
                              id={`ielts-g-${g._uid}-rec-mins`}
                              type="number"
                              inputMode="numeric"
                              min={5}
                              max={120}
                              placeholder="20"
                              value={
                                typeof g.promptMeta?.recommendedMinutes === "number"
                                  ? String(g.promptMeta.recommendedMinutes)
                                  : ""
                              }
                              onChange={(e) =>
                                updateGroupMeta(
                                  gi,
                                  "recommendedMinutes",
                                  e.target.value !== "" ? Number(e.target.value) : undefined,
                                  { min: 5, max: 120 },
                                )
                              }
                              onBlur={() => {
                                if (typeof g.promptMeta?.recommendedMinutes === "number") {
                                  updateGroupMeta(
                                    gi,
                                    "recommendedMinutes",
                                    g.promptMeta.recommendedMinutes,
                                    { min: 5, max: 120, clampMin: true },
                                  );
                                }
                              }}
                              className={`${INPUT_CLS} tabular-nums`}
                            />
                          </div>
                        </div>
                      )}

                      {activeSection.skill === "SPEAKING" && (
                        <div className="grid max-w-md gap-4 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`ielts-g-${g._uid}-prep-sec`}
                              className={FIELD_LABEL_CLS}
                            >
                              {t.ielts.prepSecLabel}
                            </label>
                            <input
                              id={`ielts-g-${g._uid}-prep-sec`}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={300}
                              placeholder="60"
                              value={
                                typeof g.promptMeta?.prepSec === "number"
                                  ? String(g.promptMeta.prepSec)
                                  : ""
                              }
                              onChange={(e) =>
                                updateGroupMeta(
                                  gi,
                                  "prepSec",
                                  e.target.value !== "" ? Number(e.target.value) : undefined,
                                  { min: 0, max: 300 },
                                )
                              }
                              onBlur={() => {
                                if (typeof g.promptMeta?.prepSec === "number") {
                                  updateGroupMeta(gi, "prepSec", g.promptMeta.prepSec, {
                                    min: 0,
                                    max: 300,
                                    clampMin: true,
                                  });
                                }
                              }}
                              className={`${INPUT_CLS} tabular-nums`}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`ielts-g-${g._uid}-talk-sec`}
                              className={FIELD_LABEL_CLS}
                            >
                              {t.ielts.talkSecLabel}
                            </label>
                            <input
                              id={`ielts-g-${g._uid}-talk-sec`}
                              type="number"
                              inputMode="numeric"
                              min={15}
                              max={600}
                              placeholder="120"
                              value={
                                typeof g.promptMeta?.talkSec === "number"
                                  ? String(g.promptMeta.talkSec)
                                  : ""
                              }
                              onChange={(e) =>
                                updateGroupMeta(
                                  gi,
                                  "talkSec",
                                  e.target.value !== "" ? Number(e.target.value) : undefined,
                                  { min: 15, max: 600 },
                                )
                              }
                              onBlur={() => {
                                if (typeof g.promptMeta?.talkSec === "number") {
                                  updateGroupMeta(gi, "talkSec", g.promptMeta.talkSec, {
                                    min: 15,
                                    max: 600,
                                    clampMin: true,
                                  });
                                }
                              }}
                              className={`${INPUT_CLS} tabular-nums`}
                            />
                          </div>
                        </div>
                      )}

                      {/* Part Instructions (multi-line readable textarea) & Passage / Notes */}
                      <div className="grid gap-4">
                        <div>
                          <label
                            htmlFor={`ielts-g-${g._uid}-instructions`}
                            className={FIELD_LABEL_CLS}
                          >
                            {t.ielts.groupInstructionsLabel}
                          </label>
                          <textarea
                            id={`ielts-g-${g._uid}-instructions`}
                            rows={2}
                            placeholder={t.ielts.groupInstructionsPh}
                            value={g.instructions}
                            onChange={(e) =>
                              updateSections((prev) =>
                                prev.map((s, si) =>
                                  si === activeSkillIdx
                                    ? {
                                        ...s,
                                        groups: s.groups.map((gr, i) =>
                                          i === gi
                                            ? { ...gr, instructions: e.target.value }
                                            : gr,
                                        ),
                                      }
                                    : s,
                                ),
                              )
                            }
                            className={TEXTAREA_CLS}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`ielts-g-${g._uid}-passage`}
                            className={FIELD_LABEL_CLS}
                          >
                            {getPassageFieldLabel(activeSection.skill)}
                          </label>
                          <textarea
                            id={`ielts-g-${g._uid}-passage`}
                            rows={activeSection.skill === "READING" ? 7 : 5}
                            value={g.passageText}
                            onChange={(e) =>
                              updateSections((prev) =>
                                prev.map((s, si) =>
                                  si === activeSkillIdx
                                    ? {
                                        ...s,
                                        groups: s.groups.map((gr, i) =>
                                          i === gi ? { ...gr, passageText: e.target.value } : gr,
                                        ),
                                      }
                                    : s,
                                ),
                              )
                            }
                            className={TEXTAREA_CLS}
                          />
                        </div>
                      </div>

                      {/* Questions List — Clean 2-Row Memoized Cards */}
                      <div className="space-y-3 border-t border-vibe-border pt-4">
                        {g.questions.map((q, qi) => (
                          <IeltsQuestionCard
                            key={q._uid}
                            sectionSkill={activeSection.skill}
                            groupUid={g._uid}
                            question={q}
                            questionIndex={qi}
                            totalInGroup={g.questions.length}
                            isObjectiveSkill={isObjectiveSkill}
                            allowedTypes={allowedTypes}
                            qTypeLabels={qTypeLabels}
                            labels={questionCardLabels}
                            onUpdateQuestion={handleUpdateQuestion}
                            onDuplicateQuestion={handleDuplicateQuestion}
                            onMoveQuestion={handleMoveQuestion}
                            onRemoveQuestion={handleRemoveQuestion}
                            onCreateOptionUid={createOptionUid}
                          />
                        ))}

                        {/* Part Footer Actions */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateSections((prev) =>
                                prev.map((s, si) =>
                                  si === activeSkillIdx
                                    ? {
                                        ...s,
                                        groups: s.groups.map((gr, i) =>
                                          i === gi
                                            ? {
                                                ...gr,
                                                questions: [
                                                  ...gr.questions,
                                                  {
                                                    _uid: makeUid("q"),
                                                    questionNumber: getNextQuestionNumber(s),
                                                    type:
                                                      s.skill === "WRITING"
                                                        ? "FREE_WRITING"
                                                        : s.skill === "SPEAKING"
                                                          ? "SPEAKING_AUDIO"
                                                          : "SHORT_ANSWER",
                                                    prompt: "",
                                                    options: [],
                                                    acceptedAnswersText: "",
                                                    maxWords: "",
                                                    points:
                                                      s.skill === "WRITING" ||
                                                      s.skill === "SPEAKING"
                                                        ? "9"
                                                        : "1",
                                                    explanation: "",
                                                  },
                                                ],
                                              }
                                            : gr,
                                        ),
                                      }
                                    : s,
                                ),
                              )
                            }
                            className="vibe-btn-secondary vibe-btn-sm"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>{t.ielts.addQuestionLabel}</span>
                          </button>

                          {isObjectiveSkill && (
                            <button
                              type="button"
                              onClick={() => {
                                setBulkGroupUid(g._uid);
                                setBulkType(
                                  g.questions[g.questions.length - 1]?.type ||
                                    (activeSection.skill === "READING"
                                      ? "TRUE_FALSE_NOT_GIVEN"
                                      : "FILL_BLANK"),
                                );
                                setBulkMaxWords(
                                  g.questions[g.questions.length - 1]?.maxWords || "",
                                );
                                setBulkQuestionsText("");
                                setBulkAnswersText("");
                              }}
                              className="vibe-btn-secondary vibe-btn-sm"
                            >
                              <ClipboardPaste className="h-3.5 w-3.5" />
                              <span>{t.ielts.bulkPasteQuestionsBtn}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Delete Mock Test Confirmation Dialog */}
      {mode === "edit" && testId && (
        <ConfirmDialog
          open={deleteOpen}
          onClose={() => {
            if (busyMode !== "DELETE") setDeleteOpen(false);
          }}
          onConfirm={handleConfirmDelete}
          title={t.ielts.deleteTestTitle}
          subtitle={title || t.ielts.editTestTitle}
          body={t.ielts.deleteTestBody}
          confirmLabel={t.common.delete}
          destructive
          busy={busyMode === "DELETE"}
        />
      )}

      {/* Full Test / Section Import Modal */}
      {importOpen && (
        <IeltsImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          mode="load-into-builder"
          onApplyToBuilder={handleApplyImportedTest}
        />
      )}

      {/* Per-Group Bulk Paste Questions & Answer Key Modal */}
      <ModalDialog
        open={bulkGroupUid !== null && bulkTargetGroupIdx >= 0}
        onClose={() => setBulkGroupUid(null)}
        title={t.ielts.bulkPasteModalTitle}
        subtitle={
          bulkTargetGroupIdx >= 0 && activeSection?.groups[bulkTargetGroupIdx]
            ? activeSection.groups[bulkTargetGroupIdx].title
            : ""
        }
      >
        <div className="space-y-4">
          <div className="grid items-end gap-3 sm:grid-cols-3 [&>*]:min-w-0">
            <div className="sm:col-span-2">
              <label htmlFor="ielts-bulk-type" className={FIELD_LABEL_CLS}>
                {t.ielts.bulkDefaultTypeLabel}
              </label>
              <select
                id="ielts-bulk-type"
                value={bulkType}
                onChange={(e) => setBulkType(e.target.value)}
                className={SELECT_CLS}
              >
                {OBJECTIVE_Q_TYPES.map((qt) => (
                  <option key={qt} value={qt}>
                    {qTypeLabels[qt] ?? qt}
                  </option>
                ))}
              </select>
            </div>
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
                    setBulkMaxWords("");
                    return;
                  }
                  const n = Math.min(10, Math.max(1, Math.round(Number(raw) || 1)));
                  setBulkMaxWords(String(n));
                }}
                className={`${INPUT_CLS} tabular-nums`}
              />
            </div>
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
                onChange={(e) => setBulkQuestionsText(e.target.value)}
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
                onChange={(e) => setBulkAnswersText(e.target.value)}
                placeholder={"1. TRUE\n2. FALSE\n3. solar panels | panels"}
                className={TEXTAREA_CLS}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
            <span className="text-xs font-semibold text-vibe-sub">
              {bulkPreview.questions.length > 0 ? (
                <span className="font-tabular text-emerald-700 dark:text-emerald-400">
                  {bulkPreview.questions.length}{" "}
                  {pickCountUnit(
                    bulkPreview.questions.length,
                    t.ielts.itemUnitSingular,
                    t.ielts.itemsUnit,
                    locale,
                  )}{" "}
                  · {bulkPreview.matchedAnswers} {t.ielts.answersMatchedLabel}
                </span>
              ) : (
                t.ielts.bulkPasteHint
              )}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkGroupUid(null)}
                className="vibe-btn-secondary"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={bulkPreview.questions.length === 0}
                onClick={() => applyBulkGroupQuestions("replace")}
                className="vibe-btn-secondary"
              >
                {t.ielts.replaceGroupBtn}
              </button>
              <button
                type="button"
                disabled={bulkPreview.questions.length === 0}
                onClick={() => applyBulkGroupQuestions("append")}
                className="vibe-btn-primary"
              >
                {t.ielts.appendQuestionsBtn}
              </button>
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
