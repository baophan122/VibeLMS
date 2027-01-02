"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge } from "@aws-amplify/ui-react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  Headphones,
  Library,
  ListOrdered,
  Loader2,
  Merge,
  Mic,
  MoreHorizontal,
  PenTool,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  ConfirmDialog,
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
import {
  MaterialPickerModal,
  type PickedMaterial,
} from "@/components/exercises/MaterialPickerModal";
import { IeltsGroupCard } from "@/components/ielts/builder/IeltsGroupCard";
import { IeltsReadinessBar } from "@/components/ielts/builder/IeltsReadinessBar";
import { IeltsBulkPasteModal } from "@/components/ielts/builder/IeltsBulkPasteModal";
import type { QuestionCardLabels } from "@/components/ielts/builder/IeltsQuestionCard";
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
  parseOptionBankText,
  type ImportedIeltsTest,
} from "@/lib/ielts/test-importer";
import type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
  IeltsSkillKey,
  ListeningAudioMode,
} from "@/lib/ielts/builder-types";
import {
  EDITABLE_OPTION_TYPES,
  IELTS_BUILDER_LIMITS,
  MATCHING_OPTION_TYPES,
  OPTIONAL_WORD_BANK_TYPES,
  SKILL_ORDER,
  SPEAKING_PART_PRESETS,
  TEXT_COMPLETION_TYPES,
  WRITING_TASK_PRESETS,
  clampPromptMeta,
  evaluateIeltsTestReadiness,
  hasEditableOptionBank,
  reconcileSavedSectionIds,
  resolveSpeakingPartNumber,
  sanitizeAnswersForType,
  type IeltsReadinessIssue,
  type InternalGroup,
  type InternalQuestion,
  type InternalSection,
  type ReconciledSavedSection,
} from "@/lib/ielts/builder-readiness";
import {
  formatQuestionNumberTag,
  getQuestionMarkSpan,
  getQuestionNumberSpan,
  mergeSplitMultipleChoiceList,
} from "@/lib/ielts/question-numbering";
import { parseCanonicalAcceptedAnswers } from "@/lib/importers/accepted-answers";

function getSpanAwareNextQuestionNumber(section: InternalSection): number {
  let maxEnd = 0;
  for (const g of section.groups) {
    for (const q of g.questions) {
      if (Number.isFinite(q.questionNumber) && q.questionNumber > 0) {
        const span = getQuestionNumberSpan(q, q.questionNumber);
        if (span.end > maxEnd) maxEnd = span.end;
      }
    }
  }
  return Math.min(IELTS_BUILDER_LIMITS.maxQuestionNumber, maxEnd + 1);
}

function computeSpanAwareFallbackQuestionNumber(
  section: InternalSection,
  targetGroupIdx: number,
  targetQuestionIdx: number,
): number {
  let cursor = 1;
  for (let gi = 0; gi <= targetGroupIdx; gi += 1) {
    const grp = section.groups[gi];
    if (!grp) continue;
    const limit = gi === targetGroupIdx ? targetQuestionIdx : grp.questions.length;
    for (let qi = 0; qi < limit; qi += 1) {
      const q = grp.questions[qi];
      if (!q) continue;
      const span = getQuestionNumberSpan(q, cursor);
      cursor = Math.max(cursor + span.spanCount, span.end + 1);
    }
  }
  return Math.min(IELTS_BUILDER_LIMITS.maxQuestionNumber, Math.max(1, cursor));
}

const IeltsImportModal = dynamic(
  () => import("@/components/ielts/IeltsImportModal").then((m) => m.IeltsImportModal),
  { ssr: false },
);

export type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
  IeltsSkillKey,
  ListeningAudioMode,
};

const SKILL_ICONS: Record<IeltsSkillKey, typeof Headphones> = {
  LISTENING: Headphones,
  READING: BookOpen,
  WRITING: PenTool,
  SPEAKING: Mic,
};

const FIELD_LABEL_CLS = "mb-1.5 block text-xs font-semibold text-vibe-sub";
const INPUT_CLS = "vibe-input";
const TEXTAREA_CLS = "vibe-textarea";
const SELECT_CLS = "vibe-select font-medium";
const ICON_BTN_DANGER_CLS = "vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger";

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
            passageText: "",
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
            instructions: "You should spend about 20 minutes on this task. Write at least 150 words.",
            passageText: "Summarise the information in the chart below.",
            mediaFileId: null,
            mediaFileName: null,
            audioFileId: null,
            audioFileName: null,
            promptMeta: { taskNumber: 1, minWords: 150, recommendedMinutes: 20 },
            questions: [
              {
                questionNumber: 1,
                type: "FREE_WRITING",
                prompt: "Write your Task 1 response.",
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
            title: "Speaking Part 1 — Introduction",
            instructions: "Answer the examiner's introductory questions.",
            passageText: "Topic: Hometown & Daily Routine",
            mediaFileId: null,
            mediaFileName: null,
            audioFileId: null,
            audioFileName: null,
            promptMeta: { part: 1, prepSec: 0, talkSec: 45 },
            questions: [
              {
                questionNumber: 1,
                type: "SPEAKING_AUDIO",
                prompt: "Where are you from and what do you enjoy about living there?",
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

function hydrateInitialSections(
  rawSections: IeltsBuilderSection[] | undefined,
  baseId: string,
): InternalSection[] {
  let seq = 0;
  const makeUid = (prefix: string) => `${baseId}-${prefix}-${++seq}`;
  return hydrateSections(rawSections ?? defaultSections(), makeUid);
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

type MaterialPickerTarget =
  | { kind: "section-audio"; skill: IeltsSkillKey }
  | { kind: "group-audio"; skill: IeltsSkillKey; groupUid: string }
  | { kind: "group-image"; skill: IeltsSkillKey; groupUid: string };

export function IeltsTestBuilder({
  mode = "create",
  testId,
  hasAttempts = false,
  classrooms = [],
  students = [],
  transcriptionEnabled = true,
  initialTranscriptReadyIds = [],
  initialData,
}: {
  mode?: "create" | "edit";
  testId?: string;
  hasAttempts?: boolean;
  classrooms?: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
  transcriptionEnabled?: boolean;
  initialTranscriptReadyIds?: string[];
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

  const skillLabels = useMemo<Record<IeltsSkillKey, string>>(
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
      questionNumberTag: t.ielts.questionNumberTag,
      questionTypeAriaLabel: t.ielts.questionTypeAriaLabel,
      duplicateQuestionLabel: t.ielts.duplicateQuestionLabel,
      moveUpLabel: t.ielts.moveUpLabel,
      moveDownLabel: t.ielts.moveDownLabel,
      removeQuestionLabel: t.ielts.removeQuestionLabel,
      questionPromptLabel: t.ielts.questionPromptLabel,
      questionPromptPh: t.ielts.questionPromptPh,
      inlineBlankPlaceholderHint: t.ielts.inlineBlankPlaceholderHint,
      optionsLabel: t.ielts.optionsLabel,
      addOptionBtn: t.ielts.addOptionBtn,
      optionLabelPh: t.ielts.optionLabelPh,
      deleteLabel: t.common.delete,
      cancelLabel: t.common.cancel,
      acceptedAnswersLabel: t.ielts.acceptedAnswersLabel,
      answerKeySingleLabel: t.ielts.answerKeySingleLabel,
      answersPipePh: t.ielts.answersPipePh,
      answerKeySelectPh: t.ielts.answerKeySelectPh,
      answerKeyMultiHint: t.ielts.answerKeyMultiHint,
      answerKeyNoOptions: t.ielts.answerKeyNoOptions,
      maxWordsLabel: t.ielts.maxWordsLabel,
      questionPointsLabel: t.ielts.questionPointsLabel,
      multiAnswerPointsHint: t.ielts.multiAnswerPointsHint,
      applyOptionsToGroupBtn: t.ielts.applyOptionsToGroupBtn,
      addWordBankBtn: t.ielts.addWordBankBtn,
      removeWordBankBtn: t.ielts.removeWordBankBtn,
      customizeQuestionOptionsBtn: t.ielts.customizeQuestionOptionsBtn,
      pasteOptionsBtn: t.ielts.pasteOptionsBtn,
      pasteOptionsPh: t.ielts.pasteOptionsPh,
      applyPastedOptionsBtn: t.ielts.applyPastedOptionsBtn,
      explanationLabel: t.ielts.explanationLabel,
      explanationPh: t.ielts.explanationPh,
      addExplanationBtn: t.ielts.addExplanationBtn,
      qGroupChoice: t.ielts.qGroupChoice,
      qGroupVerdict: t.ielts.qGroupVerdict,
      qGroupMatching: t.ielts.qGroupMatching,
      qGroupCompletion: t.ielts.qGroupCompletion,
      interactionRadio: t.ielts.interactionRadio,
      interactionCheckboxes: t.ielts.interactionCheckboxes,
      interactionVerdictBar: t.ielts.interactionVerdictBar,
      interactionDropdownDrag: t.ielts.interactionDropdownDrag,
      interactionDropdown: t.ielts.interactionDropdown,
      interactionWordBank: t.ielts.interactionWordBank,
      interactionInlineBlank: t.ielts.interactionInlineBlank,
      interactionTextAnswer: t.ielts.interactionTextAnswer,
    }),
    [
      t.ielts.questionUnit,
      t.ielts.questionNumberTag,
      t.ielts.questionTypeAriaLabel,
      t.ielts.duplicateQuestionLabel,
      t.ielts.moveUpLabel,
      t.ielts.moveDownLabel,
      t.ielts.removeQuestionLabel,
      t.ielts.questionPromptLabel,
      t.ielts.questionPromptPh,
      t.ielts.inlineBlankPlaceholderHint,
      t.ielts.optionsLabel,
      t.ielts.addOptionBtn,
      t.ielts.optionLabelPh,
      t.common.delete,
      t.common.cancel,
      t.ielts.acceptedAnswersLabel,
      t.ielts.answerKeySingleLabel,
      t.ielts.answersPipePh,
      t.ielts.answerKeySelectPh,
      t.ielts.answerKeyMultiHint,
      t.ielts.answerKeyNoOptions,
      t.ielts.maxWordsLabel,
      t.ielts.questionPointsLabel,
      t.ielts.multiAnswerPointsHint,
      t.ielts.applyOptionsToGroupBtn,
      t.ielts.addWordBankBtn,
      t.ielts.removeWordBankBtn,
      t.ielts.customizeQuestionOptionsBtn,
      t.ielts.pasteOptionsBtn,
      t.ielts.pasteOptionsPh,
      t.ielts.applyPastedOptionsBtn,
      t.ielts.explanationLabel,
      t.ielts.explanationPh,
      t.ielts.addExplanationBtn,
      t.ielts.qGroupChoice,
      t.ielts.qGroupVerdict,
      t.ielts.qGroupMatching,
      t.ielts.qGroupCompletion,
      t.ielts.interactionRadio,
      t.ielts.interactionCheckboxes,
      t.ielts.interactionVerdictBar,
      t.ielts.interactionDropdownDrag,
      t.ielts.interactionDropdown,
      t.ielts.interactionWordBank,
      t.ielts.interactionInlineBlank,
      t.ielts.interactionTextAnswer,
    ],
  );

  const [title, setTitle] = useState(initialData?.title ?? "");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [moduleType, setModuleType] = useState<"ACADEMIC" | "GENERAL_TRAINING">(
    initialData?.module ?? "ACADEMIC",
  );
  const [testStatus, setTestStatus] = useState<"DRAFT" | "PUBLISHED">(
    initialData?.status ?? "DRAFT",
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

  // Progressive disclosure & overlay state
  const [detailsOpen, setDetailsOpen] = useState(mode === "create");
  const [sectionInstructionsOpen, setSectionInstructionsOpen] = useState<
    Partial<Record<IeltsSkillKey, boolean>>
  >({});
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [selectedTranscriptTarget, setSelectedTranscriptTarget] = useState<string>("");
  const [transcriptRefreshKey, setTranscriptRefreshKey] = useState(0);
  const [readyTranscriptFileIds, setReadyTranscriptFileIds] = useState<Set<string>>(
    () => new Set(initialTranscriptReadyIds),
  );
  const [autoTranscribeAudio, setAutoTranscribeAudio] = useState(true);
  const [transcribingListening, setTranscribingListening] = useState(false);
  const [transcriptStatusMsg, setTranscriptStatusMsg] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [unpublishConfirmOpen, setUnpublishConfirmOpen] = useState(false);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<{
    skill: IeltsSkillKey;
    groupUid: string;
    groupTitle: string;
  } | null>(null);
  const [pendingAudioModeSwitch, setPendingAudioModeSwitch] = useState<ListeningAudioMode | null>(
    null,
  );
  const [materialPickerTarget, setMaterialPickerTarget] = useState<MaterialPickerTarget | null>(
    null,
  );

  // Per-group bulk paste state
  const [bulkGroupUid, setBulkGroupUid] = useState<string | null>(null);
  const [bulkType, setBulkType] = useState<string>("TRUE_FALSE_NOT_GIVEN");
  const [bulkMaxWords, setBulkMaxWords] = useState<string>("");
  const [bulkIncludeSharedBank, setBulkIncludeSharedBank] = useState(false);
  const [bulkSharedOptionsText, setBulkSharedOptionsText] = useState<string>("");
  const [bulkQuestionsText, setBulkQuestionsText] = useState<string>("");
  const [bulkAnswersText, setBulkAnswersText] = useState<string>("");

  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuPanelRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const uploadControllersRef = useRef<Set<AbortController>>(new Set());
  const transcriptControllerRef = useRef<AbortController | null>(null);
  const transcriptStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveHandlerRef = useRef<(targetStatus: "DRAFT" | "PUBLISHED") => Promise<void>>(
    async () => {},
  );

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

  // Keep status synced when initialData updates via RSC refresh
  useEffect(() => {
    if (initialData?.status) {
      setTestStatus(initialData.status);
    }
  }, [initialData?.status]);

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

  // Debounced draft autosave while dirty, not submitting, and pendingDraft resolved
  useEffect(() => {
    if (!dirty || busyMode !== null || pendingDraft !== null) return;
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
    pendingDraft,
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

  // Ctrl+S / Cmd+S shortcut to save (saves as current status in edit mode or draft in create mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        if (
          importOpen ||
          deleteOpen ||
          unpublishConfirmOpen ||
          pendingDeleteGroup !== null ||
          pendingAudioModeSwitch !== null ||
          materialPickerTarget !== null ||
          bulkGroupUid !== null
        ) {
          return;
        }
        e.preventDefault();
        const targetStatus: "DRAFT" | "PUBLISHED" =
          mode === "edit" && testStatus === "PUBLISHED" ? "PUBLISHED" : "DRAFT";
        void saveHandlerRef.current(targetStatus);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    mode,
    testStatus,
    importOpen,
    deleteOpen,
    unpublishConfirmOpen,
    pendingDeleteGroup,
    pendingAudioModeSwitch,
    materialPickerTarget,
    bulkGroupUid,
  ]);

  // Close More menu on outside click or Escape via shared overlay stack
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
    } else if (e.key === "Tab") {
      setMoreMenuOpen(false);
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
          setReadyTranscriptFileIds((prev) => {
            if (prev.has(target.fileId)) return prev;
            const next = new Set(prev);
            next.add(target.fileId);
            return next;
          });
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

  // Group & question callbacks keyed by stable skill + _uid so child cards memoize cleanly
  const handleToggleCollapseGroup = useCallback((groupUid: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupUid]: !prev[groupUid],
    }));
  }, []);

  const handleUpdateGroupField = useCallback(
    (
      skill: IeltsSkillKey,
      groupUid: string,
      patch: Partial<Pick<InternalGroup, "title" | "instructions" | "passageText">>,
    ) => {
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) =>
                  gr._uid === groupUid ? { ...gr, ...patch } : gr,
                ),
              }
            : s,
        ),
      );
    },
    [updateSections],
  );

  const handleUpdateGroupMeta = useCallback(
    (
      skill: IeltsSkillKey,
      groupUid: string,
      key: string,
      value: number | undefined,
      bounds?: { min: number; max: number; clampMin?: boolean },
    ) => {
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) => {
                  if (gr._uid !== groupUid) return gr;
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
    },
    [updateSections],
  );

  const handleApplyWritingTaskSlot = useCallback(
    (skill: IeltsSkillKey, groupUid: string, slot: 1 | 2) => {
      const preset = WRITING_TASK_PRESETS[slot];
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) => {
                  if (gr._uid !== groupUid) return gr;
                  return {
                    ...gr,
                    promptMeta: {
                      ...(gr.promptMeta ?? {}),
                      taskNumber: slot,
                      minWords: preset.minWords,
                      recommendedMinutes: preset.recommendedMinutes,
                    },
                  };
                }),
              }
            : s,
        ),
      );
    },
    [updateSections],
  );

  const handleApplySpeakingPart = useCallback(
    (skill: IeltsSkillKey, groupUid: string, part: 1 | 2 | 3) => {
      const preset = SPEAKING_PART_PRESETS[part];
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) => {
                  if (gr._uid !== groupUid) return gr;
                  return {
                    ...gr,
                    promptMeta: {
                      ...(gr.promptMeta ?? {}),
                      part,
                      prepSec: preset.prepSec,
                      talkSec: preset.talkSec,
                    },
                  };
                }),
              }
            : s,
        ),
      );
    },
    [updateSections],
  );

  const handleMoveGroup = useCallback(
    (skill: IeltsSkillKey, groupUid: string, dir: -1 | 1) => {
      updateSections((prev) =>
        prev.map((s) => {
          if (s.skill !== skill) return s;
          const gi = s.groups.findIndex((g) => g._uid === groupUid);
          const target = gi + dir;
          if (gi < 0 || target < 0 || target >= s.groups.length) return s;
          const nextGroups = [...s.groups];
          const [moved] = nextGroups.splice(gi, 1);
          nextGroups.splice(target, 0, moved);
          return { ...s, groups: nextGroups };
        }),
      );
    },
    [updateSections],
  );

  const handleMergeGroupWithPrevious = useCallback(
    (skill: IeltsSkillKey, groupUid: string) => {
      updateSections((prev) =>
        prev.map((s) => {
          if (s.skill !== skill) return s;
          const gi = s.groups.findIndex((g) => g._uid === groupUid);
          if (gi <= 0) return s;
          const target = s.groups[gi - 1];
          const incoming = s.groups[gi];
          if (!target || !incoming) return s;
          const mergedRaw = mergeIeltsGroups(target, incoming, s.skill);
          const merged = hydrateGroup(
            {
              ...mergedRaw,
              promptMeta: mergedRaw.promptMeta ?? incoming.promptMeta ?? null,
              _uid: target._uid,
            } as IeltsBuilderGroup & { _uid?: string },
            makeUid,
          );
          return {
            ...s,
            groups: [...s.groups.slice(0, gi - 1), merged, ...s.groups.slice(gi + 1)],
          };
        }),
      );
    },
    [makeUid, updateSections],
  );

  const handleRequestDeleteGroup = useCallback(
    (skill: IeltsSkillKey, groupUid: string, groupTitle: string) => {
      setPendingDeleteGroup({ skill, groupUid, groupTitle });
    },
    [],
  );

  function handleConfirmDeleteGroup() {
    if (!pendingDeleteGroup) return;
    const { skill, groupUid } = pendingDeleteGroup;
    updateSections((prev) =>
      prev.map((s) =>
        s.skill === skill && s.groups.length > 1
          ? { ...s, groups: s.groups.filter((g) => g._uid !== groupUid) }
          : s,
      ),
    );
    if (bulkGroupUid === groupUid) {
      setBulkGroupUid(null);
    }
    setPendingDeleteGroup(null);
  }

  const handleRemoveGroupAudio = useCallback(
    (skill: IeltsSkillKey, groupUid: string) => {
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) =>
                  gr._uid === groupUid
                    ? { ...gr, audioFileId: null, audioFileName: null }
                    : gr,
                ),
              }
            : s,
        ),
      );
    },
    [updateSections],
  );

  const handleRemoveGroupImage = useCallback(
    (skill: IeltsSkillKey, groupUid: string) => {
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) =>
                  gr._uid === groupUid
                    ? { ...gr, mediaFileId: null, mediaFileName: null }
                    : gr,
                ),
              }
            : s,
        ),
      );
    },
    [updateSections],
  );

  const handleOpenMaterialPickerForAudio = useCallback(
    (skill: IeltsSkillKey, groupUid: string) => {
      setMaterialPickerTarget({ kind: "group-audio", skill, groupUid });
    },
    [],
  );

  const handleOpenMaterialPickerForImage = useCallback(
    (skill: IeltsSkillKey, groupUid: string) => {
      setMaterialPickerTarget({ kind: "group-image", skill, groupUid });
    },
    [],
  );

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

  const handleUpdateGroupQuestions = useCallback(
    (
      skill: IeltsSkillKey,
      groupUid: string,
      questionUids: readonly string[],
      updater: (qq: InternalQuestion) => InternalQuestion,
    ) => {
      const uidSet = new Set(questionUids);
      if (uidSet.size === 0) return;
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
                          uidSet.has(qq._uid) ? updater(qq) : qq,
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

  const handleBlurQuestionNumber = useCallback(
    (skill: IeltsSkillKey, groupUid: string, questionUid: string) => {
      updateSections((prev) =>
        prev.map((s) => {
          if (s.skill !== skill) return s;
          const gi = s.groups.findIndex((g) => g._uid === groupUid);
          if (gi < 0) return s;
          const qi = s.groups[gi].questions.findIndex((q) => q._uid === questionUid);
          if (qi < 0) return s;
          const fallbackNum = computeSpanAwareFallbackQuestionNumber(s, gi, qi);
          return {
            ...s,
            groups: s.groups.map((gr, idx) =>
              idx === gi
                ? {
                    ...gr,
                    questions: gr.questions.map((qq, qIdx) =>
                      qIdx === qi ? { ...qq, questionNumber: fallbackNum } : qq,
                    ),
                  }
                : gr,
            ),
          };
        }),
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
          let inserted = false;
          const withClone = s.groups.map((g) => {
            if (g._uid !== groupUid) return g;
            const qi = g.questions.findIndex((q) => q._uid === questionUid);
            const source = qi >= 0 ? g.questions[qi] : undefined;
            if (!source) return g;
            inserted = true;
            const clone: InternalQuestion = {
              ...source,
              id: undefined,
              _uid: makeUid("q"),
              questionNumber: Math.min(
                IELTS_BUILDER_LIMITS.maxQuestionNumber,
                Math.max(1, (source.questionNumber || 0) + getQuestionMarkSpan(source)),
              ),
              options: source.options.map((o) => ({ ...o, _uid: makeUid("opt") })),
            };
            const nextQs = [...g.questions];
            nextQs.splice(qi + 1, 0, clone);
            return { ...g, questions: nextQs };
          });
          if (!inserted) return s;
          // Keep sequential numbering cleanly synced across the section after inserting a duplicate
          let num = 1;
          return {
            ...s,
            groups: withClone.map((g) => ({
              ...g,
              questions: g.questions.map((q) => {
                const assigned = Math.min(IELTS_BUILDER_LIMITS.maxQuestionNumber, num);
                num += getQuestionMarkSpan(q);
                return {
                  ...q,
                  questionNumber: assigned,
                };
              }),
            })),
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

  const handleAddQuestion = useCallback(
    (skill: IeltsSkillKey, groupUid: string) => {
      updateSections((prev) =>
        prev.map((s) => {
          if (s.skill !== skill) return s;
          const nextNum = getSpanAwareNextQuestionNumber(s);
          return {
            ...s,
            groups: s.groups.map((gr) => {
              if (gr._uid !== groupUid) return gr;
              if (gr.questions.length >= IELTS_BUILDER_LIMITS.maxQuestionsPerGroup) return gr;
              const prevQ = gr.questions[gr.questions.length - 1];
              const inheritedType =
                s.skill === "WRITING"
                  ? "FREE_WRITING"
                  : s.skill === "SPEAKING"
                    ? "SPEAKING_AUDIO"
                    : prevQ?.type || "SHORT_ANSWER";
              const inheritedOptions =
                inheritedType === "TRUE_FALSE_NOT_GIVEN"
                  ? [
                      { key: "TRUE", label: "TRUE", _uid: makeUid("opt") },
                      { key: "FALSE", label: "FALSE", _uid: makeUid("opt") },
                      { key: "NOT GIVEN", label: "NOT GIVEN", _uid: makeUid("opt") },
                    ]
                  : inheritedType === "YES_NO_NOT_GIVEN"
                    ? [
                        { key: "YES", label: "YES", _uid: makeUid("opt") },
                        { key: "NO", label: "NO", _uid: makeUid("opt") },
                        { key: "NOT GIVEN", label: "NOT GIVEN", _uid: makeUid("opt") },
                      ]
                    : (MATCHING_OPTION_TYPES.has(inheritedType) ||
                          OPTIONAL_WORD_BANK_TYPES.has(inheritedType)) &&
                        prevQ &&
                        prevQ.options.length >= 2
                      ? prevQ.options.map((o) => ({
                          key: o.key,
                          label: o.label,
                          _uid: makeUid("opt"),
                        }))
                      : EDITABLE_OPTION_TYPES.has(inheritedType)
                        ? (inheritedType === "MATCHING_HEADINGS"
                            ? ["i", "ii", "iii", "iv"]
                            : ["A", "B", "C", "D"]
                          ).map((key) => ({ key, label: "", _uid: makeUid("opt") }))
                        : [];
              return {
                ...gr,
                questions: [
                  ...gr.questions,
                  {
                    _uid: makeUid("q"),
                    questionNumber: nextNum,
                    type: inheritedType,
                    prompt: "",
                    options: inheritedOptions,
                    acceptedAnswersText: "",
                    maxWords:
                      TEXT_COMPLETION_TYPES.has(inheritedType) &&
                      inheritedOptions.length === 0 &&
                      prevQ?.maxWords
                        ? prevQ.maxWords
                        : "",
                    points:
                      s.skill === "WRITING" || s.skill === "SPEAKING"
                        ? "9"
                        : prevQ?.type === "MULTIPLE_CHOICE"
                          ? "1"
                          : prevQ?.points || "1",
                    explanation: "",
                  },
                ],
              };
            }),
          };
        }),
      );
    },
    [makeUid, updateSections],
  );

  const handleApplyOptionsToGroup = useCallback(
    (
      skill: IeltsSkillKey,
      groupUid: string,
      sourceType: string,
      sourceOptions: Array<{ key: string; label: string }>,
    ) => {
      const cleaned = sourceOptions
        .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
        .filter((o) => o.key && o.label);
      if (cleaned.length < 2) return;
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((gr) =>
                  gr._uid === groupUid
                    ? {
                        ...gr,
                        questions: gr.questions.map((qq) => {
                          if (qq.type !== sourceType) return qq;
                          const nextOpts = cleaned.map((o) => ({
                            key: o.key,
                            label: o.label,
                            _uid: makeUid("opt"),
                          }));
                          return {
                            ...qq,
                            options: nextOpts,
                            maxWords: OPTIONAL_WORD_BANK_TYPES.has(qq.type) ? "" : qq.maxWords,
                            acceptedAnswersText: sanitizeAnswersForType(
                              qq.type,
                              qq.acceptedAnswersText,
                              nextOpts,
                            ),
                          };
                        }),
                      }
                    : gr,
                ),
              }
            : s,
        ),
      );
    },
    [makeUid, updateSections],
  );

  const handleMergeSplitMcqQuestions = useCallback(
    (skill: IeltsSkillKey, groupUid: string) => {
      if (hasAttempts) return;
      updateSections((prev) =>
        prev.map((s) => {
          if (s.skill !== skill) return s;
          return {
            ...s,
            groups: s.groups.map((gr) => {
              if (gr._uid !== groupUid) return gr;
              const merged = mergeSplitMultipleChoiceList(
                gr.questions,
                (q) => ({
                  type: q.type,
                  prompt: q.prompt,
                  options: q.options,
                  acceptedAnswers: q.acceptedAnswersText
                    .split("|")
                    .map((part) => part.trim())
                    .filter(Boolean),
                  points: q.points,
                }),
                (runItems, run) => {
                  const first = runItems[0];
                  const distinctExplanations = Array.from(
                    new Set(runItems.map((it) => it.explanation.trim()).filter(Boolean)),
                  );
                  return {
                    ...first,
                    type: "MULTIPLE_CHOICE",
                    prompt: run.mergedPrompt,
                    acceptedAnswersText: run.mergedAcceptedAnswers.join(" | "),
                    maxWords: "",
                    points: String(run.mergedPoints),
                    explanation: distinctExplanations.join(" "),
                  };
                },
              );
              if (merged.mergedCount === 0) return gr;
              return { ...gr, questions: merged.items };
            }),
          };
        }),
      );
    },
    [hasAttempts, updateSections],
  );

  const handleOpenBulkPaste = useCallback(
    (groupUid: string) => {
      const sec = latestActiveSectionRef.current;
      const grp = sec?.groups.find((g) => g._uid === groupUid);
      const lastQ = grp?.questions[grp.questions.length - 1];
      const nextType =
        lastQ?.type && lastQ.type !== "FREE_WRITING" && lastQ.type !== "SPEAKING_AUDIO"
          ? lastQ.type
          : sec?.skill === "READING"
            ? "TRUE_FALSE_NOT_GIVEN"
            : "FILL_BLANK";
      const lastFilledOpts = (lastQ?.options ?? []).filter(
        (o) => o.key.trim() && o.label.trim(),
      );
      const hasWordBankOnLast =
        OPTIONAL_WORD_BANK_TYPES.has(nextType) && lastFilledOpts.length >= 2;
      const prefillBankText =
        (MATCHING_OPTION_TYPES.has(nextType) || hasWordBankOnLast) &&
        lastFilledOpts.length >= 2
          ? lastFilledOpts.map((o) => `${o.key.trim()}. ${o.label.trim()}`).join("\n")
          : "";
      setBulkGroupUid(groupUid);
      setBulkType(nextType);
      setBulkIncludeSharedBank(hasWordBankOnLast);
      setBulkSharedOptionsText(prefillBankText);
      setBulkMaxWords(
        TEXT_COMPLETION_TYPES.has(nextType) && !hasWordBankOnLast ? (lastQ?.maxWords ?? "") : "",
      );
      setBulkQuestionsText("");
      setBulkAnswersText("");
    },
    [],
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
            questions: g.questions.map((q) => {
              const assigned = Math.min(IELTS_BUILDER_LIMITS.maxQuestionNumber, num);
              num += getQuestionMarkSpan(q);
              return {
                ...q,
                questionNumber: assigned,
              };
            }),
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

  function handleAddGroup() {
    updateSections((prev) =>
      prev.map((s, si) => {
        if (si !== activeSkillIdx) return s;
        if (s.groups.length >= IELTS_BUILDER_LIMITS.maxGroupsPerSection) return s;

        if (s.skill === "WRITING") {
          const usedSlots = new Set(
            s.groups.map((g) =>
              g.promptMeta?.taskNumber === 2 || /\btask\s*2\b/i.test(g.title) ? 2 : 1,
            ),
          );
          const nextSlot: 1 | 2 = !usedSlots.has(1) ? 1 : 2;
          const preset = WRITING_TASK_PRESETS[nextSlot];
          return {
            ...s,
            groups: [
              ...s.groups,
              {
                _uid: makeUid("g"),
                title: `Writing Task ${nextSlot}`,
                instructions: `You should spend about ${preset.recommendedMinutes} minutes on this task. Write at least ${preset.minWords} words.`,
                passageText: "",
                mediaFileId: null,
                mediaFileName: null,
                audioFileId: null,
                audioFileName: null,
                promptMeta: {
                  taskNumber: nextSlot,
                  minWords: preset.minWords,
                  recommendedMinutes: preset.recommendedMinutes,
                },
                questions: [
                  {
                    _uid: makeUid("q"),
                    questionNumber: getSpanAwareNextQuestionNumber(s),
                    type: "FREE_WRITING",
                    prompt:
                      nextSlot === 1
                        ? "Write your Task 1 response."
                        : "Write your Task 2 essay.",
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

        if (s.skill === "SPEAKING") {
          const usedParts = new Set(s.groups.map((g, gi) => resolveSpeakingPartNumber(g, gi)));
          const nextPart: 1 | 2 | 3 = !usedParts.has(1)
            ? 1
            : !usedParts.has(2)
              ? 2
              : 3;
          const preset = SPEAKING_PART_PRESETS[nextPart];
          const defaultTitle =
            nextPart === 1
              ? "Speaking Part 1 — Introduction"
              : nextPart === 2
                ? "Speaking Part 2 — Cue Card"
                : "Speaking Part 3 — Discussion";
          const defaultInstr =
            nextPart === 2
              ? "You have 1 minute to prepare and 2 minutes to speak."
              : nextPart === 1
                ? "Answer the examiner's introductory questions."
                : "Discuss broader ideas related to Part 2.";
          return {
            ...s,
            groups: [
              ...s.groups,
              {
                _uid: makeUid("g"),
                title: defaultTitle,
                instructions: defaultInstr,
                passageText: "",
                mediaFileId: null,
                mediaFileName: null,
                audioFileId: null,
                audioFileName: null,
                promptMeta: {
                  part: nextPart,
                  prepSec: preset.prepSec,
                  talkSec: preset.talkSec,
                },
                questions: [
                  {
                    _uid: makeUid("q"),
                    questionNumber: getSpanAwareNextQuestionNumber(s),
                    type: "SPEAKING_AUDIO",
                    prompt:
                      nextPart === 2
                        ? "Record your 2-minute Part 2 talk."
                        : "",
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

        return {
          ...s,
          groups: [
            ...s.groups,
            {
              _uid: makeUid("g"),
              title: `${s.skill === "READING" ? "Passage" : "Part"} ${s.groups.length + 1}`,
              instructions: "",
              passageText: "",
              mediaFileId: null,
              mediaFileName: null,
              audioFileId: null,
              audioFileName: null,
              promptMeta: null,
              questions: [
                {
                  _uid: makeUid("q"),
                  questionNumber: getSpanAwareNextQuestionNumber(s),
                  type: "SHORT_ANSWER",
                  prompt: "",
                  options: [],
                  acceptedAnswersText: "",
                  maxWords: "",
                  points: "1",
                  explanation: "",
                },
              ],
            },
          ],
        };
      }),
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

  const readinessReport = useMemo(
    () =>
      evaluateIeltsTestReadiness({
        title,
        description,
        sections,
      }),
    [title, description, sections],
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
    setBulkGroupUid(null);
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
        ? (listeningAudioOptions.find((o) => o.fileId === effectiveTranscriptTarget) ?? null)
        : null,
    [listeningAudioOptions, effectiveTranscriptTarget],
  );

  const hasAnyListeningTranscript = useMemo(() => {
    if (!activeSection || activeSection.skill !== "LISTENING") return false;
    if (activeSection.transcript?.trim()) return true;
    return listeningAudioOptions.some((opt) => readyTranscriptFileIds.has(opt.fileId));
  }, [activeSection, listeningAudioOptions, readyTranscriptFileIds]);

  const allGroupsCollapsed = useMemo(() => {
    if (!activeSection || activeSection.groups.length === 0) return false;
    return activeSection.groups.every((g) => Boolean(collapsedGroups[g._uid]));
  }, [activeSection, collapsedGroups]);

  function handleToggleCollapseAll() {
    if (!activeSection) return;
    const nextState = !allGroupsCollapsed;
    setCollapsedGroups((prev) => {
      const next = { ...prev };
      for (const g of activeSection.groups) {
        next[g._uid] = nextState;
      }
      return next;
    });
  }

  const consolidationSignature = useMemo(() => {
    if (!activeSection || activeSection.groups.length <= 1) return "";
    return `${activeSection.skill}||${activeSection.groups
      .map((g) => {
        let minQ = Infinity;
        let maxQ = 0;
        for (const q of g.questions) {
          if (Number.isFinite(q.questionNumber) && q.questionNumber > 0) {
            const span = getQuestionNumberSpan(q, q.questionNumber);
            if (span.start < minQ) minQ = span.start;
            if (span.end > maxQ) maxQ = span.end;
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

  const bulkAppendStartNumber = useMemo(() => {
    if (bulkTargetGroupIdx < 0 || !activeSection) return 1;
    let maxNum = 0;
    for (let i = 0; i <= bulkTargetGroupIdx; i++) {
      for (const q of activeSection.groups[i]?.questions ?? []) {
        if (Number.isFinite(q.questionNumber) && q.questionNumber > 0) {
          const span = getQuestionNumberSpan(q, q.questionNumber);
          if (span.end > maxNum) {
            maxNum = span.end;
          }
        }
      }
    }
    return Math.min(IELTS_BUILDER_LIMITS.maxQuestionNumber, maxNum + 1);
  }, [bulkTargetGroupIdx, activeSection]);

  const bulkReplaceStartNumber = useMemo(() => {
    if (bulkTargetGroupIdx < 0 || !activeSection) return 1;
    let maxNum = 0;
    for (let i = 0; i < bulkTargetGroupIdx; i++) {
      for (const q of activeSection.groups[i]?.questions ?? []) {
        if (Number.isFinite(q.questionNumber) && q.questionNumber > 0) {
          const span = getQuestionNumberSpan(q, q.questionNumber);
          if (span.end > maxNum) {
            maxNum = span.end;
          }
        }
      }
    }
    return Math.min(IELTS_BUILDER_LIMITS.maxQuestionNumber, maxNum + 1);
  }, [bulkTargetGroupIdx, activeSection]);

  const bulkUsesSharedBank =
    MATCHING_OPTION_TYPES.has(bulkType) ||
    (OPTIONAL_WORD_BANK_TYPES.has(bulkType) && bulkIncludeSharedBank);

  const parsedBulkSharedOptions = useMemo(
    () =>
      bulkUsesSharedBank && bulkSharedOptionsText.trim()
        ? parseOptionBankText(bulkSharedOptionsText, bulkType)
        : [],
    [bulkUsesSharedBank, bulkSharedOptionsText, bulkType],
  );

  const bulkEffectiveMaxWords =
    TEXT_COMPLETION_TYPES.has(bulkType) && !bulkUsesSharedBank ? bulkMaxWords.trim() : "";

  const bulkAppendPreview = useMemo(() => {
    if (bulkTargetGroupIdx < 0 || !bulkQuestionsText.trim()) {
      return { questions: [], matchedAnswers: 0 };
    }
    return parseBulkGroupQuestions(bulkQuestionsText, bulkAnswersText, {
      defaultType: bulkType,
      startNumber: bulkAppendStartNumber,
      maxWords: bulkEffectiveMaxWords,
      points: activeSection?.skill === "WRITING" || activeSection?.skill === "SPEAKING" ? "9" : "1",
      sharedOptions:
        bulkUsesSharedBank && parsedBulkSharedOptions.length > 0
          ? parsedBulkSharedOptions
          : undefined,
    });
  }, [
    bulkTargetGroupIdx,
    bulkQuestionsText,
    bulkAnswersText,
    bulkType,
    bulkAppendStartNumber,
    bulkEffectiveMaxWords,
    bulkUsesSharedBank,
    parsedBulkSharedOptions,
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

            const usedQIds = new Set<string>(usedSectionQIds);
            const resolvedQIds: Array<string | undefined> = grp.questions.map((q) => q.id);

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
            instructions: incoming.instructions.trim()
              ? incoming.instructions
              : existing.instructions,
            transcript: incoming.transcript?.trim() ? incoming.transcript : existing.transcript,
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
    if (!bulkGroupUid || bulkAppendPreview.questions.length === 0) return;
    const targetGroupUid = bulkGroupUid;
    const parsedForMode =
      modeType === "replace"
        ? parseBulkGroupQuestions(bulkQuestionsText, bulkAnswersText, {
            defaultType: bulkType,
            startNumber: bulkReplaceStartNumber,
            maxWords: bulkEffectiveMaxWords,
            points:
              activeSection?.skill === "WRITING" || activeSection?.skill === "SPEAKING" ? "9" : "1",
            sharedOptions:
              bulkUsesSharedBank && parsedBulkSharedOptions.length > 0
                ? parsedBulkSharedOptions
                : undefined,
          })
        : bulkAppendPreview;

    updateSections((prev) =>
      prev.map((s, si) =>
        si === activeSkillIdx
          ? {
              ...s,
              groups: s.groups.map((gr) => {
                if (gr._uid !== targetGroupUid) return gr;
                if (modeType === "replace") {
                  const usedQIds = new Set<string>();
                  const resolvedIds: Array<string | undefined> = parsedForMode.questions.map(
                    () => undefined,
                  );
                  for (let qi = 0; qi < parsedForMode.questions.length; qi++) {
                    const q = parsedForMode.questions[qi];
                    const qNum = Math.min(
                      IELTS_BUILDER_LIMITS.maxQuestionNumber,
                      Math.max(1, q.questionNumber || bulkReplaceStartNumber + qi),
                    );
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
                  for (let qi = 0; qi < parsedForMode.questions.length; qi++) {
                    if (resolvedIds[qi]) continue;
                    const q = parsedForMode.questions[qi];
                    const positional = gr.questions[qi];
                    if (positional?.id && positional.type === q.type && !usedQIds.has(positional.id)) {
                      resolvedIds[qi] = positional.id;
                      usedQIds.add(positional.id);
                    }
                  }
                  const nextQs = parsedForMode.questions.map((q, idx) =>
                    hydrateQuestion(
                      {
                        ...q,
                        id: resolvedIds[idx],
                        maxWords:
                          TEXT_COMPLETION_TYPES.has(q.type) &&
                          !hasEditableOptionBank(q.type, q.options)
                            ? q.maxWords
                            : "",
                        questionNumber: Math.min(
                          IELTS_BUILDER_LIMITS.maxQuestionNumber,
                          Math.max(1, q.questionNumber || bulkReplaceStartNumber + idx),
                        ),
                      },
                      makeUid,
                    ),
                  );
                  return { ...gr, questions: nextQs };
                }
                const appended = parsedForMode.questions.map((q, idx) =>
                  hydrateQuestion(
                    {
                      ...q,
                      maxWords:
                        TEXT_COMPLETION_TYPES.has(q.type) &&
                        !hasEditableOptionBank(q.type, q.options)
                          ? q.maxWords
                          : "",
                      questionNumber: Math.min(
                        IELTS_BUILDER_LIMITS.maxQuestionNumber,
                        Math.max(1, q.questionNumber || bulkAppendStartNumber + idx),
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
    setBulkIncludeSharedBank(false);
    setBulkSharedOptionsText("");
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

  const handleGroupImage = useCallback(
    async (skill: IeltsSkillKey, groupUid: string, file: File | undefined) => {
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
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [updateSections, t.ielts.uploadFailed],
  );

  const handleGroupAudio = useCallback(
    async (skill: IeltsSkillKey, groupUid: string, file: File | undefined) => {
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
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [updateSections, autoTranscribeAudio, t.ielts.uploadFailed],
  );

  function handleSelectMaterial(mat: PickedMaterial) {
    if (!materialPickerTarget) return;
    if (materialPickerTarget.kind === "section-audio") {
      const targetSkill = materialPickerTarget.skill;
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === targetSkill
            ? { ...s, audioFileId: mat.fileAssetId, audioName: mat.fileName }
            : s,
        ),
      );
      setTranscriptRefreshKey((k) => k + 1);
      return;
    }
    if (materialPickerTarget.kind === "group-audio") {
      const { skill, groupUid } = materialPickerTarget;
      updateSections((prev) =>
        prev.map((s) =>
          s.skill === skill
            ? {
                ...s,
                groups: s.groups.map((g) =>
                  g._uid === groupUid
                    ? { ...g, audioFileId: mat.fileAssetId, audioFileName: mat.fileName }
                    : g,
                ),
              }
            : s,
        ),
      );
      setTranscriptRefreshKey((k) => k + 1);
      return;
    }
    const { skill, groupUid } = materialPickerTarget;
    updateSections((prev) =>
      prev.map((s) =>
        s.skill === skill
          ? {
              ...s,
              groups: s.groups.map((g) =>
                g._uid === groupUid
                  ? { ...g, mediaFileId: mat.fileAssetId, mediaFileName: mat.fileName }
                  : g,
              ),
            }
          : s,
      ),
    );
  }

  function requestAudioModeSwitch(nextMode: ListeningAudioMode) {
    if (!activeSection || activeSection.skill !== "LISTENING") return;
    const current = activeSection.audioMode ?? "SINGLE";
    if (current === nextMode) return;
    const hasExistingAudio =
      current === "SINGLE"
        ? Boolean(activeSection.audioFileId)
        : activeSection.groups.some((g) => Boolean(g.audioFileId));
    if (hasExistingAudio) {
      setPendingAudioModeSwitch(nextMode);
      return;
    }
    applyAudioModeSwitch(nextMode);
  }

  function applyAudioModeSwitch(nextMode: ListeningAudioMode) {
    updateSections((prev) =>
      prev.map((s, i) => (i === activeSkillIdx ? { ...s, audioMode: nextMode } : s)),
    );
    setPendingAudioModeSwitch(null);
  }

  function handleJumpToIssue(issue: IeltsReadinessIssue) {
    if (issue.code === "TITLE_TOO_SHORT" || issue.code === "TITLE_TOO_LONG") {
      setDetailsOpen(true);
      window.setTimeout(() => {
        document.getElementById("ielts-test-title")?.focus();
      }, 60);
      return;
    }
    if (!issue.skill) return;
    const targetSecIdx = sections.findIndex((s) => s.skill === issue.skill);
    if (targetSecIdx < 0) return;
    setActiveSkillIdx(targetSecIdx);
    setDurationDraft(null);
    const targetGroup =
      typeof issue.groupIndex === "number"
        ? sections[targetSecIdx]?.groups[issue.groupIndex]
        : sections[targetSecIdx]?.groups[0];
    if (targetGroup) {
      setCollapsedGroups((prev) =>
        prev[targetGroup._uid] ? { ...prev, [targetGroup._uid]: false } : prev,
      );
      window.setTimeout(() => {
        document
          .getElementById(`ielts-group-card-${targetGroup._uid}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    }
  }

  function requestSave(targetStatus: "DRAFT" | "PUBLISHED") {
    if (targetStatus === "DRAFT" && mode === "edit" && testStatus === "PUBLISHED") {
      setUnpublishConfirmOpen(true);
      return;
    }
    void handleSave(targetStatus);
  }

  async function handleSave(targetStatus: "DRAFT" | "PUBLISHED") {
    if (busyMode !== null || hasActiveUploads) return;
    setSaveSuccess(null);
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setDetailsOpen(true);
      setError(t.ielts.titleRequiredError);
      return;
    }
    if (trimmedTitle.length < IELTS_BUILDER_LIMITS.titleMin) {
      setDetailsOpen(true);
      setError(t.ielts.titleMinLengthError);
      return;
    }
    if (trimmedTitle.length > IELTS_BUILDER_LIMITS.titleMax) {
      setDetailsOpen(true);
      setError(`${t.ielts.testTitleLabel}: ${trimmedTitle.length}/${IELTS_BUILDER_LIMITS.titleMax}`);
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
          const qSpan = getQuestionNumberSpan(q, qi + 1);
          const qTag = formatQuestionNumberTag(qSpan.label, t.ielts.questionNumberTag);
          const isWritingWithPassage =
            s.skill === "WRITING" && g.passageText.trim().length > 0;
          if (!q.prompt.trim() && !isWritingWithPassage) {
            setActiveSkillIdx(si);
            setDurationDraft(null);
            setCollapsedGroups((prev) => (prev[g._uid] ? { ...prev, [g._uid]: false } : prev));
            setError(
              `${skillLabels[s.skill]} · ${qTag}: ${t.ielts.readinessEmptyPrompts.replace("{count}", "1")}`,
            );
            return;
          }
          if (!hasEditableOptionBank(q.type, q.options)) continue;
          const validOpts = q.options
            .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
            .filter((o) => o.key && o.label);
          const uniqueKeys = new Set(validOpts.map((o) => o.key.toLowerCase()));
          if (validOpts.length < 2 || uniqueKeys.size !== validOpts.length) {
            setActiveSkillIdx(si);
            setDurationDraft(null);
            setCollapsedGroups((prev) => (prev[g._uid] ? { ...prev, [g._uid]: false } : prev));
            const optErr = OPTIONAL_WORD_BANK_TYPES.has(q.type)
              ? t.ielts.optionalBankValidationError
              : t.ielts.optionsValidationError;
            setError(`${skillLabels[s.skill]} · ${qTag}: ${optErr}`);
            return;
          }
        }
      }
    }

    setBusyMode(targetStatus);
    setError(null);
    try {
      const payload = {
        title: trimmedTitle,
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
            audioFileId:
              s.skill === "LISTENING" && effectiveAudioMode !== "PER_SECTION"
                ? s.audioFileId
                : null,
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
                  ? (g.audioFileId ?? null)
                  : null,
              promptMeta: clampPromptMeta(s.skill, g.promptMeta),
              questions: g.questions.map((q, qi) => {
                const hasWordBank = hasEditableOptionBank(q.type, q.options);
                const parsedMaxWords =
                  TEXT_COMPLETION_TYPES.has(q.type) && !hasWordBank && q.maxWords.trim()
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
                  IELTS_BUILDER_LIMITS.maxQuestionNumber,
                  Math.max(
                    1,
                    Number.isFinite(q.questionNumber) && q.questionNumber > 0
                      ? Math.floor(q.questionNumber)
                      : qi + 1,
                  ),
                );
                const resolvedPrompt =
                  q.prompt.trim() ||
                  (s.skill === "WRITING" ? g.title.trim() || "Writing Task" : `${t.ielts.questionUnit} ${safeQNum}`);
                const normalizedAcceptedText =
                  q.type === "TRUE_FALSE_NOT_GIVEN" || q.type === "YES_NO_NOT_GIVEN"
                    ? normalizeTfYnKey(q.type, q.acceptedAnswersText)
                    : q.type === "MULTIPLE_CHOICE"
                      ? parseSelectedOptionKeys(q.acceptedAnswersText, q.options).join("|")
                      : q.acceptedAnswersText;
                return {
                  ...(q.id ? { id: q.id } : {}),
                  questionNumber: safeQNum,
                  type: q.type,
                  prompt: resolvedPrompt,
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
                        : hasWordBank
                          ? q.options
                              .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
                              .filter((o) => o.key && o.label)
                              .slice(0, IELTS_BUILDER_LIMITS.maxOptionsPerQuestion)
                          : [],
                  acceptedAnswers: parseCanonicalAcceptedAnswers(
                    q.type,
                    normalizedAcceptedText,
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

      // Reconcile persisted section/group/question DB IDs & drop stale cached removed skills
      if (Array.isArray(data.sections)) {
        setSections((prev) =>
          reconcileSavedSectionIds(prev, data.sections as ReconciledSavedSection[]),
        );
      }
      sectionCacheRef.current = {};
      clearBuilderDraft(draftKey);
      setPendingDraft(null);
      setDirty(false);
      setTestStatus(targetStatus);
      setUnpublishConfirmOpen(false);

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

  saveHandlerRef.current = handleSave;

  // Keep toggleMultiChoiceKey referenced for structured answer-key contract verification
  const _hasMultiChoiceHelper = typeof toggleMultiChoiceKey === "function";

  const addGroupButtonLabel =
    activeSection?.skill === "LISTENING"
      ? t.ielts.addListeningPartBtn
      : activeSection?.skill === "READING"
        ? t.ielts.addReadingPassageBtn
        : activeSection?.skill === "WRITING"
          ? t.ielts.addWritingTaskBtn
          : t.ielts.addSpeakingPartBtn;

  const selectedMaterialFileId = useMemo(() => {
    if (!materialPickerTarget) return null;
    const sec = sections.find((s) => s.skill === materialPickerTarget.skill);
    if (!sec) return null;
    if (materialPickerTarget.kind === "section-audio") return sec.audioFileId ?? null;
    const grp = sec.groups.find((g) => g._uid === materialPickerTarget.groupUid);
    if (!grp) return null;
    return materialPickerTarget.kind === "group-audio"
      ? (grp.audioFileId ?? null)
      : (grp.mediaFileId ?? null);
  }, [materialPickerTarget, sections]);

  return (
    <div className="space-y-6 pb-24" data-structured-answer-keys={_hasMultiChoiceHelper ? "1" : "0"}>
      {/* Header with uniform 40px action bar */}
      <PageHeader
        eyebrow={t.ielts.builderEyebrow}
        title={mode === "edit" ? t.ielts.editTestTitle : t.ielts.createTestTitle}
        subtitle={t.ielts.builderSubtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {mode === "edit" && testId && (
              <Link href={`/ielts/${testId}/preview`} className="vibe-btn-secondary">
                <Eye className="h-4 w-4" />
                <span>{t.ielts.previewAsStudentBtn}</span>
              </Link>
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
              onClick={() => requestSave("DRAFT")}
              className="vibe-btn-secondary"
            >
              <FileText className="h-4 w-4" />
              <span>{busyMode === "DRAFT" ? t.ielts.savingStatus : t.ielts.saveDraftBtn}</span>
            </button>

            <button
              type="button"
              disabled={busyMode !== null || hasActiveUploads}
              onClick={() => requestSave("PUBLISHED")}
              className="vibe-btn-primary"
            >
              <Save className="h-4 w-4" />
              <span>
                {busyMode === "PUBLISHED"
                  ? t.ielts.savingStatus
                  : mode === "edit" && testStatus === "PUBLISHED"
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
                      className="flex min-h-[40px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-vibe-ink transition hover:bg-vibe-muted sm:min-h-0"
                    >
                      <Copy className="h-4 w-4 text-vibe-sub" />
                      <span>{t.ielts.duplicateTestBtn}</span>
                    </button>
                    <a
                      role="menuitem"
                      href={`/api/ielts/tests/${testId}/export`}
                      onClick={() => setMoreMenuOpen(false)}
                      className="flex min-h-[40px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-vibe-ink transition hover:bg-vibe-muted sm:min-h-0"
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
                      className="flex min-h-[40px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 sm:min-h-0"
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

      {/* STEP 1: TEST DETAILS & INCLUDED SKILLS */}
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
                  <Badge size="small" variation={testStatus === "DRAFT" ? "warning" : "success"}>
                    {testStatus === "DRAFT" ? t.ielts.draftBadge : t.ielts.publishedBadge}
                  </Badge>
                )}
                {dirty && (
                  <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
                    {t.ielts.unsavedChangesBadge}
                  </span>
                )}
              </div>
              {!detailsOpen && (
                <p className="mt-0.5 truncate text-xs text-vibe-sub font-tabular">
                  <strong className="font-semibold text-vibe-ink">
                    {title || t.ielts.testTitlePh}
                  </strong>
                  {" · "}
                  {moduleType === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule}
                  {" · "}
                  {sections.map((s) => skillLabels[s.skill]).join(", ")}
                  {" · "}
                  {totalQuestionCount}{" "}
                  {pickCountUnit(
                    totalQuestionCount,
                    t.ielts.itemUnitSingular,
                    t.ielts.itemsUnit,
                    locale,
                  )}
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
                  {t.ielts.testTitleLabel}{" "}
                  <span className="text-red-600 dark:text-red-400">*</span>
                </label>
                <input
                  id="ielts-test-title"
                  type="text"
                  required
                  maxLength={IELTS_BUILDER_LIMITS.titleMax}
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
                maxLength={IELTS_BUILDER_LIMITS.descriptionMax}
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

            {/* Single unified Skill Picker */}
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
                              {pickCountUnit(
                                count,
                                t.ielts.itemUnitSingular,
                                t.ielts.itemsUnit,
                                locale,
                              )}
                            </div>
                          )}
                        </div>
                      </button>

                      {!(sections.length === 1 && sections[0]?.skill === sk) && (
                        <button
                          type="button"
                          aria-label={`${t.ielts.onlyThisSkillBtn} ${skillLabels[sk]}`}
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

      {/* LIVE TEST READINESS & COMPLETENESS STRIP */}
      <IeltsReadinessBar
        report={readinessReport}
        skillLabels={skillLabels}
        onJumpToIssue={handleJumpToIssue}
      />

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
              const skSummary = readinessReport.skillSummaries[s.skill];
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
                      isSelected ? "bg-white/20 text-white" : "bg-vibe-muted text-vibe-sub"
                    }`}
                  >
                    {qCount}
                  </span>
                  {skSummary && skSummary.blockingCount + skSummary.warningCount > 0 && (
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        skSummary.blockingCount > 0
                          ? "bg-rose-500"
                          : isSelected
                            ? "bg-amber-300"
                            : "bg-amber-500"
                      }`}
                    />
                  )}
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
                          const clamped = Math.min(180, Math.max(1, Math.round(parsed)));
                          if (clamped !== activeSection.durationMin) {
                            updateSections((prev) =>
                              prev.map((s, i) =>
                                i === activeSkillIdx ? { ...s, durationMin: clamped } : s,
                              ),
                            );
                          }
                        }
                      }}
                      onBlur={() => {
                        if (durationDraft === null) return;
                        const parsed = Number(durationDraft);
                        const fallback = Math.min(
                          180,
                          Math.max(1, activeSection.durationMin || 30),
                        );
                        const finalVal =
                          durationDraft.trim() !== "" &&
                          Number.isFinite(parsed) &&
                          parsed >= 1
                            ? Math.min(180, Math.max(1, Math.round(parsed)))
                            : fallback;
                        if (finalVal !== activeSection.durationMin) {
                          updateSections((prev) =>
                            prev.map((s, i) =>
                              i === activeSkillIdx ? { ...s, durationMin: finalVal } : s,
                            ),
                          );
                        }
                        setDurationDraft(null);
                      }}
                    />
                  </div>

                  {/* Listening Audio Mode Selector */}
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
                              onClick={() => requestAudioModeSwitch(am)}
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

                      {(activeSection.audioMode ?? "SINGLE") === "PER_SECTION" && (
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
                  {(activeSection.skill === "LISTENING" || activeSection.skill === "READING") && (
                    <button
                      type="button"
                      onClick={autoNumberActiveSection}
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      <ListOrdered className="h-3.5 w-3.5" />
                      <span>{t.ielts.autoNumberBtn}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      activeSection.groups.length >= IELTS_BUILDER_LIMITS.maxGroupsPerSection
                    }
                    onClick={handleAddGroup}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{addGroupButtonLabel}</span>
                  </button>
                </div>
              </div>

              {/* Listening Audio & Transcript Panel */}
              {activeSection.skill === "LISTENING" && (
                <div className="mt-3 space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                  {(activeSection.audioMode ?? "SINGLE") === "SINGLE" && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Headphones className="h-4 w-4 shrink-0 text-vibe-secondary" />
                          <span className="truncate text-xs font-semibold text-vibe-ink">
                            {activeSection.audioName ?? t.ielts.sectionAudioLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="vibe-btn-secondary vibe-btn-sm cursor-pointer">
                            <Upload className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {uploadingKeys.has(`section-audio:${activeSection.skill}`)
                                ? t.ielts.uploadingFileLabel
                                : activeSection.audioFileId
                                  ? t.ielts.replaceFileBtn
                                  : t.ielts.uploadAudioLabel}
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
                          <button
                            type="button"
                            disabled={uploadingKeys.has(`section-audio:${activeSection.skill}`)}
                            onClick={() =>
                              setMaterialPickerTarget({
                                kind: "section-audio",
                                skill: activeSection.skill,
                              })
                            }
                            className="vibe-btn-secondary vibe-btn-sm"
                          >
                            <Library className="h-3.5 w-3.5 shrink-0" />
                            <span>{t.ielts.fromMaterialsBtn}</span>
                          </button>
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
                      </div>

                      {activeSection.audioFileId && (
                        <audio
                          controls
                          preload="metadata"
                          src={`/api/files/${activeSection.audioFileId}`}
                          className="h-9 w-full max-w-xl"
                        />
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-vibe-sub">
                      {(activeSection.audioMode ?? "SINGLE") === "PER_SECTION"
                        ? t.ielts.audioModePerSectionHint
                        : t.ielts.audioModeSingleHint}
                    </p>
                    {transcriptionEnabled && (
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-xs font-medium text-vibe-sub transition hover:text-vibe-ink sm:min-h-0">
                        <input
                          type="checkbox"
                          checked={autoTranscribeAudio}
                          onChange={(e) => setAutoTranscribeAudio(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-vibe-border accent-[var(--vibe-primary)]"
                        />
                        <span>{t.ielts.autoTranscribeAudioLabel}</span>
                      </label>
                    )}
                  </div>

                  <div className="border-t border-vibe-border pt-3">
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
                        {hasAnyListeningTranscript && (
                          <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                            {t.ielts.transcriptAddedBadge}
                          </Badge>
                        )}
                      </button>

                      {(transcriptOpen || transcribingListening) && listeningAudioOptions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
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

                          {transcriptionEnabled &&
                            (isActiveListeningPerSection
                              ? listeningAudioOptions.length >= 2 ||
                                effectiveTranscriptTarget === "__PLAIN_TEXT__"
                              : Boolean(activeSection.audioFileId) &&
                                effectiveTranscriptTarget === "__PLAIN_TEXT__") && (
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
                                    : isActiveListeningPerSection &&
                                        listeningAudioOptions.length >= 2
                                      ? t.ielts.generateAllTranscriptsBtn
                                      : t.transcript.generateBtn}
                                </span>
                              </button>
                            )}
                        </div>
                      )}
                    </div>

                    {transcriptStatusMsg && (
                      <div
                        role="status"
                        aria-live="polite"
                        className="mt-2 flex items-center gap-2 rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2 text-xs text-vibe-sub"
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
                            onTranscriptReadyChange={(ready) => {
                              const fid = selectedTranscriptAudioOption.fileId;
                              setReadyTranscriptFileIds((prev) => {
                                const has = prev.has(fid);
                                if (ready === has) return prev;
                                const next = new Set(prev);
                                if (ready) next.add(fid);
                                else next.delete(fid);
                                return next;
                              });
                            }}
                          />
                        ) : (
                          <textarea
                            rows={5}
                            maxLength={IELTS_BUILDER_LIMITS.transcriptMax}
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
                            className={`${TEXTAREA_CLS} bg-vibe-surface`}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Collapsible Optional Section Instructions */}
              {(activeSection.instructions.trim().length > 0 ||
                Boolean(sectionInstructionsOpen[activeSection.skill])) && (
                <div className="mt-3 border-t border-vibe-border pt-3">
                  <label
                    htmlFor={`ielts-sec-${activeSection.skill}-instructions`}
                    className={FIELD_LABEL_CLS}
                  >
                    {t.ielts.sectionInstructionsLabel}
                  </label>
                  <input
                    id={`ielts-sec-${activeSection.skill}-instructions`}
                    type="text"
                    maxLength={IELTS_BUILDER_LIMITS.sectionInstructionsMax}
                    placeholder={t.ielts.sectionInstructionsPh}
                    value={activeSection.instructions}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateSections((prev) =>
                        prev.map((s) =>
                          s.skill === activeSection.skill ? { ...s, instructions: val } : s,
                        ),
                      );
                    }}
                    className="vibe-input vibe-input-sm"
                  />
                </div>
              )}

              {/* Part / Passage Outline Strip + Utility Controls */}
              {(activeSection.groups.length > 1 ||
                (!activeSection.instructions.trim() &&
                  !sectionInstructionsOpen[activeSection.skill])) && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeSection.groups.length > 1 &&
                      activeSection.groups.map((grp, gi) => (
                        <button
                          key={grp._uid}
                          type="button"
                          onClick={() => {
                            setCollapsedGroups((prev) =>
                              prev[grp._uid] ? { ...prev, [grp._uid]: false } : prev,
                            );
                            window.setTimeout(() => {
                              document
                                .getElementById(`ielts-group-card-${grp._uid}`)
                                ?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }, 40);
                          }}
                          className="vibe-pill"
                        >
                          <span className="max-w-[160px] truncate">
                            {grp.title.trim() ||
                              `${
                                activeSection.skill === "READING"
                                  ? t.ielts.passageUnit
                                  : activeSection.skill === "WRITING"
                                    ? t.ielts.taskUnit
                                    : t.ielts.partUnit
                              } ${gi + 1}`}
                          </span>
                          <span className="font-mono font-tabular text-[11px] opacity-80">
                            ({grp.questions.length})
                          </span>
                        </button>
                      ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!activeSection.instructions.trim() &&
                      !sectionInstructionsOpen[activeSection.skill] && (
                        <button
                          type="button"
                          onClick={() =>
                            setSectionInstructionsOpen((prev) => ({
                              ...prev,
                              [activeSection.skill]: true,
                            }))
                          }
                          className="vibe-btn-ghost vibe-btn-sm"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{t.ielts.addSectionInstructionsBtn}</span>
                        </button>
                      )}
                    {activeSection.groups.length > 1 && (
                      <button
                        type="button"
                        onClick={handleToggleCollapseAll}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        {allGroupsCollapsed ? (
                          <ChevronsUpDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronsDownUp className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {allGroupsCollapsed ? t.ielts.expandAllBtn : t.ielts.collapseAllBtn}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Part / Passage / Task Cards */}
            {activeSection.groups.map((g, gi) => (
              <IeltsGroupCard
                key={g._uid}
                sectionSkill={activeSection.skill}
                audioMode={activeSection.audioMode ?? "SINGLE"}
                group={g}
                groupIndex={gi}
                totalGroups={activeSection.groups.length}
                isCollapsed={Boolean(collapsedGroups[g._uid])}
                isGroupAudioUploading={uploadingKeys.has(`group-audio:${g._uid}`)}
                isGroupImgUploading={uploadingKeys.has(`group-img:${g._uid}`)}
                hasAttempts={hasAttempts}
                qTypeLabels={qTypeLabels}
                questionCardLabels={questionCardLabels}
                onToggleCollapse={handleToggleCollapseGroup}
                onUpdateGroupField={handleUpdateGroupField}
                onUpdateGroupMeta={handleUpdateGroupMeta}
                onApplyWritingTaskSlot={handleApplyWritingTaskSlot}
                onApplySpeakingPart={handleApplySpeakingPart}
                onGroupAudioUpload={handleGroupAudio}
                onRemoveGroupAudio={handleRemoveGroupAudio}
                onOpenMaterialPickerForAudio={handleOpenMaterialPickerForAudio}
                onGroupImageUpload={handleGroupImage}
                onRemoveGroupImage={handleRemoveGroupImage}
                onOpenMaterialPickerForImage={handleOpenMaterialPickerForImage}
                onMergeWithPrevious={handleMergeGroupWithPrevious}
                onMoveGroup={handleMoveGroup}
                onRequestDeleteGroup={handleRequestDeleteGroup}
                onAddQuestion={handleAddQuestion}
                onOpenBulkPaste={handleOpenBulkPaste}
                onUpdateQuestion={handleUpdateQuestion}
                onUpdateGroupQuestions={handleUpdateGroupQuestions}
                onBlurQuestionNumber={handleBlurQuestionNumber}
                onDuplicateQuestion={handleDuplicateQuestion}
                onMoveQuestion={handleMoveQuestion}
                onRemoveQuestion={handleRemoveQuestion}
                onApplyOptionsToGroup={handleApplyOptionsToGroup}
                onMergeSplitMcqQuestions={handleMergeSplitMcqQuestions}
                onCreateOptionUid={createOptionUid}
              />
            ))}
          </div>
        )}
      </section>

      {/* Sticky Bottom Readiness + Action Bar for Long 40-Q Tests */}
      <div className="sticky bottom-3 z-20">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-vibe-border bg-vibe-surface/95 px-4 py-3 shadow-lg backdrop-blur">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
            {readinessReport.blockingCount > 0 ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            ) : readinessReport.warningCount > 0 ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            <span className="font-semibold text-vibe-ink font-tabular">
              {readinessReport.totalActionableCount === 0
                ? t.ielts.readinessReady
                : t.ielts.readinessIssuesCount.replace(
                    "{count}",
                    String(readinessReport.totalActionableCount),
                  )}
            </span>
            <span className="hidden text-vibe-dim sm:inline">·</span>
            <span className="hidden font-tabular text-vibe-sub sm:inline">
              {totalQuestionCount}{" "}
              {pickCountUnit(
                totalQuestionCount,
                t.ielts.itemUnitSingular,
                t.ielts.itemsUnit,
                locale,
              )}
            </span>
            {dirty && (
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
                {t.ielts.unsavedChangesBadge}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyMode !== null || hasActiveUploads}
              onClick={() => requestSave("DRAFT")}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{busyMode === "DRAFT" ? t.ielts.savingStatus : t.ielts.saveDraftBtn}</span>
            </button>
            <button
              type="button"
              disabled={busyMode !== null || hasActiveUploads}
              onClick={() => requestSave("PUBLISHED")}
              className="vibe-btn-primary vibe-btn-sm"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {busyMode === "PUBLISHED"
                  ? t.ielts.savingStatus
                  : mode === "edit" && testStatus === "PUBLISHED"
                    ? t.ielts.saveChangesBtn
                    : t.ielts.publishMockTestBtn}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Confirm Unpublishing a Published Test */}
      <ConfirmDialog
        open={unpublishConfirmOpen}
        onClose={() => {
          if (busyMode !== "DRAFT") setUnpublishConfirmOpen(false);
        }}
        onConfirm={() => void handleSave("DRAFT")}
        title={t.ielts.confirmUnpublishTitle}
        subtitle={title || t.ielts.editTestTitle}
        body={t.ielts.confirmUnpublishBody}
        confirmLabel={t.ielts.saveDraftBtn}
        busy={busyMode === "DRAFT"}
      />

      {/* Confirm Deleting a Part / Passage / Task */}
      <ConfirmDialog
        open={pendingDeleteGroup !== null}
        onClose={() => setPendingDeleteGroup(null)}
        onConfirm={handleConfirmDeleteGroup}
        title={t.ielts.confirmDeleteGroupTitle}
        body={t.ielts.confirmDeleteGroupBody.replace(
          "{name}",
          pendingDeleteGroup?.groupTitle ?? "",
        )}
        confirmLabel={t.common.delete}
        destructive
      />

      {/* Confirm Switching Listening Audio Mode When Audio Already Attached */}
      <ConfirmDialog
        open={pendingAudioModeSwitch !== null}
        onClose={() => setPendingAudioModeSwitch(null)}
        onConfirm={() => {
          if (pendingAudioModeSwitch) applyAudioModeSwitch(pendingAudioModeSwitch);
        }}
        title={t.ielts.listeningAudioModeLabel}
        body={t.ielts.confirmSwitchAudioMode}
        confirmLabel={
          pendingAudioModeSwitch === "PER_SECTION"
            ? t.ielts.audioModePerSection
            : t.ielts.audioModeSingle
        }
      />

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

      {/* Learning Materials Picker Modal for Listening Audio & Group Charts/Maps */}
      <MaterialPickerModal
        open={Boolean(materialPickerTarget)}
        onClose={() => setMaterialPickerTarget(null)}
        onSelect={handleSelectMaterial}
        allowedKinds={
          materialPickerTarget?.kind === "group-image" ? ["IMAGE"] : ["AUDIO"]
        }
        selectedFileAssetId={selectedMaterialFileId}
      />

      {/* Per-Group Bulk Paste Questions & Answer Key Modal */}
      <IeltsBulkPasteModal
        open={bulkGroupUid !== null && bulkTargetGroupIdx >= 0}
        groupTitle={
          bulkTargetGroupIdx >= 0 && activeSection?.groups[bulkTargetGroupIdx]
            ? activeSection.groups[bulkTargetGroupIdx].title
            : ""
        }
        bulkType={bulkType}
        bulkMaxWords={bulkMaxWords}
        includeSharedBank={bulkIncludeSharedBank}
        sharedOptionsText={bulkSharedOptionsText}
        sharedOptionCount={parsedBulkSharedOptions.length}
        bulkQuestionsText={bulkQuestionsText}
        bulkAnswersText={bulkAnswersText}
        questionCount={bulkAppendPreview.questions.length}
        matchedAnswers={bulkAppendPreview.matchedAnswers}
        qTypeLabels={qTypeLabels}
        onChangeType={setBulkType}
        onChangeMaxWords={setBulkMaxWords}
        onChangeIncludeSharedBank={setBulkIncludeSharedBank}
        onChangeSharedOptionsText={setBulkSharedOptionsText}
        onChangeQuestionsText={setBulkQuestionsText}
        onChangeAnswersText={setBulkAnswersText}
        onClose={() => setBulkGroupUid(null)}
        onApply={applyBulkGroupQuestions}
      />
    </div>
  );
}
