"use client";

import { memo, useCallback, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Headphones,
  Image as ImageIcon,
  Library,
  Merge,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import type { IeltsSkillKey, ListeningAudioMode } from "@/lib/ielts/builder-types";
import {
  IELTS_BUILDER_LIMITS,
  OBJECTIVE_Q_TYPES,
  OPTIONAL_WORD_BANK_TYPES,
  READING_PASSAGE_PLACEHOLDER_DEFAULT,
  SPEAKING_PART_PRESETS,
  SPEAKING_Q_TYPES,
  WRITING_Q_TYPES,
  WRITING_TASK_PRESETS,
  getNextOptionKey,
  pruneAnswerOnOptionDelete,
  resolveSpeakingPartNumber,
  resolveWritingTaskSlotNumber,
  sanitizeAnswersForType,
  syncAnswersOnOptionKeyRename,
  type InternalGroup,
  type InternalQuestion,
} from "@/lib/ielts/builder-readiness";
import {
  getOptionBankSignature,
  groupQuestionBlocks,
} from "@/lib/ielts/question-interaction";
import {
  detectSplitMultipleChoiceRuns,
  formatQuestionNumberTag,
  getQuestionNumberSpan,
  type QuestionSpan,
} from "@/lib/ielts/question-numbering";
import {
  IeltsQuestionCard,
  type QuestionCardLabels,
} from "@/components/ielts/builder/IeltsQuestionCard";
import { SharedOptionBankPanel } from "@/components/ielts/builder/SharedOptionBankPanel";
import { MarkdownEditorField } from "@/components/ui/MarkdownEditorField";

const FIELD_LABEL_CLS = "mb-1.5 block text-xs font-semibold text-vibe-sub";
const INPUT_CLS = "vibe-input";
const SELECT_CLS = "vibe-select font-medium";
const ICON_BTN_CLS = "vibe-icon-btn vibe-icon-btn-sm";
const ICON_BTN_DANGER_CLS = "vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger";

function formatQuestionRangeBadge(
  questions: InternalQuestion[],
  itemUnitSingular: string,
  itemsUnit: string,
  questionNumberTag: string,
  locale: "en" | "vi",
): string {
  if (questions.length === 0) return `0 ${itemsUnit}`;
  const spans = questions
    .map((q, idx) =>
      Number.isFinite(q.questionNumber) && q.questionNumber > 0
        ? getQuestionNumberSpan(q, idx + 1)
        : null,
    )
    .filter((s): s is QuestionSpan => s !== null);
  if (spans.length === 0) {
    return `${questions.length} ${pickCountUnit(questions.length, itemUnitSingular, itemsUnit, locale)}`;
  }
  const min = Math.min(...spans.map((s) => s.start));
  const max = Math.max(...spans.map((s) => s.end));
  const rangeLabel = min === max ? String(min) : `${min}\u2013${max}`;
  return formatQuestionNumberTag(rangeLabel, questionNumberTag);
}

export const IeltsGroupCard = memo(function IeltsGroupCard({
  sectionSkill,
  audioMode,
  group: g,
  groupIndex: gi,
  totalGroups,
  isCollapsed,
  isGroupAudioUploading,
  isGroupImgUploading,
  hasAttempts = false,
  qTypeLabels,
  questionCardLabels,
  onToggleCollapse,
  onUpdateGroupField,
  onUpdateGroupMeta,
  onApplyWritingTaskSlot,
  onApplySpeakingPart,
  onGroupAudioUpload,
  onRemoveGroupAudio,
  onOpenMaterialPickerForAudio,
  onGroupImageUpload,
  onRemoveGroupImage,
  onOpenMaterialPickerForImage,
  onMergeWithPrevious,
  onMoveGroup,
  onRequestDeleteGroup,
  onAddQuestion,
  onOpenBulkPaste,
  onUpdateQuestion,
  onUpdateGroupQuestions,
  onBlurQuestionNumber,
  onDuplicateQuestion,
  onMoveQuestion,
  onRemoveQuestion,
  onApplyOptionsToGroup,
  onMergeSplitMcqQuestions,
  onCreateOptionUid,
}: {
  sectionSkill: IeltsSkillKey;
  audioMode: ListeningAudioMode;
  group: InternalGroup;
  groupIndex: number;
  totalGroups: number;
  isCollapsed: boolean;
  isGroupAudioUploading: boolean;
  isGroupImgUploading: boolean;
  hasAttempts?: boolean;
  qTypeLabels: Record<string, string>;
  questionCardLabels: QuestionCardLabels;
  onToggleCollapse: (groupUid: string) => void;
  onUpdateGroupField: (
    skill: IeltsSkillKey,
    groupUid: string,
    patch: Partial<Pick<InternalGroup, "title" | "instructions" | "passageText">>,
  ) => void;
  onUpdateGroupMeta: (
    skill: IeltsSkillKey,
    groupUid: string,
    key: string,
    value: number | undefined,
    bounds?: { min: number; max: number; clampMin?: boolean },
  ) => void;
  onApplyWritingTaskSlot: (skill: IeltsSkillKey, groupUid: string, slot: 1 | 2) => void;
  onApplySpeakingPart: (skill: IeltsSkillKey, groupUid: string, part: 1 | 2 | 3) => void;
  onGroupAudioUpload: (skill: IeltsSkillKey, groupUid: string, file: File | undefined) => void;
  onRemoveGroupAudio: (skill: IeltsSkillKey, groupUid: string) => void;
  onOpenMaterialPickerForAudio: (skill: IeltsSkillKey, groupUid: string) => void;
  onGroupImageUpload: (skill: IeltsSkillKey, groupUid: string, file: File | undefined) => void;
  onRemoveGroupImage: (skill: IeltsSkillKey, groupUid: string) => void;
  onOpenMaterialPickerForImage: (skill: IeltsSkillKey, groupUid: string) => void;
  onMergeWithPrevious: (skill: IeltsSkillKey, groupUid: string) => void;
  onMoveGroup: (skill: IeltsSkillKey, groupUid: string, dir: -1 | 1) => void;
  onRequestDeleteGroup: (skill: IeltsSkillKey, groupUid: string, groupTitle: string) => void;
  onAddQuestion: (skill: IeltsSkillKey, groupUid: string) => void;
  onOpenBulkPaste: (groupUid: string) => void;
  onUpdateQuestion: (
    skill: IeltsSkillKey,
    groupUid: string,
    questionUid: string,
    updater: (qq: InternalQuestion) => InternalQuestion,
  ) => void;
  onUpdateGroupQuestions: (
    skill: IeltsSkillKey,
    groupUid: string,
    questionUids: readonly string[],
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
  onApplyOptionsToGroup: (
    skill: IeltsSkillKey,
    groupUid: string,
    sourceType: string,
    sourceOptions: Array<{ key: string; label: string }>,
  ) => void;
  onMergeSplitMcqQuestions?: (skill: IeltsSkillKey, groupUid: string) => void;
  onCreateOptionUid: () => string;
}) {
  const { t, locale } = useLocale();
  const [detachedBankUids, setDetachedBankUids] = useState<Set<string>>(() => new Set());
  const isObjectiveSkill = sectionSkill === "LISTENING" || sectionSkill === "READING";
  const allowedTypes =
    sectionSkill === "WRITING"
      ? WRITING_Q_TYPES
      : sectionSkill === "SPEAKING"
        ? SPEAKING_Q_TYPES
        : OBJECTIVE_Q_TYPES;

  const questionBlocks = useMemo(
    () =>
      isObjectiveSkill
        ? groupQuestionBlocks(g.questions, {
            instructions: g.instructions,
            passageText: g.passageText,
            mode: "builder",
          })
        : null,
    [isObjectiveSkill, g.questions, g.instructions, g.passageText],
  );

  const splitMcqRuns = useMemo(() => {
    if (!isObjectiveSkill) return [];
    return detectSplitMultipleChoiceRuns(
      g.questions.map((q) => ({
        type: q.type,
        prompt: q.prompt,
        options: q.options,
        acceptedAnswers: q.acceptedAnswersText
          .split("|")
          .map((part) => part.trim())
          .filter(Boolean),
        points: q.points,
      })),
    );
  }, [isObjectiveSkill, g.questions]);

  const splitMcqItemCount = useMemo(
    () => splitMcqRuns.reduce((sum, run) => sum + (run.endIdx - run.startIdx + 1), 0),
    [splitMcqRuns],
  );

  function detachQuestionFromBank(qUid: string) {
    setDetachedBankUids((prev) => {
      if (prev.has(qUid)) return prev;
      const next = new Set(prev);
      next.add(qUid);
      return next;
    });
  }

  const pruneDetachedUid = useCallback((qUid: string) => {
    setDetachedBankUids((prev) => {
      if (!prev.has(qUid)) return prev;
      const next = new Set(prev);
      next.delete(qUid);
      return next;
    });
  }, []);

  const handleRemoveQuestionWithCleanup = useCallback(
    (skill: IeltsSkillKey, groupUid: string, questionUid: string) => {
      pruneDetachedUid(questionUid);
      onRemoveQuestion(skill, groupUid, questionUid);
    },
    [onRemoveQuestion, pruneDetachedUid],
  );

  const handleApplyOptionsToGroupWithCleanup = useCallback(
    (
      skill: IeltsSkillKey,
      groupUid: string,
      sourceType: string,
      sourceOptions: Array<{ key: string; label: string }>,
    ) => {
      setDetachedBankUids((prev) => (prev.size === 0 ? prev : new Set()));
      onApplyOptionsToGroup(skill, groupUid, sourceType, sourceOptions);
    },
    [onApplyOptionsToGroup],
  );

  function hasOtherDifferentSameType(q: InternalQuestion): boolean {
    if (g.questions.length <= 1) return false;
    const sig = getOptionBankSignature(q.options, { requireFilledLabels: false });
    return g.questions.some(
      (other) =>
        other._uid !== q._uid &&
        other.type === q.type &&
        getOptionBankSignature(other.options, { requireFilledLabels: false }) !== sig,
    );
  }

  const writingSlot =
    sectionSkill === "WRITING" ? resolveWritingTaskSlotNumber(g, gi) : null;
  const speakingPart =
    sectionSkill === "SPEAKING" ? resolveSpeakingPartNumber(g, gi) : null;

  const passageFieldLabel =
    sectionSkill === "LISTENING"
      ? t.ielts.listeningNotesPromptLabel
      : sectionSkill === "READING"
        ? t.ielts.readingPassageLabel
        : sectionSkill === "WRITING"
          ? t.ielts.writingPromptLabel
          : t.ielts.speakingCueCardLabel;

  const passagePlaceholder =
    sectionSkill === "READING" ? READING_PASSAGE_PLACEHOLDER_DEFAULT : undefined;

  const groupUnitLabel =
    sectionSkill === "READING"
      ? t.ielts.passageUnit
      : sectionSkill === "WRITING"
        ? t.ielts.taskUnit
        : t.ielts.partUnit;

  const hasPerSectionAudioSlot =
    sectionSkill === "LISTENING" && audioMode === "PER_SECTION";

  return (
    <div
      id={`ielts-group-card-${g._uid}`}
      className="scroll-mt-24 overflow-hidden rounded-2xl border border-vibe-border bg-vibe-surface shadow-2xs"
    >
      {/* Clean Group Card Header: Title + Status Pills + Structural Actions Only */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-vibe-border bg-vibe-canvas/60 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? t.ielts.expandPartLabel : t.ielts.collapsePartLabel}
            title={isCollapsed ? t.ielts.expandPartLabel : t.ielts.collapsePartLabel}
            onClick={() => onToggleCollapse(g._uid)}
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
            maxLength={IELTS_BUILDER_LIMITS.groupTitleMax}
            aria-label={`${groupUnitLabel} ${gi + 1}`}
            value={g.title}
            onChange={(e) => onUpdateGroupField(sectionSkill, g._uid, { title: e.target.value })}
            className="vibe-input vibe-input-sm min-w-0 flex-1 font-bold"
          />
        </div>

        {/* Status Pills & Structural Part Controls */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <span className="shrink-0 rounded-full border border-vibe-border bg-vibe-surface px-2.5 py-1 font-tabular text-xs font-semibold text-vibe-sub">
            {formatQuestionRangeBadge(
              g.questions,
              t.ielts.itemUnitSingular,
              t.ielts.itemsUnit,
              t.ielts.questionNumberTag,
              locale,
            )}
          </span>

          {hasPerSectionAudioSlot && (
            <span
              title={g.audioFileName ?? t.ielts.noAudioShort}
              className={`inline-flex max-w-[155px] items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                g.audioFileId
                  ? "border-emerald-300/80 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                  : "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200"
              }`}
            >
              <Headphones className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {g.audioFileId ? (g.audioFileName ?? t.ielts.partAudioLabel) : t.ielts.noAudioShort}
              </span>
            </span>
          )}

          {g.mediaFileId && (
            <span
              title={g.mediaFileName ?? t.ielts.diagramMapTab}
              className="inline-flex max-w-[140px] items-center gap-1 rounded-full border border-vibe-border bg-vibe-surface px-2.5 py-1 text-xs font-medium text-vibe-sub"
            >
              <ImageIcon className="h-3 w-3 shrink-0 text-vibe-brand" />
              <span className="truncate">{g.mediaFileName ?? t.ielts.diagramMapTab}</span>
            </span>
          )}

          {totalGroups > 1 && (
            <>
              <div className="mx-0.5 hidden h-4 w-px bg-vibe-border sm:block" />
              {gi > 0 && isObjectiveSkill && (
                <button
                  type="button"
                  title={t.ielts.mergeWithPrevBtn}
                  aria-label={t.ielts.mergeWithPrevBtn}
                  onClick={() => onMergeWithPrevious(sectionSkill, g._uid)}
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
                onClick={() => onMoveGroup(sectionSkill, g._uid, -1)}
                className={ICON_BTN_CLS}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={gi === totalGroups - 1}
                aria-label={t.ielts.moveDownLabel}
                title={t.ielts.moveDownLabel}
                onClick={() => onMoveGroup(sectionSkill, g._uid, 1)}
                className={ICON_BTN_CLS}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={t.common.delete}
                title={t.common.delete}
                onClick={() =>
                  onRequestDeleteGroup(
                    sectionSkill,
                    g._uid,
                    g.title.trim() || `${groupUnitLabel} ${gi + 1}`,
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
          {/* Dedicated Part Media & Attachments Zone (Clearly Separated Audio vs Visual) */}
          <div
            className={
              hasPerSectionAudioSlot
                ? "grid gap-3 md:grid-cols-2 [&>*]:min-w-0"
                : "space-y-3"
            }
          >
            {hasPerSectionAudioSlot && (
              <div className="space-y-2.5 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Headphones className="h-4 w-4 shrink-0 text-vibe-secondary" />
                    <span className="truncate text-xs font-semibold text-vibe-ink">
                      {t.ielts.partAudioLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="vibe-btn-secondary vibe-btn-sm cursor-pointer">
                      <Upload className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {isGroupAudioUploading
                          ? t.ielts.uploadingFileLabel
                          : g.audioFileId
                            ? t.ielts.replaceFileBtn
                            : t.ielts.uploadSectionAudioLabel}
                      </span>
                      <input
                        type="file"
                        accept="audio/*"
                        disabled={isGroupAudioUploading}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          onGroupAudioUpload(sectionSkill, g._uid, file);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isGroupAudioUploading}
                      onClick={() => onOpenMaterialPickerForAudio(sectionSkill, g._uid)}
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      <Library className="h-3.5 w-3.5 shrink-0" />
                      <span>{t.ielts.fromMaterialsBtn}</span>
                    </button>
                    {g.audioFileId && (
                      <button
                        type="button"
                        aria-label={t.ielts.removeAudioLabel}
                        title={t.ielts.removeAudioLabel}
                        onClick={() => onRemoveGroupAudio(sectionSkill, g._uid)}
                        className={ICON_BTN_DANGER_CLS}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {g.audioFileId && (
                  <div className="space-y-1.5">
                    {g.audioFileName && (
                      <div className="truncate text-xs font-medium text-vibe-sub">
                        {g.audioFileName}
                      </div>
                    )}
                    <audio
                      controls
                      preload="metadata"
                      src={`/api/files/${g.audioFileId}`}
                      className="h-9 w-full"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Chart / Map / Diagram Visual Attachment Slot */}
            <div className="space-y-2.5 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <ImageIcon className="h-4 w-4 shrink-0 text-vibe-brand" />
                  <span className="truncate text-xs font-semibold text-vibe-ink">
                    {t.ielts.partVisualLabel}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="vibe-btn-secondary vibe-btn-sm cursor-pointer">
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {isGroupImgUploading
                        ? t.ielts.uploadingFileLabel
                        : g.mediaFileId
                          ? t.ielts.replaceFileBtn
                          : t.ielts.attachChartMap}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isGroupImgUploading}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        onGroupImageUpload(sectionSkill, g._uid, file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={isGroupImgUploading}
                    onClick={() => onOpenMaterialPickerForImage(sectionSkill, g._uid)}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <Library className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.ielts.fromMaterialsBtn}</span>
                  </button>
                  {g.mediaFileId && (
                    <button
                      type="button"
                      aria-label={t.common.delete}
                      title={t.common.delete}
                      onClick={() => onRemoveGroupImage(sectionSkill, g._uid)}
                      className={ICON_BTN_DANGER_CLS}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {g.mediaFileId && (
                <div className="flex items-center gap-3 rounded-lg border border-vibe-border bg-vibe-surface p-2">
                  <VibeZoomableImage
                    src={`/api/files/${g.mediaFileId}`}
                    alt={g.mediaFileName ?? g.title}
                    className="h-14 w-20 rounded object-cover"
                    containerClassName="shrink-0 rounded"
                  />
                  <div className="min-w-0 flex-1 truncate text-xs font-semibold text-vibe-ink">
                    {g.mediaFileName ?? t.ielts.diagramMapTab}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Writing Task Slot & Timing Metadata */}
          {sectionSkill === "WRITING" && writingSlot !== null && (
            <div className="grid max-w-2xl items-end gap-4 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:grid-cols-3 [&>*]:min-w-0">
              <div>
                <label
                  htmlFor={`ielts-g-${g._uid}-writing-slot`}
                  className={FIELD_LABEL_CLS}
                >
                  {t.ielts.writingTaskSlotLabel}
                </label>
                <select
                  id={`ielts-g-${g._uid}-writing-slot`}
                  value={String(writingSlot)}
                  onChange={(e) =>
                    onApplyWritingTaskSlot(
                      sectionSkill,
                      g._uid,
                      e.target.value === "2" ? 2 : 1,
                    )
                  }
                  className={SELECT_CLS}
                >
                  <option value="1">
                    {t.ielts.taskUnit} 1 (
                    {t.ielts.writingTaskRecommendedShort
                      .replace("{words}", String(WRITING_TASK_PRESETS[1].minWords))
                      .replace("{mins}", String(WRITING_TASK_PRESETS[1].recommendedMinutes))}
                    )
                  </option>
                  <option value="2">
                    {t.ielts.taskUnit} 2 (
                    {t.ielts.writingTaskRecommendedShort
                      .replace("{words}", String(WRITING_TASK_PRESETS[2].minWords))
                      .replace("{mins}", String(WRITING_TASK_PRESETS[2].recommendedMinutes))}
                    )
                  </option>
                </select>
              </div>
              <div>
                <label htmlFor={`ielts-g-${g._uid}-min-words`} className={FIELD_LABEL_CLS}>
                  {t.ielts.minWordsLabel}
                </label>
                <input
                  id={`ielts-g-${g._uid}-min-words`}
                  type="number"
                  inputMode="numeric"
                  min={50}
                  max={1000}
                  placeholder={String(WRITING_TASK_PRESETS[writingSlot].minWords)}
                  value={
                    typeof g.promptMeta?.minWords === "number"
                      ? String(g.promptMeta.minWords)
                      : ""
                  }
                  onChange={(e) =>
                    onUpdateGroupMeta(
                      sectionSkill,
                      g._uid,
                      "minWords",
                      e.target.value !== "" ? Number(e.target.value) : undefined,
                      { min: 50, max: 1000 },
                    )
                  }
                  onBlur={() => {
                    const current = g.promptMeta?.minWords;
                    if (typeof current === "number" && (current < 50 || current > 1000)) {
                      onUpdateGroupMeta(sectionSkill, g._uid, "minWords", current, {
                        min: 50,
                        max: 1000,
                        clampMin: true,
                      });
                    }
                  }}
                  className={`${INPUT_CLS} font-tabular`}
                />
              </div>
              <div>
                <label htmlFor={`ielts-g-${g._uid}-rec-mins`} className={FIELD_LABEL_CLS}>
                  {t.ielts.recommendedMinsLabel}
                </label>
                <input
                  id={`ielts-g-${g._uid}-rec-mins`}
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={120}
                  placeholder={String(WRITING_TASK_PRESETS[writingSlot].recommendedMinutes)}
                  value={
                    typeof g.promptMeta?.recommendedMinutes === "number"
                      ? String(g.promptMeta.recommendedMinutes)
                      : ""
                  }
                  onChange={(e) =>
                    onUpdateGroupMeta(
                      sectionSkill,
                      g._uid,
                      "recommendedMinutes",
                      e.target.value !== "" ? Number(e.target.value) : undefined,
                      { min: 5, max: 120 },
                    )
                  }
                  onBlur={() => {
                    const current = g.promptMeta?.recommendedMinutes;
                    if (typeof current === "number" && (current < 5 || current > 120)) {
                      onUpdateGroupMeta(
                        sectionSkill,
                        g._uid,
                        "recommendedMinutes",
                        current,
                        { min: 5, max: 120, clampMin: true },
                      );
                    }
                  }}
                  className={`${INPUT_CLS} font-tabular`}
                />
              </div>
            </div>
          )}

          {/* Speaking Part Selector & Timing Metadata */}
          {sectionSkill === "SPEAKING" && speakingPart !== null && (
            <div className="grid max-w-2xl items-end gap-4 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:grid-cols-3 [&>*]:min-w-0">
              <div>
                <label
                  htmlFor={`ielts-g-${g._uid}-speaking-part`}
                  className={FIELD_LABEL_CLS}
                >
                  {t.ielts.speakingPartLabel}
                </label>
                <select
                  id={`ielts-g-${g._uid}-speaking-part`}
                  value={String(speakingPart)}
                  onChange={(e) => {
                    const nextPart = Number(e.target.value);
                    onApplySpeakingPart(
                      sectionSkill,
                      g._uid,
                      nextPart === 1 || nextPart === 2 || nextPart === 3 ? nextPart : 1,
                    );
                  }}
                  className={SELECT_CLS}
                >
                  <option value="1">{t.ielts.speakingPartBadge1}</option>
                  <option value="2">{t.ielts.speakingPartBadge2}</option>
                  <option value="3">{t.ielts.speakingPartBadge3}</option>
                </select>
              </div>
              <div>
                <label htmlFor={`ielts-g-${g._uid}-prep-sec`} className={FIELD_LABEL_CLS}>
                  {t.ielts.prepSecLabel}
                </label>
                <input
                  id={`ielts-g-${g._uid}-prep-sec`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={300}
                  placeholder={String(SPEAKING_PART_PRESETS[speakingPart].prepSec)}
                  value={
                    typeof g.promptMeta?.prepSec === "number"
                      ? String(g.promptMeta.prepSec)
                      : ""
                  }
                  onChange={(e) =>
                    onUpdateGroupMeta(
                      sectionSkill,
                      g._uid,
                      "prepSec",
                      e.target.value !== "" ? Number(e.target.value) : undefined,
                      { min: 0, max: 300 },
                    )
                  }
                  onBlur={() => {
                    const current = g.promptMeta?.prepSec;
                    if (typeof current === "number" && (current < 0 || current > 300)) {
                      onUpdateGroupMeta(sectionSkill, g._uid, "prepSec", current, {
                        min: 0,
                        max: 300,
                        clampMin: true,
                      });
                    }
                  }}
                  className={`${INPUT_CLS} font-tabular`}
                />
              </div>
              <div>
                <label htmlFor={`ielts-g-${g._uid}-talk-sec`} className={FIELD_LABEL_CLS}>
                  {t.ielts.talkSecLabel}
                </label>
                <input
                  id={`ielts-g-${g._uid}-talk-sec`}
                  type="number"
                  inputMode="numeric"
                  min={15}
                  max={600}
                  placeholder={String(SPEAKING_PART_PRESETS[speakingPart].talkSec)}
                  value={
                    typeof g.promptMeta?.talkSec === "number"
                      ? String(g.promptMeta.talkSec)
                      : ""
                  }
                  onChange={(e) =>
                    onUpdateGroupMeta(
                      sectionSkill,
                      g._uid,
                      "talkSec",
                      e.target.value !== "" ? Number(e.target.value) : undefined,
                      { min: 15, max: 600 },
                    )
                  }
                  onBlur={() => {
                    const current = g.promptMeta?.talkSec;
                    if (typeof current === "number" && (current < 15 || current > 600)) {
                      onUpdateGroupMeta(sectionSkill, g._uid, "talkSec", current, {
                        min: 15,
                        max: 600,
                        clampMin: true,
                      });
                    }
                  }}
                  className={`${INPUT_CLS} font-tabular`}
                />
              </div>
            </div>
          )}

          {/* Part Instructions & Passage / Notes / Task Prompt */}
          <div className="grid gap-4">
            <MarkdownEditorField
              id={`ielts-g-${g._uid}-instructions`}
              label={t.ielts.groupInstructionsLabel}
              rows={2}
              maxLength={IELTS_BUILDER_LIMITS.groupInstructionsMax}
              placeholder={t.ielts.groupInstructionsPh}
              value={g.instructions}
              onChange={(val) =>
                onUpdateGroupField(sectionSkill, g._uid, { instructions: val })
              }
              compact
            />

            <MarkdownEditorField
              id={`ielts-g-${g._uid}-passage`}
              label={passageFieldLabel}
              rows={sectionSkill === "READING" ? 7 : 5}
              maxLength={IELTS_BUILDER_LIMITS.passageMax}
              placeholder={passagePlaceholder}
              value={g.passageText}
              onChange={(val) =>
                onUpdateGroupField(sectionSkill, g._uid, { passageText: val })
              }
              showBlankButton={sectionSkill === "LISTENING" || sectionSkill === "READING"}
            />
          </div>

          {/* Questions List */}
          <div className="space-y-3 border-t border-vibe-border pt-4">
            {splitMcqRuns.length > 0 && onMergeSplitMcqQuestions && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/80 px-3.5 py-2.5 text-xs dark:border-amber-800/70 dark:bg-amber-950/40">
                <div className="flex min-w-0 flex-1 items-start gap-2 text-amber-900 dark:text-amber-200">
                  <Merge className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  <div className="min-w-0 space-y-0.5">
                    <div>{t.ielts.mergeSplitMcqBanner}</div>
                    {hasAttempts && (
                      <div className="text-[11px] font-medium text-amber-800/90 dark:text-amber-300/90">
                        {t.ielts.mergeDisabledAttemptedHint}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={hasAttempts}
                  title={hasAttempts ? t.ielts.mergeDisabledAttemptedHint : undefined}
                  onClick={() => onMergeSplitMcqQuestions(sectionSkill, g._uid)}
                  className="vibe-btn-secondary vibe-btn-sm shrink-0"
                >
                  <Merge className="h-3.5 w-3.5" />
                  <span>
                    {t.ielts.mergeSplitMcqBtn.replace("{count}", String(splitMcqItemCount))}
                  </span>
                </button>
              </div>
            )}
            {questionBlocks
              ? questionBlocks.map((block) => {
                  if (block.kind === "single") {
                    const q = block.question;
                    return (
                      <IeltsQuestionCard
                        key={q._uid}
                        sectionSkill={sectionSkill}
                        groupUid={g._uid}
                        question={q}
                        questionIndex={block.indexInGroup}
                        totalInGroup={g.questions.length}
                        isObjectiveSkill={isObjectiveSkill}
                        allowedTypes={allowedTypes}
                        qTypeLabels={qTypeLabels}
                        labels={questionCardLabels}
                        canApplyOptionsToGroup={hasOtherDifferentSameType(q)}
                        onQuestionTypeChanged={pruneDetachedUid}
                        onUpdateQuestion={onUpdateQuestion}
                        onBlurQuestionNumber={onBlurQuestionNumber}
                        onDuplicateQuestion={onDuplicateQuestion}
                        onMoveQuestion={onMoveQuestion}
                        onRemoveQuestion={handleRemoveQuestionWithCleanup}
                        onApplyOptionsToGroup={handleApplyOptionsToGroupWithCleanup}
                        onCreateOptionUid={onCreateOptionUid}
                      />
                    );
                  }

                  const activeMembers = block.questions.filter(
                    (m) => !detachedBankUids.has(m.question._uid),
                  );
                  if (activeMembers.length < 2) {
                    return block.questions.map(({ question: q, indexInGroup: qi }) => (
                      <IeltsQuestionCard
                        key={q._uid}
                        sectionSkill={sectionSkill}
                        groupUid={g._uid}
                        question={q}
                        questionIndex={qi}
                        totalInGroup={g.questions.length}
                        isObjectiveSkill={isObjectiveSkill}
                        allowedTypes={allowedTypes}
                        qTypeLabels={qTypeLabels}
                        labels={questionCardLabels}
                        canApplyOptionsToGroup={hasOtherDifferentSameType(q)}
                        onQuestionTypeChanged={pruneDetachedUid}
                        onUpdateQuestion={onUpdateQuestion}
                        onBlurQuestionNumber={onBlurQuestionNumber}
                        onDuplicateQuestion={onDuplicateQuestion}
                        onMoveQuestion={onMoveQuestion}
                        onRemoveQuestion={handleRemoveQuestionWithCleanup}
                        onApplyOptionsToGroup={handleApplyOptionsToGroupWithCleanup}
                        onCreateOptionUid={onCreateOptionUid}
                      />
                    ));
                  }

                  const leadQuestion = activeMembers[0].question;
                  const activeUids = activeMembers.map((m) => m.question._uid);
                  const memberSpans = activeMembers.map((m) =>
                    getQuestionNumberSpan(m.question, m.indexInGroup + 1),
                  );
                  const startNumber = Math.min(...memberSpans.map((s) => s.start));
                  const endNumber = Math.max(...memberSpans.map((s) => s.end));
                  const isOptionalWordBank = OPTIONAL_WORD_BANK_TYPES.has(block.questionType);

                  return (
                    <div
                      key={block.blockKey}
                      className="space-y-2.5 rounded-xl border border-vibe-border-strong/70 bg-vibe-canvas/60 p-3"
                    >
                      <SharedOptionBankPanel
                        questionType={block.questionType}
                        isLegacySingleChoiceBank={block.isLegacySingleChoiceBank}
                        startNumber={startNumber}
                        endNumber={endNumber}
                        options={leadQuestion.options}
                        maxOptions={IELTS_BUILDER_LIMITS.maxOptionsPerQuestion}
                        onRenameKey={(optionIndex, oldKey, newKey) =>
                          onUpdateGroupQuestions(sectionSkill, g._uid, activeUids, (qq) => {
                            const nextOptions = qq.options.map((oo, idx) =>
                              idx === optionIndex ? { ...oo, key: newKey } : oo,
                            );
                            return {
                              ...qq,
                              options: nextOptions,
                              acceptedAnswersText: syncAnswersOnOptionKeyRename(
                                qq.type,
                                qq.acceptedAnswersText,
                                oldKey,
                                newKey,
                                nextOptions,
                              ),
                            };
                          })
                        }
                        onChangeLabel={(optionIndex, nextLabel) =>
                          onUpdateGroupQuestions(sectionSkill, g._uid, activeUids, (qq) => ({
                            ...qq,
                            options: qq.options.map((oo, idx) =>
                              idx === optionIndex ? { ...oo, label: nextLabel } : oo,
                            ),
                          }))
                        }
                        onAddOption={() => {
                          const nextKey = getNextOptionKey(
                            leadQuestion.options,
                            block.questionType,
                          );
                          onUpdateGroupQuestions(sectionSkill, g._uid, activeUids, (qq) => {
                            if (qq.options.length >= IELTS_BUILDER_LIMITS.maxOptionsPerQuestion) {
                              return qq;
                            }
                            return {
                              ...qq,
                              options: [
                                ...qq.options,
                                { key: nextKey, label: "", _uid: onCreateOptionUid() },
                              ],
                            };
                          });
                        }}
                        onRemoveOption={(optionIndex) => {
                          const deletedKey = leadQuestion.options[optionIndex]?.key ?? "";
                          onUpdateGroupQuestions(sectionSkill, g._uid, activeUids, (qq) => {
                            if (qq.options.length <= 2) return qq;
                            const remaining = qq.options.filter((_, idx) => idx !== optionIndex);
                            return {
                              ...qq,
                              options: remaining,
                              acceptedAnswersText: pruneAnswerOnOptionDelete(
                                qq.type,
                                qq.acceptedAnswersText,
                                deletedKey,
                                remaining,
                              ),
                            };
                          });
                        }}
                        onReplaceOptions={(parsedOpts) =>
                          onUpdateGroupQuestions(sectionSkill, g._uid, activeUids, (qq) => {
                            const nextOptions = parsedOpts.map((o) => ({
                              key: o.key,
                              label: o.label,
                              _uid: onCreateOptionUid(),
                            }));
                            return {
                              ...qq,
                              options: nextOptions,
                              acceptedAnswersText: sanitizeAnswersForType(
                                qq.type,
                                qq.acceptedAnswersText,
                                nextOptions,
                              ),
                            };
                          })
                        }
                        onConvertToMatching={
                          block.isLegacySingleChoiceBank
                            ? () =>
                                onUpdateGroupQuestions(sectionSkill, g._uid, activeUids, (qq) => ({
                                  ...qq,
                                  type: "MATCHING_INFO",
                                  acceptedAnswersText: sanitizeAnswersForType(
                                    "MATCHING_INFO",
                                    qq.acceptedAnswersText,
                                    qq.options,
                                  ),
                                }))
                            : undefined
                        }
                        onRemoveWordBank={
                          isOptionalWordBank
                            ? () =>
                                onUpdateGroupQuestions(sectionSkill, g._uid, activeUids, (qq) => {
                                  const prevKeys = new Set(
                                    qq.options
                                      .map((o) => o.key.trim().toUpperCase())
                                      .filter(Boolean),
                                  );
                                  const trimmedAns = qq.acceptedAnswersText.trim().toUpperCase();
                                  return {
                                    ...qq,
                                    options: [],
                                    acceptedAnswersText: prevKeys.has(trimmedAns)
                                      ? ""
                                      : qq.acceptedAnswersText,
                                  };
                                })
                            : undefined
                        }
                      />

                      <div className="space-y-2.5">
                        {block.questions.map(({ question: q, indexInGroup: qi }) => {
                          const isDetached = detachedBankUids.has(q._uid);
                          return (
                            <IeltsQuestionCard
                              key={q._uid}
                              sectionSkill={sectionSkill}
                              groupUid={g._uid}
                              question={q}
                              questionIndex={qi}
                              totalInGroup={g.questions.length}
                              isObjectiveSkill={isObjectiveSkill}
                              allowedTypes={allowedTypes}
                              qTypeLabels={qTypeLabels}
                              labels={questionCardLabels}
                              isInSharedBank={!isDetached}
                              canApplyOptionsToGroup={isDetached && hasOtherDifferentSameType(q)}
                              onCustomizeOptions={
                                !isDetached ? () => detachQuestionFromBank(q._uid) : undefined
                              }
                              onQuestionTypeChanged={pruneDetachedUid}
                              onUpdateQuestion={onUpdateQuestion}
                              onBlurQuestionNumber={onBlurQuestionNumber}
                              onDuplicateQuestion={onDuplicateQuestion}
                              onMoveQuestion={onMoveQuestion}
                              onRemoveQuestion={handleRemoveQuestionWithCleanup}
                              onApplyOptionsToGroup={handleApplyOptionsToGroupWithCleanup}
                              onCreateOptionUid={onCreateOptionUid}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              : g.questions.map((q, qi) => (
                  <IeltsQuestionCard
                    key={q._uid}
                    sectionSkill={sectionSkill}
                    groupUid={g._uid}
                    question={q}
                    questionIndex={qi}
                    totalInGroup={g.questions.length}
                    isObjectiveSkill={isObjectiveSkill}
                    allowedTypes={allowedTypes}
                    qTypeLabels={qTypeLabels}
                    labels={questionCardLabels}
                    onUpdateQuestion={onUpdateQuestion}
                    onBlurQuestionNumber={onBlurQuestionNumber}
                    onDuplicateQuestion={onDuplicateQuestion}
                    onMoveQuestion={onMoveQuestion}
                    onRemoveQuestion={onRemoveQuestion}
                    onApplyOptionsToGroup={onApplyOptionsToGroup}
                    onCreateOptionUid={onCreateOptionUid}
                  />
                ))}

            {/* Part Footer Actions */}
            {(sectionSkill !== "WRITING" || g.questions.length === 0) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={g.questions.length >= IELTS_BUILDER_LIMITS.maxQuestionsPerGroup}
                  onClick={() => onAddQuestion(sectionSkill, g._uid)}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.ielts.addQuestionLabel}</span>
                </button>

                {isObjectiveSkill && (
                  <button
                    type="button"
                    onClick={() => onOpenBulkPaste(g._uid)}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>{t.ielts.bulkPasteQuestionsBtn}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
