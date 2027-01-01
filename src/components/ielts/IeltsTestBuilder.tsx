"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, SelectField, TextAreaField, TextField } from "@aws-amplify/ui-react";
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
} from "lucide-react";
import { ModalDialog, PageHeader } from "@/components/ui";
import {
  AudienceSelector,
  type AudienceClassroomOption,
  type AudienceStudentOption,
} from "@/components/ui/AudienceSelector";
import { IeltsImportModal } from "@/components/ielts/IeltsImportModal";
import { IeltsDeleteTestButton } from "@/components/ielts/IeltsDeleteTestButton";
import { useLocale } from "@/components/providers/LocaleProvider";
import { compressImageFile } from "@/lib/media/compress";
import type { AudienceScope } from "@/lib/auth/audience-types";
import {
  consolidateSectionGroups,
  mergeIeltsGroups,
  parseBulkGroupQuestions,
  type ImportedIeltsTest,
} from "@/lib/ielts/test-importer";

export interface IeltsBuilderQuestion {
  id?: string;
  questionNumber: number;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  acceptedAnswersText: string;
  maxWords: string;
  points: string;
  explanation: string;
}

export interface IeltsBuilderGroup {
  id?: string;
  title: string;
  instructions: string;
  passageText: string;
  mediaFileId: string | null;
  mediaFileName: string | null;
  audioFileId?: string | null;
  audioFileName?: string | null;
  promptMeta: Record<string, unknown> | null;
  questions: IeltsBuilderQuestion[];
}

export type ListeningAudioMode = "SINGLE" | "PER_SECTION";
export type IeltsSkillKey = "LISTENING" | "READING" | "WRITING" | "SPEAKING";

export interface IeltsBuilderSection {
  id?: string;
  skill: IeltsSkillKey;
  durationMin: number;
  audioMode?: ListeningAudioMode;
  audioFileId: string | null;
  audioName: string | null;
  instructions: string;
  transcript?: string;
  groups: IeltsBuilderGroup[];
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
                acceptedAnswersText: "9:00|9 am",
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

export function IeltsTestBuilder({
  mode = "create",
  testId,
  classrooms = [],
  students = [],
  initialData,
}: {
  mode?: "create" | "edit";
  testId?: string;
  classrooms?: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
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
  const [busyMode, setBusyMode] = useState<"DRAFT" | "PUBLISHED" | "DUPLICATE" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const currentStatus = initialData?.status ?? "DRAFT";

  function moveGroup(gi: number, dir: -1 | 1) {
    setSections((prev) =>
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
    setSections((prev) =>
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

  function autoNumberActiveSection() {
    setSections((prev) =>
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
    setSections((prev) =>
      prev.map((s, si) =>
        si === activeSkillIdx
          ? { ...s, groups: consolidateSectionGroups(s.skill, s.groups) }
          : s,
      ),
    );
  }

  function mergeGroupWithPrevious(gi: number) {
    if (gi <= 0) return;
    setSections((prev) =>
      prev.map((s, si) => {
        if (si !== activeSkillIdx) return s;
        const target = s.groups[gi - 1];
        const incoming = s.groups[gi];
        if (!target || !incoming) return s;
        const merged = mergeIeltsGroups(target, incoming, s.skill);
        return {
          ...s,
          groups: [
            ...s.groups.slice(0, gi - 1),
            merged,
            ...s.groups.slice(gi + 1),
          ],
        };
      }),
    );
  }

  function updateGroupMeta(gi: number, key: string, value: number | undefined) {
    setSections((prev) =>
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
    setBusyMode("DUPLICATE");
    setError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${testId}/duplicate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.ielts.duplicateTestError);
        return;
      }
      router.push(`/ielts/${data.test.id}/edit`);
      router.refresh();
    } catch {
      setError(t.ielts.duplicateTestError);
    } finally {
      setBusyMode(null);
    }
  }

  const selectedSkills = useMemo(() => new Set(sections.map((s) => s.skill)), [sections]);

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
  }

  function toggleSkill(skill: IeltsSkillKey) {
    if (selectedSkills.has(skill)) {
      if (sections.length <= 1) return;
      applySkillSelection(
        sections.filter((s) => s.skill !== skill).map((s) => s.skill),
      );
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
              audioMode: existing.audioMode ?? incoming.audioMode ?? "SINGLE",
              audioFileId: existing.audioFileId,
              audioName: existing.audioName,
              groups: incoming.groups.map((grp, gi) => ({
                ...grp,
                audioFileId: grp.audioFileId ?? existing.groups[gi]?.audioFileId ?? null,
                audioFileName: grp.audioFileName ?? existing.groups[gi]?.audioFileName ?? null,
              })),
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
    setError(null);
  }

  function applyBulkGroupQuestions(modeType: "append" | "replace") {
    if (bulkGroupIdx === null || bulkPreview.questions.length === 0) return;
    setSections((prev) =>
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
    try {
      const up = await uploadFile(file, "AUDIO");
      setSections((prev) =>
        prev.map((s, i) =>
          i === activeSkillIdx ? { ...s, audioFileId: up.id, audioName: up.originalName } : s,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    }
  }

  async function handleGroupImage(gi: number, file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const up = await uploadFile(file, "IMAGE");
      setSections((prev) =>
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
    }
  }

  async function handleGroupAudio(gi: number, file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const up = await uploadFile(file, "AUDIO");
      setSections((prev) =>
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
    }
  }

  async function handleSave(targetStatus: "DRAFT" | "PUBLISHED") {
    if (!title.trim()) {
      setError(t.ielts.titleRequiredError);
      return;
    }
    if (title.trim().length < 3) {
      setError(t.ielts.titleMinLengthError);
      return;
    }
    if (audienceScope === "CLASSROOM" && !audienceClassroomId) {
      setError(t.audience.selectClassroomError);
      return;
    }
    if (audienceScope === "DIRECT_STUDENT" && !audienceStudentId) {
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
            transcript: s.skill === "LISTENING" ? (s.transcript?.trim() || null) : null,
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
                acceptedAnswers: q.acceptedAnswersText
                  .split("|")
                  .map((a) => a.trim())
                  .filter(Boolean),
                maxWords: q.maxWords ? Number(q.maxWords) : null,
                points: Number(q.points) || (s.skill === "WRITING" || s.skill === "SPEAKING" ? 9 : 1),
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
      if (!res.ok) {
        setError(data.error ?? t.ielts.saveTestFailed);
        return;
      }
      if (targetStatus === "DRAFT") {
        router.push(`/ielts/${data.test.id}/edit`);
      } else {
        router.push(`/ielts/${data.test.id}`);
      }
      router.refresh();
    } finally {
      setBusyMode(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.ielts.builderEyebrow}
        title={mode === "edit" ? t.ielts.editTestTitle : t.ielts.createTestTitle}
        subtitle={t.ielts.builderSubtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {mode === "edit" && (
              <Badge size="small" variation={currentStatus === "DRAFT" ? "warning" : "success"}>
                {currentStatus === "DRAFT" ? t.ielts.draftBadge : t.ielts.publishedBadge}
              </Badge>
            )}
            {mode === "edit" && testId && (
              <>
                <IeltsDeleteTestButton
                  testId={testId}
                  testTitle={title || t.ielts.editTestTitle}
                  variant="button"
                  redirectTo="/ielts"
                />
                <Button
                  isLoading={busyMode === "DUPLICATE"}
                  isDisabled={busyMode !== null}
                  onClick={() => void handleDuplicate()}
                >
                  <Copy className="mr-1.5 h-4 w-4" />
                  {t.ielts.duplicateTestBtn}
                </Button>
                <a
                  href={`/api/ielts/tests/${testId}/export`}
                  className="vibe-btn-secondary"
                >
                  <Download className="h-4 w-4" /> {t.ielts.exportTestBtn}
                </a>
              </>
            )}
            <Button isDisabled={busyMode !== null} onClick={() => setImportOpen(true)}>
              <Upload className="mr-1.5 h-4 w-4" />
              {t.ielts.importMockTestBtn}
            </Button>
            <Button
              isLoading={busyMode === "DRAFT"}
              isDisabled={busyMode !== null}
              onClick={() => void handleSave("DRAFT")}
            >
              <FileText className="mr-1.5 h-4 w-4" />
              {t.ielts.saveDraftBtn}
            </Button>
            <Button
              variation="primary"
              isLoading={busyMode === "PUBLISHED"}
              isDisabled={busyMode !== null}
              onClick={() => void handleSave("PUBLISHED")}
            >
              <Save className="mr-1.5 h-4 w-4" />
              {mode === "edit" && currentStatus === "PUBLISHED"
                ? t.ielts.saveChangesBtn
                : t.ielts.publishMockTestBtn}
            </Button>
          </div>
        }
      />

      {importSuccess && (
        <Alert variation="success" isDismissible onDismiss={() => setImportSuccess(null)}>
          {t.ielts.importedIntoBuilderMsg} ({importSuccess})
        </Alert>
      )}
      {error && <Alert variation="error">{error}</Alert>}

      <Card variation="outlined" padding="1.25rem">
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label={t.ielts.testTitleLabel}
            required
            placeholder={t.ielts.testTitlePh}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <SelectField
            label={t.ielts.moduleLabel}
            value={moduleType}
            onChange={(e) => setModuleType(e.target.value as "ACADEMIC" | "GENERAL_TRAINING")}
          >
            <option value="ACADEMIC">{t.ielts.academicModule}</option>
            <option value="GENERAL_TRAINING">{t.ielts.generalModule}</option>
          </SelectField>
          <div className="md:col-span-2">
            <TextAreaField
              label={t.ielts.descriptionLabel}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <AudienceSelector
              scope={audienceScope}
              classroomId={audienceClassroomId}
              studentId={audienceStudentId}
              classrooms={classrooms}
              students={students}
              onScopeChange={setAudienceScope}
              onClassroomChange={setAudienceClassroomId}
              onStudentChange={setAudienceStudentId}
            />
          </div>
          <div className="space-y-3 border-t border-vibe-border pt-4 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-vibe-ink">{t.ielts.testFormatLabel}</div>
                <p className="text-xs text-vibe-sub">{t.ielts.testFormatHint}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applySkillSelection([...SKILL_ORDER])}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    sections.length === 4
                      ? "bg-[#1D4E89] text-white"
                      : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                  }`}
                >
                  {t.ielts.presetFullTest}
                </button>
                {SKILL_ORDER.map((sk) => {
                  const isSingleActive = sections.length === 1 && sections[0]?.skill === sk;
                  return (
                    <button
                      key={`preset-${sk}`}
                      type="button"
                      onClick={() => applySkillSelection([sk], sk)}
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                        isSingleActive
                          ? "bg-[#0E7490] text-white"
                          : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                      }`}
                    >
                      {t.ielts.presetSingleSkill.replace("{skill}", skillLabels[sk])}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {SKILL_ORDER.map((sk) => {
                const active = selectedSkills.has(sk);
                const onlyOneLeft = active && sections.length === 1;
                const Icon = SKILL_ICONS[sk];
                return (
                  <button
                    key={`toggle-${sk}`}
                    type="button"
                    disabled={onlyOneLeft}
                    onClick={() => toggleSkill(sk)}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-[#1D4E89] bg-[#1D4E89]/10 text-[#1D4E89] dark:text-[#93C5FD]"
                        : "border-vibe-border bg-vibe-canvas text-vibe-dim hover:border-vibe-border-strong hover:text-vibe-ink"
                    } ${onlyOneLeft ? "cursor-not-allowed opacity-80" : ""}`}
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        active
                          ? "border-[#1D4E89] bg-[#1D4E89] text-white"
                          : "border-vibe-border bg-vibe-surface"
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                    </span>
                    <Icon className="h-3.5 w-3.5" />
                    {skillLabels[sk]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        {sections.map((s, idx) => (
          <button
            key={s.skill}
            type="button"
            onClick={() => {
              setActiveSkillIdx(idx);
              setDurationDraft(null);
            }}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-bold transition ${
              activeSkillIdx === idx
                ? "bg-[#1D4E89] text-white"
                : "border border-vibe-border bg-vibe-surface text-vibe-sub hover:text-vibe-ink"
            }`}
          >
            {skillLabels[s.skill]} ({s.groups.reduce((sum, g) => sum + g.questions.length, 0)} {t.ielts.itemsUnit})
          </button>
        ))}
      </div>

      {activeSection && (
        <div className="space-y-4">
          <Card variation="outlined" padding="1rem">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-bold text-vibe-sub">
                  {t.ielts.durationMinLabel}:{" "}
                  <input
                    type="number"
                    min={1}
                    max={240}
                    className="ml-1 min-h-[36px] w-20 rounded border border-vibe-border bg-vibe-canvas px-2 py-1 font-mono text-xs sm:min-h-0"
                    value={durationDraft ?? String(activeSection.durationMin)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDurationDraft(raw);
                      const parsed = Number(raw);
                      if (raw.trim() !== "" && Number.isFinite(parsed) && parsed > 0) {
                        setSections((prev) =>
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
                        durationDraft !== null && durationDraft.trim() !== "" && Number.isFinite(parsed) && parsed >= 1
                          ? Math.min(240, Math.round(parsed))
                          : fallback;
                      setSections((prev) =>
                        prev.map((s, i) => (i === activeSkillIdx ? { ...s, durationMin: finalVal } : s)),
                      );
                      setDurationDraft(null);
                    }}
                  />
                </label>
                {activeSection.skill === "LISTENING" && (activeSection.audioMode ?? "SINGLE") === "SINGLE" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex min-h-[36px] max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs font-semibold hover:bg-vibe-muted">
                      <Upload className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{activeSection.audioName ?? t.ielts.uploadAudioLabel}</span>
                      <input
                        type="file"
                        accept="audio/*"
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
                        onClick={() =>
                          setSections((prev) =>
                            prev.map((s, i) =>
                              i === activeSkillIdx
                                ? { ...s, audioFileId: null, audioName: null }
                                : s,
                            ),
                          )
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border text-vibe-sub hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
                {activeSection.skill === "LISTENING" && activeSection.audioMode === "PER_SECTION" && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-sub">
                    <Headphones className="h-3.5 w-3.5 text-[#0E7490]" />
                    {activeSection.groups.filter((g) => Boolean(g.audioFileId)).length}/
                    {activeSection.groups.length} {t.ielts.sectionsWithAudioUnit}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeSection.groups.length > 1 &&
                  consolidatedGroupCount < activeSection.groups.length && (
                    <Button
                      size="small"
                      variation="primary"
                      onClick={consolidateActiveSection}
                    >
                      <Merge className="mr-1 h-3.5 w-3.5" />
                      {t.ielts.consolidatePartsBtn} ({activeSection.groups.length} → {consolidatedGroupCount})
                    </Button>
                  )}
                <Button size="small" onClick={autoNumberActiveSection}>
                  <ListOrdered className="mr-1 h-3.5 w-3.5" /> {t.ielts.autoNumberBtn}
                </Button>
                <Button
                  size="small"
                  onClick={() =>
                    setSections((prev) =>
                      prev.map((s, i) =>
                        i === activeSkillIdx
                          ? {
                              ...s,
                              groups: [
                                ...s.groups,
                                {
                                  title: `${s.skill === "READING" ? "Passage" : s.skill === "WRITING" ? "Task" : "Part"} ${s.groups.length + 1}`,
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
                                        s.groups.reduce((sum, g) => sum + g.questions.length, 0) + 1,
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
                                      points: s.skill === "WRITING" || s.skill === "SPEAKING" ? "9" : "1",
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
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> {t.ielts.addGroupPassage}
                </Button>
              </div>
            </div>
            {activeSection.skill === "LISTENING" && (
              <div className="mt-3 space-y-3 border-t border-vibe-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-vibe-ink">
                      {t.ielts.listeningAudioModeLabel}
                    </div>
                    <p className="text-xs text-vibe-sub">
                      {(activeSection.audioMode ?? "SINGLE") === "PER_SECTION"
                        ? t.ielts.audioModePerSectionHint
                        : t.ielts.audioModeSingleHint}
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-vibe-border bg-vibe-canvas p-0.5">
                    {(["SINGLE", "PER_SECTION"] as const).map((am) => {
                      const current = activeSection.audioMode ?? "SINGLE";
                      return (
                        <button
                          key={am}
                          type="button"
                          onClick={() =>
                            setSections((prev) =>
                              prev.map((s, i) =>
                                i === activeSkillIdx ? { ...s, audioMode: am } : s,
                              ),
                            )
                          }
                          className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition ${
                            current === am
                              ? "bg-[#1D4E89] text-white"
                              : "text-vibe-sub hover:text-vibe-ink"
                          }`}
                        >
                          {am === "SINGLE" ? t.ielts.audioModeSingle : t.ielts.audioModePerSection}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {(activeSection.audioMode ?? "SINGLE") === "SINGLE" && activeSection.audioFileId && (
                  <audio
                    controls
                    src={`/api/files/${activeSection.audioFileId}`}
                    className="h-9 w-full max-w-md"
                  />
                )}
                <TextAreaField
                  label={t.ielts.transcriptLabel}
                  rows={3}
                  placeholder={t.ielts.transcriptPh}
                  value={activeSection.transcript ?? ""}
                  onChange={(e) =>
                    setSections((prev) =>
                      prev.map((s, i) =>
                        i === activeSkillIdx ? { ...s, transcript: e.target.value } : s,
                      ),
                    )
                  }
                />
              </div>
            )}
          </Card>

          {activeSection.groups.map((g, gi) => (
            <Card key={gi} variation="outlined" padding="1.25rem">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-2.5">
                <input
                  type="text"
                  value={g.title}
                  onChange={(e) =>
                    setSections((prev) =>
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
                  className="min-h-[36px] w-full min-w-0 flex-1 rounded border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-sm font-bold sm:min-h-0 sm:min-w-[260px] sm:max-w-md"
                />
                <div className="flex flex-wrap items-center gap-2">
                  {activeSection.skill === "LISTENING" &&
                    activeSection.audioMode === "PER_SECTION" && (
                      <div className="flex items-center gap-1">
                        <label className="inline-flex min-h-[36px] max-w-[220px] min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#0E7490]/40 bg-[#0E7490]/10 px-2.5 py-1 text-xs font-semibold text-[#0E7490] hover:bg-[#0E7490]/15 dark:text-[#67E8F9]">
                          <Headphones className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            {g.audioFileName ?? t.ielts.uploadSectionAudioLabel}
                          </span>
                          <input
                            type="file"
                            accept="audio/*"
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
                            onClick={() =>
                              setSections((prev) =>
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
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-vibe-sub hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  <div className="flex items-center gap-1">
                    <label className="inline-flex min-h-[36px] max-w-[220px] min-w-0 cursor-pointer items-center gap-1 rounded-lg border border-vibe-border px-2.5 py-1 text-xs font-semibold hover:bg-vibe-muted">
                      <Upload className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{g.mediaFileName ?? t.ielts.attachChartMap}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          void handleGroupImage(gi, file);
                        }}
                      />
                    </label>
                    {g.mediaFileId && (
                      <button
                        type="button"
                        aria-label={t.common.delete}
                        onClick={() =>
                          setSections((prev) =>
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
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-vibe-sub hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {activeSection.groups.length > 1 && (
                    <div className="flex items-center gap-1">
                      {gi > 0 && (
                        <button
                          type="button"
                          title={t.ielts.mergeWithPrevBtn}
                          aria-label={t.ielts.mergeWithPrevBtn}
                          onClick={() => mergeGroupWithPrevious(gi)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-vibe-border px-2 text-xs font-semibold text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
                        >
                          <Merge className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">{t.ielts.mergeWithPrevShort}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={gi === 0}
                        aria-label={t.ielts.moveUpLabel}
                        onClick={() => moveGroup(gi, -1)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-vibe-border text-vibe-sub hover:bg-vibe-muted disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={gi === activeSection.groups.length - 1}
                        aria-label={t.ielts.moveDownLabel}
                        onClick={() => moveGroup(gi, 1)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-vibe-border text-vibe-sub hover:bg-vibe-muted disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={t.common.delete}
                        onClick={() =>
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? { ...s, groups: s.groups.filter((_, i) => i !== gi) }
                                : s,
                            ),
                          )
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {activeSection.skill === "LISTENING" &&
                activeSection.audioMode === "PER_SECTION" &&
                g.audioFileId && (
                  <div className="mb-3 rounded-lg border border-vibe-border bg-vibe-canvas p-2.5">
                    <audio
                      controls
                      src={`/api/files/${g.audioFileId}`}
                      className="h-9 w-full max-w-md"
                    />
                  </div>
                )}

              {activeSection.skill === "WRITING" && (
                <div className="mb-3 flex flex-wrap items-center gap-4 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs">
                  <label className="font-semibold text-vibe-sub">
                    {t.ielts.minWordsLabel}:{" "}
                    <input
                      type="number"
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
                      className="ml-1 w-20 rounded border border-vibe-border bg-vibe-surface px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <label className="font-semibold text-vibe-sub">
                    {t.ielts.recommendedMinsLabel}:{" "}
                    <input
                      type="number"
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
                      className="ml-1 w-20 rounded border border-vibe-border bg-vibe-surface px-2 py-1 font-mono text-xs"
                    />
                  </label>
                </div>
              )}

              {activeSection.skill === "SPEAKING" && (
                <div className="mb-3 flex flex-wrap items-center gap-4 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs">
                  <label className="font-semibold text-vibe-sub">
                    {t.ielts.prepSecLabel}:{" "}
                    <input
                      type="number"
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
                      className="ml-1 w-20 rounded border border-vibe-border bg-vibe-surface px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <label className="font-semibold text-vibe-sub">
                    {t.ielts.talkSecLabel}:{" "}
                    <input
                      type="number"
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
                      className="ml-1 w-20 rounded border border-vibe-border bg-vibe-surface px-2 py-1 font-mono text-xs"
                    />
                  </label>
                </div>
              )}

              <div className="mb-3">
                <TextField
                  label={t.ielts.groupInstructionsLabel}
                  placeholder={t.ielts.groupInstructionsPh}
                  value={g.instructions}
                  onChange={(e) =>
                    setSections((prev) =>
                      prev.map((s, si) =>
                        si === activeSkillIdx
                          ? {
                              ...s,
                              groups: s.groups.map((gr, i) =>
                                i === gi ? { ...gr, instructions: e.target.value } : gr,
                              ),
                            }
                          : s,
                      ),
                    )
                  }
                />
              </div>

              <TextAreaField
                label={
                  activeSection.skill === "LISTENING"
                    ? t.ielts.listeningNotesPromptLabel
                    : t.ielts.passagePromptLabel
                }
                rows={4}
                value={g.passageText}
                onChange={(e) =>
                  setSections((prev) =>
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
              />

              <div className="mt-4 space-y-2.5">
                {g.questions.map((q, qi) => {
                  const isObjectiveSkill =
                    activeSection.skill === "LISTENING" || activeSection.skill === "READING";
                  const allowedTypes =
                    activeSection.skill === "WRITING"
                      ? ["FREE_WRITING"]
                      : activeSection.skill === "SPEAKING"
                        ? ["SPEAKING_AUDIO"]
                        : Q_TYPES.filter((qt) => qt !== "FREE_WRITING" && qt !== "SPEAKING_AUDIO");
                  return (
                  <div
                    key={qi}
                    className="space-y-2.5 rounded-lg border border-vibe-border bg-vibe-canvas p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        aria-label={`${t.ielts.questionUnit} ${qi + 1}`}
                        className="min-h-[36px] w-14 shrink-0 rounded border border-vibe-border bg-vibe-surface px-2 py-1 font-mono text-xs sm:min-h-0"
                        value={q.questionNumber === 0 ? "" : q.questionNumber}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const val = raw === "" ? 0 : Math.max(1, Math.round(Number(raw) || 0));
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi
                                        ? {
                                            ...gr,
                                            questions: gr.questions.map((qq, k) =>
                                              k === qi ? { ...qq, questionNumber: val } : qq,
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
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi
                                        ? {
                                            ...gr,
                                            questions: gr.questions.map((qq, k) =>
                                              k === qi ? { ...qq, questionNumber: qi + 1 } : qq,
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
                      <select
                        aria-label={`${t.ielts.questionUnit} ${q.questionNumber || qi + 1} type`}
                        className="min-h-[36px] w-full shrink-0 rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs sm:min-h-0 sm:w-44"
                        value={allowedTypes.includes(q.type) ? q.type : allowedTypes[0]}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setSections((prev) =>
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
                      <input
                        type="text"
                        placeholder={t.ielts.questionPromptPh}
                        className="min-h-[36px] min-w-[180px] flex-1 rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs sm:min-h-0"
                        value={q.prompt}
                        onChange={(e) =>
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi
                                        ? {
                                            ...gr,
                                            questions: gr.questions.map((qq, k) =>
                                              k === qi ? { ...qq, prompt: e.target.value } : qq,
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
                      {isObjectiveSkill && (
                        <input
                          type="text"
                          placeholder={t.ielts.answersPipePh}
                          className="min-h-[36px] w-full rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs sm:min-h-0 sm:w-44"
                          value={q.acceptedAnswersText}
                          onChange={(e) =>
                            setSections((prev) =>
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
                                                  ? { ...qq, acceptedAnswersText: e.target.value }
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
                      )}
                      {g.questions.length > 1 && (
                        <div className="flex shrink-0 items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={qi === 0}
                            aria-label={t.ielts.moveUpLabel}
                            onClick={() => moveQuestion(gi, qi, -1)}
                            className="inline-flex h-8 w-7 items-center justify-center rounded text-vibe-sub hover:bg-vibe-muted disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={qi === g.questions.length - 1}
                            aria-label={t.ielts.moveDownLabel}
                            onClick={() => moveQuestion(gi, qi, 1)}
                            className="inline-flex h-8 w-7 items-center justify-center rounded text-vibe-sub hover:bg-vibe-muted disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            className="flex h-8 w-7 items-center justify-center rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            onClick={() =>
                              setSections((prev) =>
                                prev.map((s, si) =>
                                  si === activeSkillIdx
                                    ? {
                                        ...s,
                                        groups: s.groups.map((gr, i) =>
                                          i === gi
                                            ? { ...gr, questions: gr.questions.filter((_, k) => k !== qi) }
                                            : gr,
                                        ),
                                      }
                                    : s,
                                ),
                              )
                            }
                            aria-label={t.ielts.removeQuestionLabel}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    {isObjectiveSkill && q.type === "MULTIPLE_CHOICE" && (
                      <p className="text-[11px] text-vibe-dim">{t.exercises.multiChoiceAndHint}</p>
                    )}

                    {EDITABLE_OPTION_TYPES.has(q.type) && (
                      <div className="space-y-1.5 border-t border-vibe-border pt-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                            {t.ielts.optionsLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSections((prev) =>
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
                            className="inline-flex items-center gap-1 rounded border border-vibe-border bg-vibe-surface px-2 py-0.5 text-[11px] font-semibold text-[#1D4E89] hover:bg-vibe-muted dark:text-[#93C5FD]"
                          >
                            <Plus className="h-3 w-3" /> {t.ielts.addOptionBtn}
                          </button>
                        </div>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {q.options.map((opt, oi) => (
                            <div key={oi} className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={opt.key}
                                onChange={(e) =>
                                  setSections((prev) =>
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
                                                            options: qq.options.map((oo, idx) =>
                                                              idx === oi
                                                                ? { ...oo, key: e.target.value }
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
                                className="min-h-[34px] w-12 rounded border border-vibe-border bg-vibe-surface px-1.5 py-1 text-center font-mono text-xs font-bold sm:min-h-0"
                              />
                              <input
                                type="text"
                                placeholder={t.ielts.optionLabelPh}
                                value={opt.label}
                                onChange={(e) =>
                                  setSections((prev) =>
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
                                                            options: qq.options.map((oo, idx) =>
                                                              idx === oi
                                                                ? { ...oo, label: e.target.value }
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
                                className="min-h-[34px] min-w-0 flex-1 rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs sm:min-h-0"
                              />
                              {q.options.length > 2 && (
                                <button
                                  type="button"
                                  aria-label={t.common.delete}
                                  onClick={() =>
                                    setSections((prev) =>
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
                                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-vibe-dim hover:bg-red-50 hover:text-red-600 sm:h-6 sm:w-6"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {(TEXT_COMPLETION_TYPES.has(q.type) ||
                      activeSection.skill === "LISTENING" ||
                      activeSection.skill === "READING") && (
                      <div className="flex flex-wrap items-center gap-3 border-t border-vibe-border pt-2">
                        {TEXT_COMPLETION_TYPES.has(q.type) && (
                          <label className="shrink-0 text-[11px] font-semibold text-vibe-sub">
                            {t.ielts.maxWordsLabel}:{" "}
                            <input
                              type="number"
                              min={1}
                              max={10}
                              placeholder="—"
                              value={q.maxWords}
                              onChange={(e) =>
                                setSections((prev) =>
                                  prev.map((s, si) =>
                                    si === activeSkillIdx
                                      ? {
                                          ...s,
                                          groups: s.groups.map((gr, i) =>
                                            i === gi
                                              ? {
                                                  ...gr,
                                                  questions: gr.questions.map((qq, k) =>
                                                    k === qi ? { ...qq, maxWords: e.target.value } : qq,
                                                  ),
                                                }
                                              : gr,
                                          ),
                                        }
                                      : s,
                                  ),
                                )
                              }
                              className="ml-1 w-16 rounded border border-vibe-border bg-vibe-surface px-1.5 py-0.5 font-mono text-xs"
                            />
                          </label>
                        )}
                        {(activeSection.skill === "LISTENING" ||
                          activeSection.skill === "READING") && (
                          <input
                            type="text"
                            placeholder={t.ielts.explanationPh}
                            value={q.explanation}
                            onChange={(e) =>
                              setSections((prev) =>
                                prev.map((s, si) =>
                                  si === activeSkillIdx
                                    ? {
                                        ...s,
                                        groups: s.groups.map((gr, i) =>
                                          i === gi
                                            ? {
                                                ...gr,
                                                questions: gr.questions.map((qq, k) =>
                                                  k === qi ? { ...qq, explanation: e.target.value } : qq,
                                                ),
                                              }
                                            : gr,
                                        ),
                                      }
                                    : s,
                                ),
                              )
                            }
                            className="min-w-[200px] flex-1 rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs text-vibe-ink placeholder:text-vibe-dim"
                          />
                        )}
                      </div>
                    )}
                  </div>
                  );
                })}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="small"
                    onClick={() =>
                      setSections((prev) =>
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
                                              s.groups.reduce((sum, x) => sum + x.questions.length, 0) + 1,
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
                                              s.skill === "WRITING" || s.skill === "SPEAKING" ? "9" : "1",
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
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> {t.ielts.addQuestionLabel}
                  </Button>
                  {(activeSection.skill === "LISTENING" || activeSection.skill === "READING") && (
                    <Button
                      size="small"
                      onClick={() => {
                        setBulkGroupIdx(gi);
                        setBulkType(
                          g.questions[g.questions.length - 1]?.type ||
                            (activeSection.skill === "READING"
                              ? "TRUE_FALSE_NOT_GIVEN"
                              : "FILL_BLANK"),
                        );
                        setBulkMaxWords(g.questions[g.questions.length - 1]?.maxWords || "");
                        setBulkQuestionsText("");
                        setBulkAnswersText("");
                      }}
                    >
                      <ClipboardPaste className="mr-1 h-3.5 w-3.5" /> {t.ielts.bulkPasteQuestionsBtn}
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Full Test / Section Import Modal */}
      <IeltsImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        mode="load-into-builder"
        onApplyToBuilder={handleApplyImportedTest}
      />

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
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <SelectField
                label={t.ielts.bulkDefaultTypeLabel}
                value={bulkType}
                onChange={(e) => setBulkType(e.target.value)}
              >
                {Q_TYPES.filter((qt) => qt !== "FREE_WRITING" && qt !== "SPEAKING_AUDIO").map(
                  (qt) => (
                    <option key={qt} value={qt}>
                      {qTypeLabels[qt] ?? qt}
                    </option>
                  ),
                )}
              </SelectField>
            </div>
            <div>
              <TextField
                label={t.ielts.maxWordsLabel}
                type="number"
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
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-vibe-sub">
                {t.ielts.bulkQuestionsLabel}
              </label>
              <textarea
                rows={8}
                value={bulkQuestionsText}
                onChange={(e) => setBulkQuestionsText(e.target.value)}
                placeholder={"1. First statement...\n2. Second statement...\n3. Third statement..."}
                className="w-full rounded-xl border border-vibe-border bg-vibe-canvas p-3 font-mono text-xs leading-relaxed text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-secondary,#0E7490)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-vibe-sub">
                {t.ielts.bulkAnswerKeyLabel}
              </label>
              <textarea
                rows={8}
                value={bulkAnswersText}
                onChange={(e) => setBulkAnswersText(e.target.value)}
                placeholder={"1. TRUE\n2. FALSE\n3. solar panels | panels"}
                className="w-full rounded-xl border border-vibe-border bg-vibe-canvas p-3 font-mono text-xs leading-relaxed text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-secondary,#0E7490)] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
            <span className="text-xs font-semibold text-vibe-sub">
              {bulkPreview.questions.length > 0 ? (
                <span className="text-emerald-700 dark:text-emerald-400">
                  {bulkPreview.questions.length} {t.ielts.itemsUnit} · {bulkPreview.matchedAnswers}{" "}
                  {t.ielts.answersMatchedLabel}
                </span>
              ) : (
                t.ielts.bulkPasteHint
              )}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="small" onClick={() => setBulkGroupIdx(null)}>
                {t.common.cancel}
              </Button>
              <Button
                size="small"
                isDisabled={bulkPreview.questions.length === 0}
                onClick={() => applyBulkGroupQuestions("replace")}
              >
                {t.ielts.replaceGroupBtn}
              </Button>
              <Button
                size="small"
                variation="primary"
                isDisabled={bulkPreview.questions.length === 0}
                onClick={() => applyBulkGroupQuestions("append")}
              >
                {t.ielts.appendQuestionsBtn}
              </Button>
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
