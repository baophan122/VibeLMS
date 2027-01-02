"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { ConfirmDialog, ModalDialog, PageHeader } from "@/components/ui";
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
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { compressImageFile } from "@/lib/media/compress";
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

export type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
  IeltsSkillKey,
  ListeningAudioMode,
};

function parseCanonicalAcceptedAnswers(
  type: string,
  rawText: string,
  options: Array<{ key: string; label: string }>,
): string[] {
  const splitPattern = type === "MULTIPLE_CHOICE" ? /[|,;]/ : /\|/;
  const tokens = rawText
    .split(splitPattern)
    .map((s) => s.trim())
    .filter(Boolean);
  if (type === "TRUE_FALSE_NOT_GIVEN") {
    return tokens.map((tok) => {
      const upper = tok.toUpperCase().replace(/\s+/g, " ");
      if (upper === "T" || upper === "TRUE") return "TRUE";
      if (upper === "F" || upper === "FALSE") return "FALSE";
      if (upper === "NG" || upper === "NOT GIVEN" || upper === "NOTGIVEN") return "NOT GIVEN";
      return upper;
    });
  }
  if (type === "YES_NO_NOT_GIVEN") {
    return tokens.map((tok) => {
      const upper = tok.toUpperCase().replace(/\s+/g, " ");
      if (upper === "Y" || upper === "YES") return "YES";
      if (upper === "N" || upper === "NO") return "NO";
      if (upper === "NG" || upper === "NOT GIVEN" || upper === "NOTGIVEN") return "NOT GIVEN";
      return upper;
    });
  }
  if (type === "MULTIPLE_CHOICE") {
    const keyMap = new Map(options.map((o) => [o.key.trim().toUpperCase(), o.key.trim()]));
    return Array.from(
      new Set(
        tokens.map((tok) => {
          const upper = tok.toUpperCase();
          return keyMap.get(upper) ?? upper;
        }),
      ),
    );
  }
  return tokens;
}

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
  itemsUnit: string,
): string {
  if (questions.length === 0) return `0 ${itemsUnit}`;
  const nums = questions
    .map((q) => q.questionNumber)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return `${questions.length} ${itemsUnit}`;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return min === max ? `Q${min}` : `Q${min}–${max}`;
}

export function IeltsTestBuilder({
  mode = "create",
  testId,
  classrooms = [],
  students = [],
  transcriptionEnabled = true,
  initialData,
}: {
  mode?: "create" | "edit";
  testId?: string;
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
  const { t } = useLocale();
  const skillLabels: Record<IeltsBuilderSection["skill"], string> = {
    LISTENING: t.ielts.skillListening,
    READING: t.ielts.skillReading,
    WRITING: t.ielts.skillWriting,
    SPEAKING: t.ielts.skillSpeaking,
  };
  const qTypeLabels: Record<string, string> = {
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
  };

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
  const [sections, setSections] = useState<IeltsBuilderSection[]>(
    initialData?.sections ?? defaultSections(),
  );
  const sectionCacheRef = useRef<Partial<Record<IeltsSkillKey, IeltsBuilderSection>>>({});
  const [activeSkillIdx, setActiveSkillIdx] = useState(0);
  const [durationDraft, setDurationDraft] = useState<string | null>(null);
  const [busyMode, setBusyMode] = useState<"DRAFT" | "PUBLISHED" | "DUPLICATE" | "DELETE" | null>(
    null,
  );
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  // Progressive disclosure UI state
  const [detailsOpen, setDetailsOpen] = useState(mode === "create");
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [selectedTranscriptTarget, setSelectedTranscriptTarget] = useState<string>("");
  const [transcriptRefreshKey, setTranscriptRefreshKey] = useState(0);
  const [transcribingListening, setTranscribingListening] = useState(false);
  const [transcriptStatusMsg, setTranscriptStatusMsg] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuPanelRef = useRef<HTMLDivElement>(null);
  const transcriptAbortRef = useRef(false);

  useEffect(() => {
    transcriptAbortRef.current = false;
    return () => {
      transcriptAbortRef.current = true;
    };
  }, []);

  async function transcribeFileUntilReady(fileAssetId: string): Promise<string> {
    const startRes = await fetch(`/api/files/${fileAssetId}/transcript`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: false }),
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
      !transcriptAbortRef.current &&
      current &&
      (current.status === "QUEUED" || current.status === "PROCESSING")
    ) {
      if (Date.now() > deadline) {
        throw new Error(t.transcript.generateError);
      }
      await new Promise((r) => setTimeout(r, 2500));
      if (transcriptAbortRef.current) {
        throw new Error("Cancelled");
      }
      const pollRes = await fetch(`/api/files/${fileAssetId}/transcript`, { cache: "no-store" });
      const pollData = await pollRes.json().catch(() => ({}));
      if (!pollRes.ok) {
        throw new Error(pollData.error ?? t.transcript.generateError);
      }
      current = pollData.transcript ?? null;
    }

    if (transcriptAbortRef.current) {
      throw new Error("Cancelled");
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
        const text = await transcribeFileUntilReady(target.fileId);
        if (text) {
          parts.push(target.label ? `${target.label}\n${text}` : text);
        }
      }
      const combined = parts.join("\n\n").trim();
      setTranscriptRefreshKey((k) => k + 1);
      if (combined) {
        updateSections((prev) =>
          prev.map((s) =>
            s.skill === "LISTENING" ? { ...s, transcript: combined } : s,
          ),
        );
        setTranscriptStatusMsg(t.transcript.ieltsGeneratedSuccess);
        setTimeout(() => setTranscriptStatusMsg(null), 5000);
      } else {
        setTranscriptStatusMsg(null);
      }
    } catch (err) {
      setTranscriptStatusMsg(null);
      if (!(err instanceof Error && err.message === "Cancelled")) {
        setError(err instanceof Error ? err.message : t.transcript.generateError);
      }
    } finally {
      setTranscribingListening(false);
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

  // Close More menu on outside click or Escape, and focus first menuitem on open
  useEffect(() => {
    if (!moreMenuOpen) return;
    const firstItem = moreMenuPanelRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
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
    };
  }, [moreMenuOpen]);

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
    } else if (e.key === "Escape") {
      e.preventDefault();
      setMoreMenuOpen(false);
      moreTriggerRef.current?.focus();
    }
  }

  function markDirty() {
    setDirty(true);
  }

  function updateSections(updater: (prev: IeltsBuilderSection[]) => IeltsBuilderSection[]) {
    setSections(updater);
    setDirty(true);
  }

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

  function moveQuestion(gi: number, qi: number, dir: -1 | 1) {
    updateSections((prev) =>
      prev.map((s, si) => {
        if (si !== activeSkillIdx) return s;
        return {
          ...s,
          groups: s.groups.map((g, idx) => {
            if (idx !== gi) return g;
            const target = qi + dir;
            if (target < 0 || target >= g.questions.length) return g;
            const nextQs = [...g.questions];
            const [moved] = nextQs.splice(qi, 1);
            nextQs.splice(target, 0, moved);
            return { ...g, questions: nextQs };
          }),
        };
      }),
    );
  }

  function duplicateQuestion(gi: number, qi: number) {
    updateSections((prev) =>
      prev.map((s, si) => {
        if (si !== activeSkillIdx) return s;
        const totalQs = s.groups.reduce((sum, g) => sum + g.questions.length, 0);
        return {
          ...s,
          groups: s.groups.map((g, idx) => {
            if (idx !== gi) return g;
            const source = g.questions[qi];
            if (!source) return g;
            const clone: IeltsBuilderQuestion = {
              ...source,
              id: undefined,
              questionNumber: totalQs + 1,
              options: source.options.map((o) => ({ ...o })),
            };
            const nextQs = [...g.questions];
            nextQs.splice(qi + 1, 0, clone);
            return { ...g, questions: nextQs };
          }),
        };
      }),
    );
  }

  function autoNumberActiveSection() {
    updateSections((prev) =>
      prev.map((s, si) => {
        if (si !== activeSkillIdx) return s;
        let num = 1;
        return {
          ...s,
          groups: s.groups.map((g) => ({
            ...g,
            questions: g.questions.map((q) => ({ ...q, questionNumber: num++ })),
          })),
        };
      }),
    );
  }

  function consolidateActiveSection() {
    updateSections((prev) =>
      prev.map((s, si) =>
        si === activeSkillIdx
          ? { ...s, groups: consolidateSectionGroups(s.skill, s.groups) }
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
        const merged = mergeIeltsGroups(target, incoming, s.skill);
        return {
          ...s,
          groups: [...s.groups.slice(0, gi - 1), merged, ...s.groups.slice(gi + 1)],
        };
      }),
    );
  }

  function updateGroupMeta(gi: number, key: string, value: number | undefined) {
    updateSections((prev) =>
      prev.map((s, si) =>
        si === activeSkillIdx
          ? {
              ...s,
              groups: s.groups.map((gr, i) => {
                if (i !== gi) return gr;
                const nextMeta: Record<string, unknown> = { ...(gr.promptMeta ?? {}) };
                if (value === undefined || Number.isNaN(value)) {
                  delete nextMeta[key];
                } else {
                  nextMeta[key] = value;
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
        createDefaultSection(sk),
    );
    const prevActiveSkill = sections[activeSkillIdx]?.skill;
    const desiredSkill = focusSkill ?? prevActiveSkill;
    const nextIdx = desiredSkill ? nextSections.findIndex((s) => s.skill === desiredSkill) : 0;
    setSections(nextSections);
    setActiveSkillIdx(nextIdx >= 0 ? nextIdx : 0);
    setDurationDraft(null);
    setDirty(true);
  }

  function toggleSkill(skill: IeltsSkillKey) {
    if (selectedSkills.has(skill)) {
      if (sections.length <= 1) return;
      applySkillSelection(sections.filter((s) => s.skill !== skill).map((s) => s.skill));
    } else {
      applySkillSelection([...sections.map((s) => s.skill), skill], skill);
    }
  }

  // Per-group bulk paste state
  const [bulkGroupIdx, setBulkGroupIdx] = useState<number | null>(null);
  const [bulkType, setBulkType] = useState<string>("TRUE_FALSE_NOT_GIVEN");
  const [bulkMaxWords, setBulkMaxWords] = useState<string>("");
  const [bulkQuestionsText, setBulkQuestionsText] = useState<string>("");
  const [bulkAnswersText, setBulkAnswersText] = useState<string>("");

  const activeSection = sections[activeSkillIdx] ?? sections[0];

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

  const consolidatedGroupCount = useMemo(() => {
    if (!activeSection || activeSection.groups.length <= 1) return activeSection?.groups.length ?? 0;
    return consolidateSectionGroups(activeSection.skill, activeSection.groups).length;
  }, [activeSection]);

  const bulkStartNumber = useMemo(() => {
    if (bulkGroupIdx === null || !activeSection) return 1;
    let total = 0;
    for (let i = 0; i <= bulkGroupIdx; i++) {
      total += activeSection.groups[i]?.questions.length ?? 0;
    }
    return total + 1;
  }, [bulkGroupIdx, activeSection]);

  const bulkPreview = useMemo(() => {
    if (bulkGroupIdx === null || !bulkQuestionsText.trim()) {
      return { questions: [], matchedAnswers: 0 };
    }
    return parseBulkGroupQuestions(bulkQuestionsText, bulkAnswersText, {
      defaultType: bulkType,
      startNumber: bulkStartNumber,
      maxWords: bulkMaxWords.trim(),
      points: activeSection?.skill === "WRITING" || activeSection?.skill === "SPEAKING" ? "9" : "1",
    });
  }, [
    bulkGroupIdx,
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
      setModuleType(imported.module);
      setSections(
        [...imported.sections].sort(
          (a, b) => SKILL_ORDER.indexOf(a.skill) - SKILL_ORDER.indexOf(b.skill),
        ),
      );
      setActiveSkillIdx(0);
      setDurationDraft(null);
    } else {
      setSections((prev) => {
        const next = [...prev];
        for (const incoming of imported.sections) {
          const existingIdx = next.findIndex((s) => s.skill === incoming.skill);
          if (existingIdx >= 0) {
            const existing = next[existingIdx];
            next[existingIdx] = {
              ...incoming,
              id: existing.id,
              audioMode:
                incoming.audioMode === "PER_SECTION"
                  ? "PER_SECTION"
                  : (existing.audioMode ?? incoming.audioMode ?? "SINGLE"),
              audioFileId: existing.audioFileId,
              audioName: existing.audioName,
              groups: incoming.groups.map((grp, gi) => {
                const prevGrp = existing.groups[gi];
                return {
                  ...grp,
                  id: grp.id ?? prevGrp?.id,
                  mediaFileId: grp.mediaFileId ?? prevGrp?.mediaFileId ?? null,
                  mediaFileName: grp.mediaFileName ?? prevGrp?.mediaFileName ?? null,
                  audioFileId: grp.audioFileId ?? prevGrp?.audioFileId ?? null,
                  audioFileName: grp.audioFileName ?? prevGrp?.audioFileName ?? null,
                  questions: grp.questions.map((q, qi) => {
                    const prevQ =
                      prevGrp?.questions.find(
                        (pq) => pq.questionNumber === q.questionNumber && pq.type === q.type,
                      ) ??
                      (prevGrp?.questions[qi]?.type === q.type ? prevGrp.questions[qi] : undefined);
                    return {
                      ...q,
                      id: q.id ?? prevQ?.id,
                    };
                  }),
                };
              }),
            };
          } else {
            next.push(incoming);
          }
        }
        next.sort((a, b) => SKILL_ORDER.indexOf(a.skill) - SKILL_ORDER.indexOf(b.skill));
        return next;
      });
    }
    const qTotal = imported.sections.reduce(
      (sum, s) => sum + s.groups.reduce((gs, g) => gs + g.questions.length, 0),
      0,
    );
    setImportSuccess(
      `${imported.sections.length} ${t.ielts.skillsUnit} · ${qTotal} ${t.ielts.itemsUnit}`,
    );
    setDirty(true);
    setError(null);
  }

  function applyBulkGroupQuestions(modeType: "append" | "replace") {
    if (bulkGroupIdx === null || bulkPreview.questions.length === 0) return;
    updateSections((prev) =>
      prev.map((s, si) =>
        si === activeSkillIdx
          ? {
              ...s,
              groups: s.groups.map((gr, gi) => {
                if (gi !== bulkGroupIdx) return gr;
                const nextQs =
                  modeType === "replace"
                    ? bulkPreview.questions.map((q, idx) => ({
                        ...q,
                        questionNumber: q.questionNumber || idx + 1,
                      }))
                    : [...gr.questions, ...bulkPreview.questions];
                return { ...gr, questions: nextQs };
              }),
            }
          : s,
      ),
    );
    setBulkGroupIdx(null);
    setBulkQuestionsText("");
    setBulkAnswersText("");
  }

  async function uploadFile(file: File, category: "AUDIO" | "IMAGE") {
    const targetFile = category === "IMAGE" ? (await compressImageFile(file)).file : file;
    const fd = new FormData();
    fd.append("file", targetFile);
    fd.append("category", category);
    const res = await fetch("/api/files/upload", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? t.ielts.uploadFailed);
    return data.file as { id: string; originalName: string };
  }

  async function handleSectionAudio(file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploadingKey("section-audio");
    try {
      const up = await uploadFile(file, "AUDIO");
      updateSections((prev) =>
        prev.map((s, i) =>
          i === activeSkillIdx ? { ...s, audioFileId: up.id, audioName: up.originalName } : s,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleGroupImage(gi: number, file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploadingKey(`group-img-${gi}`);
    try {
      const up = await uploadFile(file, "IMAGE");
      updateSections((prev) =>
        prev.map((s, si) =>
          si === activeSkillIdx
            ? {
                ...s,
                groups: s.groups.map((g, i) =>
                  i === gi ? { ...g, mediaFileId: up.id, mediaFileName: up.originalName } : g,
                ),
              }
            : s,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleGroupAudio(gi: number, file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploadingKey(`group-audio-${gi}`);
    try {
      const up = await uploadFile(file, "AUDIO");
      updateSections((prev) =>
        prev.map((s, si) =>
          si === activeSkillIdx
            ? {
                ...s,
                groups: s.groups.map((g, i) =>
                  i === gi ? { ...g, audioFileId: up.id, audioFileName: up.originalName } : g,
                ),
              }
            : s,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleSave(targetStatus: "DRAFT" | "PUBLISHED") {
    if (busyMode !== null) return;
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
    for (const s of sections) {
      for (const g of s.groups) {
        for (const q of g.questions) {
          if (!EDITABLE_OPTION_TYPES.has(q.type)) continue;
          const validOpts = q.options
            .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
            .filter((o) => o.key && o.label);
          const uniqueKeys = new Set(validOpts.map((o) => o.key.toLowerCase()));
          if (validOpts.length < 2 || uniqueKeys.size !== validOpts.length) {
            setError(t.ielts.optionsValidationError);
            return;
          }
        }
      }
    }
    setBusyMode(targetStatus);
    setError(null);
    try {
      const payload = {
        title,
        description,
        module: moduleType,
        status: targetStatus,
        audienceScope,
        audienceClassroomId: audienceScope === "CLASSROOM" ? audienceClassroomId || null : null,
        audienceStudentId: audienceScope === "DIRECT_STUDENT" ? audienceStudentId || null : null,
        sections: sections.map((s) => {
          const effectiveAudioMode: ListeningAudioMode =
            s.skill === "LISTENING" && s.audioMode === "PER_SECTION" ? "PER_SECTION" : "SINGLE";
          return {
            ...(s.id ? { id: s.id } : {}),
            skill: s.skill,
            durationSec: Math.max(60, s.durationMin * 60),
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
              promptMeta: g.promptMeta,
              questions: g.questions.map((q, qi) => ({
                ...(q.id ? { id: q.id } : {}),
                questionNumber: q.questionNumber || qi + 1,
                type: q.type,
                prompt: q.prompt || "Question",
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
                        : [],
                acceptedAnswers: parseCanonicalAcceptedAnswers(
                  q.type,
                  q.acceptedAnswersText,
                  q.options,
                ),
                maxWords: q.maxWords ? Number(q.maxWords) : null,
                points:
                  Number(q.points) || (s.skill === "WRITING" || s.skill === "SPEAKING" ? 9 : 1),
                explanation: q.explanation.trim() || null,
              })),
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
      setDirty(false);
      if (targetStatus === "DRAFT") {
        router.push(`/ielts/${data.test.id}/edit`);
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
              disabled={busyMode !== null}
              onClick={() => void handleSave("DRAFT")}
              className="vibe-btn-secondary"
            >
              <FileText className="h-4 w-4" />
              <span>{busyMode === "DRAFT" ? t.ielts.savingStatus : t.ielts.saveDraftBtn}</span>
            </button>

            <button
              type="button"
              disabled={busyMode !== null}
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
                  {totalQuestionCount} {t.ielts.itemsUnit}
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
                    className="vibe-link text-xs"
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
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                        active
                          ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))]"
                          : "border-vibe-border bg-vibe-canvas opacity-75 hover:opacity-100"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={onlyOneLeft}
                        onClick={() => toggleSkill(sk)}
                        className={`flex min-w-0 flex-1 items-center gap-2.5 text-left ${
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
                              {count} {t.ielts.itemsUnit}
                            </div>
                          )}
                        </div>
                      </button>

                      {!(sections.length === 1 && sections[0]?.skill === sk) && (
                        <button
                          type="button"
                          onClick={() => applySkillSelection([sk], sk)}
                          className="shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink"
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
                      max={240}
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
                                ? { ...s, durationMin: Math.min(240, Math.round(parsed)) }
                                : s,
                            ),
                          );
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number(durationDraft);
                        const fallback = activeSection.durationMin || 30;
                        const finalVal =
                          durationDraft !== null &&
                          durationDraft.trim() !== "" &&
                          Number.isFinite(parsed) &&
                          parsed >= 1
                            ? Math.min(240, Math.round(parsed))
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
                              {uploadingKey === "section-audio"
                                ? t.ielts.uploadingFileLabel
                                : activeSection.audioName ?? t.ielts.uploadAudioLabel}
                            </span>
                            <input
                              type="file"
                              accept="audio/*"
                              disabled={uploadingKey !== null}
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                void handleSectionAudio(file);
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
                                          ? { part: s.groups.length + 1, prepSec: 0, talkSec: 60 }
                                          : null,
                                    questions: [
                                      {
                                        questionNumber:
                                          s.groups.reduce(
                                            (sum, g) => sum + g.questions.length,
                                            0,
                                          ) + 1,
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
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub transition hover:text-vibe-ink"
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
              const collapseKey = `${activeSection.skill}-${gi}`;
              const isCollapsed = Boolean(collapsedGroups[collapseKey]);
              const isObjectiveSkill =
                activeSection.skill === "LISTENING" || activeSection.skill === "READING";
              const allowedTypes =
                activeSection.skill === "WRITING"
                  ? ["FREE_WRITING"]
                  : activeSection.skill === "SPEAKING"
                    ? ["SPEAKING_AUDIO"]
                    : OBJECTIVE_Q_TYPES;

              return (
                <div
                  key={gi}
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
                        {formatQuestionRangeBadge(g.questions, t.ielts.itemsUnit)}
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
                                {uploadingKey === `group-audio-${gi}`
                                  ? t.ielts.uploadingFileLabel
                                  : g.audioFileName ?? t.ielts.uploadSectionAudioLabel}
                              </span>
                              <input
                                type="file"
                                accept="audio/*"
                                disabled={uploadingKey !== null}
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  void handleGroupAudio(gi, file);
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
                          {uploadingKey === `group-img-${gi}`
                            ? t.ielts.uploadingFileLabel
                            : g.mediaFileName ?? t.ielts.attachChartMap}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingKey !== null}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            void handleGroupImage(gi, file);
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
                                  className="mt-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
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
                              htmlFor={`ielts-g-${g.id ?? gi}-min-words`}
                              className={FIELD_LABEL_CLS}
                            >
                              {t.ielts.minWordsLabel}
                            </label>
                            <input
                              id={`ielts-g-${g.id ?? gi}-min-words`}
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
                                  e.target.value ? Number(e.target.value) : undefined,
                                )
                              }
                              className={`${INPUT_CLS} tabular-nums`}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`ielts-g-${g.id ?? gi}-rec-mins`}
                              className={FIELD_LABEL_CLS}
                            >
                              {t.ielts.recommendedMinsLabel}
                            </label>
                            <input
                              id={`ielts-g-${g.id ?? gi}-rec-mins`}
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
                                  e.target.value ? Number(e.target.value) : undefined,
                                )
                              }
                              className={`${INPUT_CLS} tabular-nums`}
                            />
                          </div>
                        </div>
                      )}

                      {activeSection.skill === "SPEAKING" && (
                        <div className="grid max-w-md gap-4 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`ielts-g-${g.id ?? gi}-prep-sec`}
                              className={FIELD_LABEL_CLS}
                            >
                              {t.ielts.prepSecLabel}
                            </label>
                            <input
                              id={`ielts-g-${g.id ?? gi}-prep-sec`}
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
                                )
                              }
                              className={`${INPUT_CLS} tabular-nums`}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`ielts-g-${g.id ?? gi}-talk-sec`}
                              className={FIELD_LABEL_CLS}
                            >
                              {t.ielts.talkSecLabel}
                            </label>
                            <input
                              id={`ielts-g-${g.id ?? gi}-talk-sec`}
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
                                )
                              }
                              className={`${INPUT_CLS} tabular-nums`}
                            />
                          </div>
                        </div>
                      )}

                      {/* Part Instructions (multi-line readable textarea) & Passage / Notes */}
                      <div className="grid gap-4">
                        <div>
                          <label
                            htmlFor={`ielts-g-${g.id ?? gi}-instructions`}
                            className={FIELD_LABEL_CLS}
                          >
                            {t.ielts.groupInstructionsLabel}
                          </label>
                          <textarea
                            id={`ielts-g-${g.id ?? gi}-instructions`}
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
                            htmlFor={`ielts-g-${g.id ?? gi}-passage`}
                            className={FIELD_LABEL_CLS}
                          >
                            {getPassageFieldLabel(activeSection.skill)}
                          </label>
                          <textarea
                            id={`ielts-g-${g.id ?? gi}-passage`}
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

                      {/* Questions List — Clean 2-Row Cards */}
                      <div className="space-y-3 border-t border-vibe-border pt-4">
                        {g.questions.map((q, qi) => (
                          <div
                            key={qi}
                            className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-4"
                          >
                            {/* Question Row 1: Number + Type + Reorder/Duplicate/Delete */}
                            <div className="flex flex-wrap items-center justify-between gap-2.5">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-bold text-vibe-dim">#</span>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    aria-label={`${t.ielts.questionUnit} ${qi + 1}`}
                                    className="vibe-input vibe-input-sm w-16 text-center font-mono font-tabular font-bold"
                                    value={q.questionNumber === 0 ? "" : q.questionNumber}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      const val =
                                        raw === "" ? 0 : Math.max(1, Math.round(Number(raw) || 0));
                                      updateSections((prev) =>
                                        prev.map((s, si) =>
                                          si === activeSkillIdx
                                            ? {
                                                ...s,
                                                groups: s.groups.map((gr, i) =>
                                                  i === gi
                                                    ? {
                                                        ...gr,
                                                        questions: gr.questions.map((qq, k) =>
                                                          k === qi
                                                            ? { ...qq, questionNumber: val }
                                                            : qq,
                                                        ),
                                                      }
                                                    : gr,
                                                ),
                                              }
                                            : s,
                                        ),
                                      );
                                    }}
                                    onBlur={() => {
                                      if (q.questionNumber >= 1) return;
                                      updateSections((prev) =>
                                        prev.map((s, si) =>
                                          si === activeSkillIdx
                                            ? {
                                                ...s,
                                                groups: s.groups.map((gr, i) =>
                                                  i === gi
                                                    ? {
                                                        ...gr,
                                                        questions: gr.questions.map((qq, k) =>
                                                          k === qi
                                                            ? { ...qq, questionNumber: qi + 1 }
                                                            : qq,
                                                        ),
                                                      }
                                                    : gr,
                                                ),
                                              }
                                            : s,
                                        ),
                                      );
                                    }}
                                  />
                                </div>

                                <select
                                  aria-label={t.ielts.questionTypeAriaLabel.replace(
                                    "{n}",
                                    String(q.questionNumber || qi + 1),
                                  )}
                                  className="vibe-select vibe-select-sm font-medium sm:w-auto sm:min-w-[200px]"
                                  value={
                                    allowedTypes.includes(q.type) ? q.type : allowedTypes[0]
                                  }
                                  onChange={(e) => {
                                    const nextType = e.target.value;
                                    updateSections((prev) =>
                                      prev.map((s, si) =>
                                        si === activeSkillIdx
                                          ? {
                                              ...s,
                                              groups: s.groups.map((gr, i) =>
                                                i === gi
                                                  ? {
                                                      ...gr,
                                                      questions: gr.questions.map((qq, k) => {
                                                        if (k !== qi) return qq;
                                                        const needsOptions =
                                                          EDITABLE_OPTION_TYPES.has(nextType) &&
                                                          qq.options.length === 0;
                                                        return {
                                                          ...qq,
                                                          type: nextType,
                                                          options: needsOptions
                                                            ? [
                                                                { key: "A", label: "" },
                                                                { key: "B", label: "" },
                                                                { key: "C", label: "" },
                                                                { key: "D", label: "" },
                                                              ]
                                                            : qq.options,
                                                        };
                                                      }),
                                                    }
                                                  : gr,
                                              ),
                                            }
                                          : s,
                                      ),
                                    );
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
                                  title={t.ielts.duplicateQuestionLabel}
                                  aria-label={t.ielts.duplicateQuestionLabel}
                                  onClick={() => duplicateQuestion(gi, qi)}
                                  className={ICON_BTN_CLS}
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                {g.questions.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={qi === 0}
                                      aria-label={t.ielts.moveUpLabel}
                                      title={t.ielts.moveUpLabel}
                                      onClick={() => moveQuestion(gi, qi, -1)}
                                      className={ICON_BTN_CLS}
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={qi === g.questions.length - 1}
                                      aria-label={t.ielts.moveDownLabel}
                                      title={t.ielts.moveDownLabel}
                                      onClick={() => moveQuestion(gi, qi, 1)}
                                      className={ICON_BTN_CLS}
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={t.ielts.removeQuestionLabel}
                                      title={t.ielts.removeQuestionLabel}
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
                                                          questions: gr.questions.filter(
                                                            (_, k) => k !== qi,
                                                          ),
                                                        }
                                                      : gr,
                                                  ),
                                                }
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

                            {/* Question Row 2: Full-width Readable Prompt */}
                            <div>
                              <label
                                htmlFor={`ielts-q-${g.id ?? gi}-${q.id ?? qi}-prompt`}
                                className={FIELD_LABEL_CLS}
                              >
                                {t.ielts.questionPromptLabel}
                              </label>
                              <input
                                id={`ielts-q-${g.id ?? gi}-${q.id ?? qi}-prompt`}
                                type="text"
                                placeholder={t.ielts.questionPromptPh}
                                className={INPUT_CLS}
                                value={q.prompt}
                                onChange={(e) =>
                                  updateSections((prev) =>
                                    prev.map((s, si) =>
                                      si === activeSkillIdx
                                        ? {
                                            ...s,
                                            groups: s.groups.map((gr, i) =>
                                              i === gi
                                                ? {
                                                    ...gr,
                                                    questions: gr.questions.map((qq, k) =>
                                                      k === qi
                                                        ? { ...qq, prompt: e.target.value }
                                                        : qq,
                                                    ),
                                                  }
                                                : gr,
                                            ),
                                          }
                                        : s,
                                    ),
                                  )
                                }
                              />
                            </div>

                            {/* Answer Options (for Choice & Matching types) */}
                            {EDITABLE_OPTION_TYPES.has(q.type) && (
                              <div className="space-y-2 border-t border-vibe-border pt-3">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-vibe-sub">
                                    {t.ielts.optionsLabel}
                                  </span>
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
                                                        questions: gr.questions.map((qq, k) => {
                                                          if (k !== qi) return qq;
                                                          const nextKey = String.fromCharCode(
                                                            65 + qq.options.length,
                                                          );
                                                          return {
                                                            ...qq,
                                                            options: [
                                                              ...qq.options,
                                                              { key: nextKey, label: "" },
                                                            ],
                                                          };
                                                        }),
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
                                    <span>{t.ielts.addOptionBtn}</span>
                                  </button>
                                </div>

                                <div className="grid gap-2 sm:grid-cols-2">
                                  {q.options.map((opt, oi) => (
                                    <div key={oi} className="flex items-center gap-2">
                                      <input
                                        type="text"
                                        aria-label={`${t.ielts.optionsLabel} ${oi + 1}`}
                                        value={opt.key}
                                        onChange={(e) =>
                                          updateSections((prev) =>
                                            prev.map((s, si) =>
                                              si === activeSkillIdx
                                                ? {
                                                    ...s,
                                                    groups: s.groups.map((gr, i) =>
                                                      i === gi
                                                        ? {
                                                            ...gr,
                                                            questions: gr.questions.map((qq, k) =>
                                                              k === qi
                                                                ? {
                                                                    ...qq,
                                                                    options: qq.options.map(
                                                                      (oo, idx) =>
                                                                        idx === oi
                                                                          ? {
                                                                              ...oo,
                                                                              key: e.target.value,
                                                                            }
                                                                          : oo,
                                                                    ),
                                                                  }
                                                                : qq,
                                                            ),
                                                          }
                                                        : gr,
                                                    ),
                                                  }
                                                : s,
                                            ),
                                          )
                                        }
                                        className="vibe-input vibe-input-sm w-14 shrink-0 text-center font-mono font-bold"
                                      />
                                      <input
                                        type="text"
                                        placeholder={t.ielts.optionLabelPh}
                                        value={opt.label}
                                        onChange={(e) =>
                                          updateSections((prev) =>
                                            prev.map((s, si) =>
                                              si === activeSkillIdx
                                                ? {
                                                    ...s,
                                                    groups: s.groups.map((gr, i) =>
                                                      i === gi
                                                        ? {
                                                            ...gr,
                                                            questions: gr.questions.map((qq, k) =>
                                                              k === qi
                                                                ? {
                                                                    ...qq,
                                                                    options: qq.options.map(
                                                                      (oo, idx) =>
                                                                        idx === oi
                                                                          ? {
                                                                              ...oo,
                                                                              label: e.target.value,
                                                                            }
                                                                          : oo,
                                                                    ),
                                                                  }
                                                                : qq,
                                                            ),
                                                          }
                                                        : gr,
                                                    ),
                                                  }
                                                : s,
                                            ),
                                          )
                                        }
                                        className="vibe-input vibe-input-sm flex-1"
                                      />
                                      {q.options.length > 2 && (
                                        <button
                                          type="button"
                                          aria-label={t.common.delete}
                                          title={t.common.delete}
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
                                                              questions: gr.questions.map((qq, k) =>
                                                                k === qi
                                                                  ? {
                                                                      ...qq,
                                                                      options: qq.options.filter(
                                                                        (_, idx) => idx !== oi,
                                                                      ),
                                                                    }
                                                                  : qq,
                                                              ),
                                                            }
                                                          : gr,
                                                      ),
                                                    }
                                                  : s,
                                              ),
                                            )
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
                                <div
                                  className={
                                    TEXT_COMPLETION_TYPES.has(q.type)
                                      ? "md:col-span-5"
                                      : "md:col-span-6"
                                  }
                                >
                                  <label
                                    htmlFor={`ielts-q-${g.id ?? gi}-${q.id ?? qi}-answers`}
                                    className={FIELD_LABEL_CLS}
                                  >
                                    {t.ielts.acceptedAnswersLabel}
                                  </label>
                                  <input
                                    id={`ielts-q-${g.id ?? gi}-${q.id ?? qi}-answers`}
                                    type="text"
                                    placeholder={t.ielts.answersPipePh}
                                    className={INPUT_CLS}
                                    value={q.acceptedAnswersText}
                                    onChange={(e) =>
                                      updateSections((prev) =>
                                        prev.map((s, si) =>
                                          si === activeSkillIdx
                                            ? {
                                                ...s,
                                                groups: s.groups.map((gr, i) =>
                                                  i === gi
                                                    ? {
                                                        ...gr,
                                                        questions: gr.questions.map((qq, k) =>
                                                          k === qi
                                                            ? {
                                                                ...qq,
                                                                acceptedAnswersText: e.target.value,
                                                              }
                                                            : qq,
                                                        ),
                                                      }
                                                    : gr,
                                                ),
                                              }
                                            : s,
                                        ),
                                      )
                                    }
                                  />
                                  {q.type === "MULTIPLE_CHOICE" && (
                                    <p className="mt-1 text-xs text-vibe-dim">
                                      {t.exercises.multiChoiceAndHint}
                                    </p>
                                  )}
                                </div>

                                {TEXT_COMPLETION_TYPES.has(q.type) && (
                                  <div className="md:col-span-2">
                                    <label
                                      htmlFor={`ielts-q-${g.id ?? gi}-${q.id ?? qi}-max-words`}
                                      className={FIELD_LABEL_CLS}
                                    >
                                      {t.ielts.maxWordsLabel}
                                    </label>
                                    <input
                                      id={`ielts-q-${g.id ?? gi}-${q.id ?? qi}-max-words`}
                                      type="number"
                                      inputMode="numeric"
                                      min={1}
                                      max={10}
                                      placeholder="—"
                                      value={q.maxWords}
                                      onChange={(e) =>
                                        updateSections((prev) =>
                                          prev.map((s, si) =>
                                            si === activeSkillIdx
                                              ? {
                                                  ...s,
                                                  groups: s.groups.map((gr, i) =>
                                                    i === gi
                                                      ? {
                                                          ...gr,
                                                          questions: gr.questions.map((qq, k) =>
                                                            k === qi
                                                              ? { ...qq, maxWords: e.target.value }
                                                              : qq,
                                                          ),
                                                        }
                                                      : gr,
                                                  ),
                                                }
                                              : s,
                                          ),
                                        )
                                      }
                                      className={`${INPUT_CLS} text-center tabular-nums`}
                                    />
                                  </div>
                                )}

                                <div
                                  className={
                                    TEXT_COMPLETION_TYPES.has(q.type)
                                      ? "md:col-span-5"
                                      : "md:col-span-6"
                                  }
                                >
                                  <label
                                    htmlFor={`ielts-q-${g.id ?? gi}-${q.id ?? qi}-explanation`}
                                    className={FIELD_LABEL_CLS}
                                  >
                                    {t.ielts.explanationLabel}
                                  </label>
                                  <input
                                    id={`ielts-q-${g.id ?? gi}-${q.id ?? qi}-explanation`}
                                    type="text"
                                    placeholder={t.ielts.explanationPh}
                                    value={q.explanation}
                                    onChange={(e) =>
                                      updateSections((prev) =>
                                        prev.map((s, si) =>
                                          si === activeSkillIdx
                                            ? {
                                                ...s,
                                                groups: s.groups.map((gr, i) =>
                                                  i === gi
                                                    ? {
                                                        ...gr,
                                                        questions: gr.questions.map((qq, k) =>
                                                          k === qi
                                                            ? { ...qq, explanation: e.target.value }
                                                            : qq,
                                                        ),
                                                      }
                                                    : gr,
                                                ),
                                              }
                                            : s,
                                        ),
                                      )
                                    }
                                    className={INPUT_CLS}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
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
                                                    questionNumber:
                                                      s.groups.reduce(
                                                        (sum, x) => sum + x.questions.length,
                                                        0,
                                                      ) + 1,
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
                                setBulkGroupIdx(gi);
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
        open={bulkGroupIdx !== null}
        onClose={() => setBulkGroupIdx(null)}
        title={t.ielts.bulkPasteModalTitle}
        subtitle={
          bulkGroupIdx !== null && activeSection?.groups[bulkGroupIdx]
            ? activeSection.groups[bulkGroupIdx].title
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
                  {bulkPreview.questions.length} {t.ielts.itemsUnit} · {bulkPreview.matchedAnswers}{" "}
                  {t.ielts.answersMatchedLabel}
                </span>
              ) : (
                t.ielts.bulkPasteHint
              )}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkGroupIdx(null)}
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
