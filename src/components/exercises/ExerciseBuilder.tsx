"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  Card,
  Flex,
  Heading,
  SelectField,
  SwitchField,
  Text,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import { ArrowDown, ArrowUp, Eye, Plus, Trash2, Upload, FileJson, Save, Library } from "lucide-react";
import { ModalDialog, PageHeader, StatusBadge } from "@/components/ui";
import { MaterialPickerModal, type PickedMaterial } from "./MaterialPickerModal";
import {
  AudienceSelector,
  type AudienceClassroomOption,
  type AudienceStudentOption,
} from "@/components/ui/AudienceSelector";
import { useLocale } from "@/components/providers/LocaleProvider";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { uploadFileSmart } from "@/lib/media/client-upload";
import { formatDateTime } from "@/lib/utils";
import {
  clearBuilderDraft,
  getBuilderDraftKey,
  readBuilderDraft,
  writeBuilderDraft,
} from "@/lib/builders/draft-storage";
import type { AudienceScope } from "@/lib/auth/audience-types";
import { parseCanonicalAcceptedAnswers } from "@/lib/importers/accepted-answers";
import { SAMPLE_IMPORT_CSV, SAMPLE_IMPORT_JSON } from "@/lib/importers/question-samples";

interface BuilderOption {
  key: string;
  label: string;
  _uid?: string;
}

interface BuilderQuestion {
  id?: string;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  acceptedAnswersText: string;
  maxWords: string;
  points: string;
  explanation: string;
}

interface BuilderGroup {
  id?: string;
  title: string;
  instructions: string;
  passageText: string;
  mediaFileId: string | null;
  mediaFileName: string | null;
  questions: BuilderQuestion[];
}

interface InternalOption extends BuilderOption {
  _uid: string;
}

interface InternalQuestion extends Omit<BuilderQuestion, "options"> {
  _uid: string;
  options: InternalOption[];
}

interface InternalGroup extends Omit<BuilderGroup, "questions"> {
  _uid: string;
  questions: InternalQuestion[];
}

const QUESTION_TYPES = [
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
  "FILE_UPLOAD",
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

const MANUAL_QUESTION_TYPES = new Set([
  "FREE_WRITING",
  "SPEAKING_AUDIO",
  "FILE_UPLOAD",
]);

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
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

function normalizeTfYnValue(type: string, raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (!upper) return "";
  if (type === "TRUE_FALSE_NOT_GIVEN") {
    if (upper === "T" || upper === "TRUE") return "TRUE";
    if (upper === "F" || upper === "FALSE") return "FALSE";
    if (upper === "NG" || upper === "NOT GIVEN" || upper === "NOT_GIVEN") return "NOT GIVEN";
    return "";
  }
  if (upper === "Y" || upper === "YES") return "YES";
  if (upper === "N" || upper === "NO") return "NO";
  if (upper === "NG" || upper === "NOT GIVEN" || upper === "NOT_GIVEN") return "NOT GIVEN";
  return "";
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function defaultOptions(makeUid: (prefix: string) => string): InternalOption[] {
  return [
    { key: "A", label: "", _uid: makeUid("opt") },
    { key: "B", label: "", _uid: makeUid("opt") },
    { key: "C", label: "", _uid: makeUid("opt") },
    { key: "D", label: "", _uid: makeUid("opt") },
  ];
}

function blankQuestion(makeUid: (prefix: string) => string): InternalQuestion {
  return {
    _uid: makeUid("q"),
    type: "SINGLE_CHOICE",
    prompt: "",
    options: defaultOptions(makeUid),
    acceptedAnswersText: "A",
    maxWords: "",
    points: "1",
    explanation: "",
  };
}

function hydrateInitialGroups(
  rawGroups: BuilderGroup[] | undefined,
  baseId: string,
): InternalGroup[] {
  let seq = 0;
  const makeUid = (prefix: string) => `${baseId}-${prefix}-${++seq}`;
  const source: BuilderGroup[] = rawGroups ?? [
    {
      title: "Part 1",
      instructions: "",
      passageText: "",
      mediaFileId: null,
      mediaFileName: null,
      questions: [
        {
          type: "SINGLE_CHOICE",
          prompt: "",
          options: [
            { key: "A", label: "" },
            { key: "B", label: "" },
            { key: "C", label: "" },
            { key: "D", label: "" },
          ],
          acceptedAnswersText: "A",
          maxWords: "",
          points: "1",
          explanation: "",
        },
      ],
    },
  ];
  return source.map((g) => ({
    ...g,
    _uid: makeUid("g"),
    questions: g.questions.map((q) => ({
      ...q,
      _uid: makeUid("q"),
      options: q.options.map((o) => ({ ...o, _uid: makeUid("opt") })),
    })),
  }));
}

interface ExerciseDraftPayload {
  title: string;
  description: string;
  skill: string;
  kind: "ASSIGNMENT" | "EXAM";
  level: string;
  instructions: string;
  audienceScope: AudienceScope;
  audienceClassroomId: string;
  audienceStudentId: string;
  isGraded?: boolean;
  isWorksheet: boolean;
  worksheetFileId: string | null;
  worksheetName: string | null;
  groups: BuilderGroup[];
}

export function ExerciseBuilder({
  mode,
  exerciseId,
  hasSubmissions = false,
  classrooms = [],
  students = [],
  transcriptionEnabled = true,
  driveConfig,
  initialData,
}: {
  mode: "create" | "edit";
  exerciseId?: string;
  hasSubmissions?: boolean;
  classrooms?: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
  transcriptionEnabled?: boolean;
  driveConfig?: {
    enabled: boolean;
    thresholdMb: number;
    maxUploadSizeMb: number;
  };
  initialData?: {
    title: string;
    description: string;
    skill: string;
    kind?: "ASSIGNMENT" | "EXAM";
    level: string;
    instructions: string;
    status: string;
    audienceScope?: AudienceScope;
    audienceClassroomId?: string | null;
    audienceStudentId?: string | null;
    isGraded?: boolean;
    isWorksheet: boolean;
    worksheetFileId: string | null;
    worksheetFileName?: string | null;
    groups: BuilderGroup[];
  };
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const draftKey = getBuilderDraftKey("exercise", mode === "edit" ? exerciseId : null);
  const uidPrefix = useId();
  const uidSeqRef = useRef(0);
  const makeUid = (prefix: string) => {
    uidSeqRef.current += 1;
    return `${uidPrefix}-dyn-${prefix}-${uidSeqRef.current}`;
  };

  const [title, setTitle] = useState(initialData?.title ?? "");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [skill, setSkill] = useState(initialData?.skill ?? "GRAMMAR");
  const [kind, setKind] = useState<"ASSIGNMENT" | "EXAM">(initialData?.kind ?? "ASSIGNMENT");
  const [level, setLevel] = useState(initialData?.level ?? "B2 / CEFR");
  const [instructions, setInstructions] = useState(initialData?.instructions ?? "");
  const [audienceScope, setAudienceScope] = useState<AudienceScope>(
    initialData?.audienceScope ?? "ALL",
  );
  const [audienceClassroomId, setAudienceClassroomId] = useState(
    initialData?.audienceClassroomId ?? classrooms[0]?.id ?? "",
  );
  const [audienceStudentId, setAudienceStudentId] = useState(
    initialData?.audienceStudentId ?? students[0]?.id ?? "",
  );
  const [isGraded, setIsGraded] = useState(initialData?.isGraded ?? true);
  const [isWorksheet, setIsWorksheet] = useState(initialData?.isWorksheet ?? false);
  const [worksheetFileId, setWorksheetFileId] = useState<string | null>(initialData?.worksheetFileId ?? null);
  const [worksheetName, setWorksheetName] = useState<string | null>(initialData?.worksheetFileName ?? null);
  const [groups, setGroups] = useState<InternalGroup[]>(() =>
    hydrateInitialGroups(initialData?.groups, uidPrefix),
  );

  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<"json" | "csv">("json");
  const [importText, setImportText] = useState(SAMPLE_IMPORT_JSON);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [uploadingKeys, setUploadingKeys] = useState<Set<string>>(() => new Set());
  const [autoTranscribeAudio, setAutoTranscribeAudio] = useState(true);
  const [materialPickerTarget, setMaterialPickerTarget] = useState<
    { kind: "worksheet" } | { kind: "group"; groupUid: string } | null
  >(null);
  const [dirty, setDirty] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<{
    savedAt: number;
    data: ExerciseDraftPayload;
  } | null>(null);
  const [busyMode, setBusyMode] = useState<"DRAFT" | "PUBLISHED" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const uploadControllersRef = useRef<Set<AbortController>>(new Set());

  const worksheetUploading = uploadingKeys.has("worksheet");
  const isUploading = uploadingKeys.size > 0;

  useEffect(() => {
    mountedRef.current = true;
    const controllers = uploadControllersRef.current;
    return () => {
      mountedRef.current = false;
      for (const ctrl of controllers) {
        ctrl.abort();
      }
      controllers.clear();
    };
  }, []);

  useEffect(() => {
    if (!importOpen) {
      setImportErrors([]);
    }
  }, [importOpen]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Load any saved draft after mount (SSR-safe hydration)
  useEffect(() => {
    const existing = readBuilderDraft<ExerciseDraftPayload>(draftKey);
    if (existing && Array.isArray(existing.data?.groups) && existing.data.groups.length > 0) {
      setPendingDraft(existing);
    } else {
      setPendingDraft(null);
    }
  }, [draftKey]);

  // Debounced draft autosave while dirty and not submitting
  useEffect(() => {
    if (!dirty || busyMode !== null) return;
    const timer = window.setTimeout(() => {
      const serializedGroups: BuilderGroup[] = groups.map((g) => ({
        id: g.id,
        title: g.title,
        instructions: g.instructions,
        passageText: g.passageText,
        mediaFileId: g.mediaFileId,
        mediaFileName: g.mediaFileName,
        questions: g.questions.map((q) => ({
          id: q.id,
          type: q.type,
          prompt: q.prompt,
          options: q.options.map((o) => ({ key: o.key, label: o.label })),
          acceptedAnswersText: q.acceptedAnswersText,
          maxWords: q.maxWords,
          points: q.points,
          explanation: q.explanation,
        })),
      }));
      writeBuilderDraft<ExerciseDraftPayload>(draftKey, {
        title,
        description,
        skill,
        kind,
        level,
        instructions,
        audienceScope,
        audienceClassroomId,
        audienceStudentId,
        isGraded,
        isWorksheet,
        worksheetFileId,
        worksheetName,
        groups: serializedGroups,
      });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    dirty,
    busyMode,
    draftKey,
    title,
    description,
    skill,
    kind,
    level,
    instructions,
    audienceScope,
    audienceClassroomId,
    audienceStudentId,
    isGraded,
    isWorksheet,
    worksheetFileId,
    worksheetName,
    groups,
  ]);

  function handleRestoreDraft() {
    if (!pendingDraft) return;
    const d = pendingDraft.data;
    setTitle(d.title ?? "");
    setDescription(d.description ?? "");
    if (typeof d.skill === "string") setSkill(d.skill);
    if (d.kind === "EXAM" || d.kind === "ASSIGNMENT") setKind(d.kind);
    if (typeof d.level === "string") setLevel(d.level);
    setInstructions(d.instructions ?? "");
    if (d.audienceScope) setAudienceScope(d.audienceScope);
    if (typeof d.audienceClassroomId === "string") setAudienceClassroomId(d.audienceClassroomId);
    if (typeof d.audienceStudentId === "string") setAudienceStudentId(d.audienceStudentId);
    if (typeof d.isGraded === "boolean") setIsGraded(d.isGraded);
    setIsWorksheet(Boolean(d.isWorksheet));
    setWorksheetFileId(d.worksheetFileId ?? null);
    setWorksheetName(d.worksheetName ?? null);
    if (Array.isArray(d.groups) && d.groups.length > 0) {
      setGroups(
        d.groups.map((g) => ({
          ...g,
          _uid: makeUid("g"),
          questions: g.questions.map((q) => ({
            ...q,
            _uid: makeUid("q"),
            options: (q.options ?? []).map((o) => ({ ...o, _uid: makeUid("opt") })),
          })),
        })),
      );
    }
    setDirty(true);
    setError(null);
    setPendingDraft(null);
  }

  function handleDiscardDraft() {
    clearBuilderDraft(draftKey);
    setPendingDraft(null);
  }

  const skillLabels: Record<string, string> = {
    GRAMMAR: t.exercises.skillGrammar,
    VOCABULARY: t.exercises.skillVocabulary,
    READING: t.ielts.skillReading,
    LISTENING: t.ielts.skillListening,
    WRITING: t.ielts.skillWriting,
    SPEAKING: t.ielts.skillSpeaking,
    MIXED: t.exercises.skillMixed,
  };

  const questionTypeLabels: Record<string, string> = {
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
    FILE_UPLOAD: t.exercises.qTypeFileUpload,
  };

  async function uploadAsset(
    file: File,
    category: "DOCUMENT" | "AUDIO" | "IMAGE",
    signal?: AbortSignal,
  ) {
    const uploaded = await uploadFileSmart({
      file,
      category,
      optimizeMedia: category === "IMAGE",
      autoTranscribe: category === "AUDIO" ? autoTranscribeAudio : undefined,
      driveConfig: category === "DOCUMENT" ? driveConfig : undefined,
      signal,
    });
    return uploaded.file as { id: string; originalName: string };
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

  function handleSelectMaterial(mat: PickedMaterial) {
    if (!materialPickerTarget) return;
    if (materialPickerTarget.kind === "worksheet") {
      setWorksheetFileId(mat.fileAssetId);
      setWorksheetName(mat.fileName);
      setIsWorksheet(true);
      setDirty(true);
      return;
    }
    const targetUid = materialPickerTarget.groupUid;
    setGroups((prev) =>
      prev.map((g) =>
        g._uid === targetUid
          ? { ...g, mediaFileId: mat.fileAssetId, mediaFileName: mat.fileName }
          : g,
      ),
    );
    setDirty(true);
  }

  async function handleWorksheetUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    const controller = new AbortController();
    uploadControllersRef.current.add(controller);
    addUploadingKey("worksheet");
    try {
      const uploaded = await uploadAsset(file, "DOCUMENT", controller.signal);
      if (controller.signal.aborted || !mountedRef.current) return;
      setWorksheetFileId(uploaded.id);
      setWorksheetName(uploaded.originalName);
      setIsWorksheet(true);
      setDirty(true);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || !mountedRef.current) return;
      setError(err instanceof Error ? err.message : t.ielts.uploadFailed);
    } finally {
      uploadControllersRef.current.delete(controller);
      if (mountedRef.current) removeUploadingKey("worksheet");
    }
  }

  async function handleGroupMediaUpload(groupUid: string, file: File | undefined) {
    if (!file) return;
    setError(null);
    const controller = new AbortController();
    uploadControllersRef.current.add(controller);
    addUploadingKey(groupUid);
    try {
      const category = file.type.startsWith("audio/")
        ? "AUDIO"
        : file.type.startsWith("image/")
          ? "IMAGE"
          : "DOCUMENT";
      const uploaded = await uploadAsset(file, category, controller.signal);
      if (controller.signal.aborted || !mountedRef.current) return;
      setGroups((prev) =>
        prev.map((g) =>
          g._uid === groupUid
            ? { ...g, mediaFileId: uploaded.id, mediaFileName: uploaded.originalName }
            : g,
        ),
      );
      setDirty(true);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || !mountedRef.current) return;
      setError(err instanceof Error ? err.message : t.ielts.uploadFailed);
    } finally {
      uploadControllersRef.current.delete(controller);
      if (mountedRef.current) removeUploadingKey(groupUid);
    }
  }

  function handleSwitchImportFormat(next: "json" | "csv") {
    setImportFormat(next);
    setImportText((prev) => {
      const trimmed = prev.trim();
      if (
        !trimmed ||
        trimmed === SAMPLE_IMPORT_JSON.trim() ||
        trimmed === SAMPLE_IMPORT_CSV.trim()
      ) {
        return next === "json" ? SAMPLE_IMPORT_JSON : SAMPLE_IMPORT_CSV;
      }
      return prev;
    });
    setImportErrors([]);
  }

  async function handleRunImport() {
    if (importBusy) return;
    setImportErrors([]);
    setImportBusy(true);
    try {
      const res = await fetch("/api/exercises/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: importFormat, content: importText, locale }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setImportErrors([data.error ?? t.ielts.importParseError]);
        return;
      }
      if (data.errors?.length) {
        setImportErrors(data.errors);
        return;
      }
      if (!Array.isArray(data.groups) || data.groups.length === 0) {
        setImportErrors([t.ielts.importParseError]);
        return;
      }
      const mapped: InternalGroup[] = data.groups.map((g: {
        title: string;
        passageText: string | null;
        questions: Array<{
          type: string;
          prompt: string;
          options: Array<{ key: string; label: string }>;
          acceptedAnswers: string[];
          maxWords: number | null;
          points: number;
          explanation: string | null;
        }>;
      }) => ({
        _uid: makeUid("g"),
        title: g.title,
        instructions: "",
        passageText: g.passageText ?? "",
        mediaFileId: null,
        mediaFileName: null,
        questions: g.questions.map((q) => ({
          _uid: makeUid("q"),
          type: q.type,
          prompt: q.prompt,
          options: (q.options ?? []).map((o) => ({ ...o, _uid: makeUid("opt") })),
          acceptedAnswersText: (q.acceptedAnswers ?? []).join("|"),
          maxWords: q.maxWords ? String(q.maxWords) : "",
          points: String(q.points ?? 1),
          explanation: q.explanation ?? "",
        })),
      }));
      setGroups((prev) => {
        const isUntouchedDefault =
          prev.length === 1 &&
          !prev[0].id &&
          !prev[0].instructions.trim() &&
          !prev[0].passageText.trim() &&
          !prev[0].mediaFileId &&
          prev[0].questions.length === 1 &&
          !prev[0].questions[0].id &&
          !prev[0].questions[0].prompt.trim() &&
          prev[0].questions[0].options.every((o) => !o.label.trim());
        return isUntouchedDefault ? mapped : [...prev, ...mapped];
      });
      setDirty(true);
      setImportOpen(false);
    } catch {
      setImportErrors([t.ielts.importParseError]);
    } finally {
      setImportBusy(false);
    }
  }

  async function handleSave(targetStatus: "DRAFT" | "PUBLISHED") {
    if (busyMode !== null || isUploading) return;
    setError(null);
    if (!title.trim()) {
      setError(t.exercises.enterTitleError);
      return;
    }
    if (title.trim().length < 3) {
      setError(
        locale === "vi"
          ? `${t.exercises.exerciseTitleLabel}: tối thiểu 3 ${t.ielts.charsUnit}.`
          : `${t.exercises.exerciseTitleLabel}: at least 3 ${t.ielts.charsUnit}.`,
      );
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
    for (const g of groups) {
      for (const q of g.questions) {
        if (!q.prompt.trim()) {
          setError(t.exercises.promptRequiredError);
          return;
        }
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
    setBusyMode(targetStatus);
    try {
      let runningNumber = 1;
      const payload = {
        title: title.trim(),
        description,
        skill,
        kind,
        level,
        instructions,
        status: targetStatus,
        audienceScope,
        audienceClassroomId: audienceScope === "CLASSROOM" ? audienceClassroomId || null : null,
        audienceStudentId: audienceScope === "DIRECT_STUDENT" ? audienceStudentId || null : null,
        isGraded,
        isWorksheet,
        worksheetFileId: isWorksheet ? worksheetFileId : null,
        groups: groups.map((g) => ({
          ...(g.id ? { id: g.id } : {}),
          title: g.title,
          instructions: g.instructions,
          passageText: g.passageText.trim() || null,
          mediaFileId: g.mediaFileId,
          questions: g.questions.map((q) => {
            const qNum = runningNumber++;
            const parsedMaxWords =
              TEXT_COMPLETION_TYPES.has(q.type) && q.maxWords.trim()
                ? Math.min(10, Math.max(1, Math.round(Number(q.maxWords))))
                : null;
            return {
              ...(q.id ? { id: q.id } : {}),
              questionNumber: qNum,
              type: q.type,
              prompt: q.prompt.trim(),
              options:
                EDITABLE_OPTION_TYPES.has(q.type) ||
                q.type === "TRUE_FALSE_NOT_GIVEN" ||
                q.type === "YES_NO_NOT_GIVEN"
                  ? q.type === "TRUE_FALSE_NOT_GIVEN"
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
                      : q.options
                          .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
                          .filter((o) => o.key && o.label)
                  : [],
              acceptedAnswers: MANUAL_QUESTION_TYPES.has(q.type)
                ? []
                : parseCanonicalAcceptedAnswers(q.type, q.acceptedAnswersText, q.options),
              maxWords: Number.isFinite(parsedMaxWords) ? parsedMaxWords : null,
              points: isGraded ? Math.min(100, Math.max(0.5, Number(q.points) || 1)) : 0,
              explanation: q.explanation.trim() || null,
            };
          }),
        })),
      };

      const url = mode === "edit" && exerciseId ? `/api/exercises/${exerciseId}` : "/api/exercises";
      const method = mode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? t.exercises.saveError);
        return;
      }
      clearBuilderDraft(draftKey);
      setPendingDraft(null);
      setDirty(false);
      router.push("/exercises");
      router.refresh();
    } catch {
      setError(t.exercises.saveError);
    } finally {
      setBusyMode(null);
    }
  }

  const groupStartNums = useMemo(() => {
    const starts: number[] = [];
    let running = 0;
    for (const g of groups) {
      starts.push(running);
      running += g.questions.length;
    }
    return starts;
  }, [groups]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.exercises.builderEyebrow}
        title={mode === "edit" ? t.exercises.editExerciseTitle : t.exercises.createExerciseTitle}
        subtitle={t.exercises.builderSubtitle}
        actions={
          <>
            {dirty && (
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
                {t.ielts.unsavedChangesBadge}
              </span>
            )}
            {mode === "edit" && initialData?.status && <StatusBadge status={initialData.status} />}
            {mode === "edit" && exerciseId && (
              <Link href={`/exercises/${exerciseId}/preview`} className="vibe-btn-secondary">
                <Eye className="h-4 w-4" />
                {t.exercises.previewAsStudentBtn}
              </Link>
            )}
            <Button isDisabled={busyMode !== null} onClick={() => setImportOpen(true)}>
              <FileJson className="mr-1.5 h-4 w-4" />
              {t.exercises.importQuestions}
            </Button>
            <Button
              isLoading={busyMode === "DRAFT"}
              isDisabled={(busyMode !== null && busyMode !== "DRAFT") || isUploading}
              onClick={() => handleSave("DRAFT")}
            >
              <Save className="mr-1.5 h-4 w-4" />
              {t.exercises.saveDraftBtn}
            </Button>
            <Button
              variation="primary"
              isLoading={busyMode === "PUBLISHED"}
              isDisabled={(busyMode !== null && busyMode !== "PUBLISHED") || isUploading}
              onClick={() => handleSave("PUBLISHED")}
            >
              <Save className="mr-1.5 h-4 w-4" />
              {t.exercises.saveAndPublishBtn}
            </Button>
          </>
        }
      />

      {hasSubmissions && <Alert variation="info">{t.exercises.hasSubmissionsWarning}</Alert>}
      {error && <Alert variation="error">{error}</Alert>}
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

      <Card variation="outlined" padding="1.25rem">
        <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <TextField
            label={t.exercises.exerciseTitleLabel}
            required
            placeholder={t.exercises.exerciseTitlePh}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
          />
          <div className="grid items-end gap-3 sm:grid-cols-3 [&>*]:min-w-0">
            <SelectField
              label={t.exercises.kindLabel}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as "ASSIGNMENT" | "EXAM");
                setDirty(true);
              }}
            >
              <option value="ASSIGNMENT">{t.exercises.kindAssignment}</option>
              <option value="EXAM">{t.exercises.kindExam}</option>
            </SelectField>
            <SelectField
              label={t.exercises.skillFocus}
              value={skill}
              onChange={(e) => {
                setSkill(e.target.value);
                setDirty(true);
              }}
            >
              {["GRAMMAR", "VOCABULARY", "READING", "LISTENING", "WRITING", "SPEAKING", "MIXED"].map((s) => (
                <option key={s} value={s}>
                  {skillLabels[s] ?? s}
                </option>
              ))}
            </SelectField>
            <TextField
              label={t.exercises.levelLabel}
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                setDirty(true);
              }}
            />
          </div>
          <TextAreaField
            label={t.classrooms.descriptionField}
            rows={2}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setDirty(true);
            }}
          />
          <TextAreaField
            label={t.exercises.studentInstructions}
            rows={2}
            value={instructions}
            onChange={(e) => {
              setInstructions(e.target.value);
              setDirty(true);
            }}
          />
        </div>

        <div className="mt-4">
          <AudienceSelector
            scope={audienceScope}
            classroomId={audienceClassroomId}
            studentId={audienceStudentId}
            classrooms={classrooms}
            students={students}
            onScopeChange={(v) => {
              setAudienceScope(v);
              setDirty(true);
            }}
            onClassroomChange={(v) => {
              setAudienceClassroomId(v);
              setDirty(true);
            }}
            onStudentChange={(v) => {
              setAudienceStudentId(v);
              setDirty(true);
            }}
          />
        </div>

        <div className="mt-4 rounded-lg border border-vibe-border bg-vibe-canvas p-4">
          <SwitchField
            label={t.exercises.ungradedSwitchLabel}
            isChecked={!isGraded}
            onChange={(e) => {
              setIsGraded(!e.target.checked);
              setDirty(true);
            }}
          />
          <p className="mt-1.5 text-xs text-vibe-sub">{t.exercises.ungradedSwitchHint}</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-vibe-border bg-vibe-canvas p-4">
          <SwitchField
            label={t.exercises.includeWorksheet}
            isChecked={isWorksheet}
            onChange={(e) => {
              const checked = e.target.checked;
              setIsWorksheet(checked);
              if (!checked) {
                setWorksheetFileId(null);
                setWorksheetName(null);
              }
              setDirty(true);
            }}
          />
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <label className="vibe-btn-secondary vibe-btn-sm max-w-full min-w-0 cursor-pointer">
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[210px] truncate sm:max-w-xs">
                {worksheetUploading
                  ? t.exercises.uploadingLabel
                  : worksheetName
                    ? `${t.exercises.worksheetAttached}: ${worksheetName}`
                    : worksheetFileId
                      ? t.exercises.replaceWorksheet
                      : t.exercises.uploadWorksheet}
              </span>
              <input
                type="file"
                disabled={worksheetUploading}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  void handleWorksheetUpload(f);
                }}
              />
            </label>
            <button
              type="button"
              disabled={worksheetUploading}
              onClick={() => setMaterialPickerTarget({ kind: "worksheet" })}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <Library className="h-3.5 w-3.5 shrink-0" />
              {t.exercises.pickFromMaterialsBtn}
            </button>
            {worksheetFileId && (
              <button
                type="button"
                onClick={() => {
                  setWorksheetFileId(null);
                  setWorksheetName(null);
                  setDirty(true);
                }}
                className="vibe-btn-danger vibe-btn-sm"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.common.delete}
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Question Groups */}
      <div className="space-y-5">
        {transcriptionEnabled && (
          <div className="flex justify-end">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-vibe-sub transition hover:text-vibe-ink">
              <input
                type="checkbox"
                checked={autoTranscribeAudio}
                onChange={(e) => setAutoTranscribeAudio(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-vibe-border accent-[var(--vibe-primary)]"
              />
              <span>{t.exercises.autoTranscribeAudioLabel}</span>
            </label>
          </div>
        )}
        {groups.map((group, gi) => {
          const groupStartNum = groupStartNums[gi] ?? 0;
          const isGroupUploading = uploadingKeys.has(group._uid);
          return (
          <Card key={group._uid} variation="outlined" padding="1.25rem">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-vibe-border pb-3">
              <Heading level={5} className="font-bold">
                {t.exercises.groupHeading} {gi + 1}: {group.title || t.exercises.untitledSection}
              </Heading>
              <div className="flex max-w-full flex-wrap items-center gap-1.5">
                <label className="vibe-btn-secondary vibe-btn-sm max-w-full min-w-0 cursor-pointer">
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[180px] truncate sm:max-w-xs">
                    {isGroupUploading
                      ? t.exercises.uploadingLabel
                      : group.mediaFileName ?? t.exercises.attachMedia}
                  </span>
                  <input
                    type="file"
                    disabled={isGroupUploading}
                    accept="audio/*,image/*,.pdf,.docx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      void handleGroupMediaUpload(group._uid, f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={isGroupUploading}
                  onClick={() =>
                    setMaterialPickerTarget({ kind: "group", groupUid: group._uid })
                  }
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <Library className="h-3.5 w-3.5 shrink-0" />
                  {t.exercises.pickFromMaterialsBtn}
                </button>
                {group.mediaFileId && (
                  <button
                    type="button"
                    onClick={() => {
                      setGroups((prev) =>
                        prev.map((g, i) =>
                          i === gi ? { ...g, mediaFileId: null, mediaFileName: null } : g,
                        ),
                      );
                      setDirty(true);
                    }}
                    title={t.exercises.removeFileLabel}
                    aria-label={t.exercises.removeFileLabel}
                    className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                {groups.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={gi === 0}
                      onClick={() => {
                        setGroups((prev) => moveItem(prev, gi, gi - 1));
                        setDirty(true);
                      }}
                      title={t.ielts.moveUpLabel}
                      aria-label={t.ielts.moveUpLabel}
                      className="vibe-icon-btn vibe-icon-btn-sm"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={gi === groups.length - 1}
                      onClick={() => {
                        setGroups((prev) => moveItem(prev, gi, gi + 1));
                        setDirty(true);
                      }}
                      title={t.ielts.moveDownLabel}
                      aria-label={t.ielts.moveDownLabel}
                      className="vibe-icon-btn vibe-icon-btn-sm"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGroups((prev) => prev.filter((_, i) => i !== gi));
                        setDirty(true);
                      }}
                      title={t.common.delete}
                      aria-label={`${t.common.delete} ${t.exercises.groupHeading} ${gi + 1}`}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
              <div>
                <TextField
                  label={t.exercises.sectionTitle}
                  value={group.title}
                  onChange={(e) => {
                    setGroups((prev) =>
                      prev.map((g, i) => (i === gi ? { ...g, title: e.target.value } : g)),
                    );
                    setDirty(true);
                  }}
                />
                {locale === "vi" && /^Part\s+\d+$/i.test(group.title.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      const localizedTitle = `${t.exercises.vietnameseGroupPrefix} ${gi + 1}`;
                      setGroups((prev) =>
                        prev.map((g, i) => (i === gi ? { ...g, title: localizedTitle } : g)),
                      );
                      setDirty(true);
                    }}
                    className="vibe-link mt-1 text-[11px]"
                  >
                    {t.exercises.useVietnamesePrefixBtn.replace("{n}", String(gi + 1))}
                  </button>
                )}
              </div>
              <TextField
                label={t.exercises.sectionInstructions}
                value={group.instructions}
                onChange={(e) => {
                  setGroups((prev) =>
                    prev.map((g, i) => (i === gi ? { ...g, instructions: e.target.value } : g)),
                  );
                  setDirty(true);
                }}
              />
            </div>
            <div className="mt-3">
              <TextAreaField
                label={t.exercises.passageOptional}
                rows={3}
                placeholder={t.exercises.passagePh}
                value={group.passageText}
                onChange={(e) => {
                  setGroups((prev) =>
                    prev.map((g, i) => (i === gi ? { ...g, passageText: e.target.value } : g)),
                  );
                  setDirty(true);
                }}
              />
            </div>

            <div className="mt-5 space-y-4">
              {group.questions.map((q, qi) => (
                <div key={q._uid} className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-tabular text-xs font-bold text-vibe-brand">
                      {t.exercises.questionLabel} {groupStartNum + qi + 1}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label={t.exercises.questionTypeAria.replace(
                          "{num}",
                          String(groupStartNum + qi + 1),
                        )}
                        className="vibe-select vibe-select-sm w-auto max-w-full font-semibold"
                        value={q.type}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setGroups((prev) =>
                            prev.map((g, i) =>
                              i === gi
                                ? {
                                    ...g,
                                    questions: g.questions.map((qq, j) => {
                                      if (j !== qi) return qq;
                                      let nextAccepted = qq.acceptedAnswersText;
                                      if (MANUAL_QUESTION_TYPES.has(nextType)) {
                                        nextAccepted = "";
                                      } else if (nextType === "TRUE_FALSE_NOT_GIVEN") {
                                        if (!["TRUE", "FALSE", "NOT GIVEN"].includes(nextAccepted.trim().toUpperCase())) {
                                          nextAccepted = "TRUE";
                                        }
                                      } else if (nextType === "YES_NO_NOT_GIVEN") {
                                        if (!["YES", "NO", "NOT GIVEN"].includes(nextAccepted.trim().toUpperCase())) {
                                          nextAccepted = "YES";
                                        }
                                      }
                                      return {
                                        ...qq,
                                        type: nextType,
                                        acceptedAnswersText: nextAccepted,
                                        maxWords: TEXT_COMPLETION_TYPES.has(nextType) ? qq.maxWords : "",
                                        options:
                                          EDITABLE_OPTION_TYPES.has(nextType) &&
                                          qq.options.length === 0
                                            ? defaultOptions(makeUid)
                                            : qq.options,
                                      };
                                    }),
                                  }
                                : g,
                            ),
                          );
                          setDirty(true);
                        }}
                      >
                        {QUESTION_TYPES.map((qt) => (
                          <option key={qt} value={qt}>
                            {questionTypeLabels[qt] ?? qt.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                      {group.questions.length > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={qi === 0}
                            onClick={() => {
                              setGroups((prev) =>
                                prev.map((g, i) =>
                                  i === gi ? { ...g, questions: moveItem(g.questions, qi, qi - 1) } : g,
                                ),
                              );
                              setDirty(true);
                            }}
                            title={t.ielts.moveUpLabel}
                            aria-label={t.ielts.moveUpLabel}
                            className="vibe-icon-btn vibe-icon-btn-sm"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={qi === group.questions.length - 1}
                            onClick={() => {
                              setGroups((prev) =>
                                prev.map((g, i) =>
                                  i === gi ? { ...g, questions: moveItem(g.questions, qi, qi + 1) } : g,
                                ),
                              );
                              setDirty(true);
                            }}
                            title={t.ielts.moveDownLabel}
                            aria-label={t.ielts.moveDownLabel}
                            className="vibe-icon-btn vibe-icon-btn-sm"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setGroups((prev) =>
                                prev.map((g, i) =>
                                  i === gi
                                    ? { ...g, questions: g.questions.filter((_, j) => j !== qi) }
                                    : g,
                                ),
                              );
                              setDirty(true);
                            }}
                            title={t.common.delete}
                            aria-label={t.common.delete}
                            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <TextAreaField
                    label={t.exercises.promptLabel}
                    rows={2}
                    placeholder={t.exercises.promptPh}
                    value={q.prompt}
                    onChange={(e) => {
                      setGroups((prev) =>
                        prev.map((g, i) =>
                          i === gi
                            ? {
                                ...g,
                                questions: g.questions.map((qq, j) =>
                                  j === qi ? { ...qq, prompt: e.target.value } : qq,
                                ),
                              }
                            : g,
                        ),
                      );
                      setDirty(true);
                    }}
                  />

                  {EDITABLE_OPTION_TYPES.has(q.type) && (
                    <div className="mt-3 space-y-2">
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt, oi) => (
                          <div key={opt._uid} className="flex min-w-0 items-center gap-2">
                            <input
                              type="text"
                              className="vibe-input vibe-input-sm w-12 shrink-0 text-center font-mono font-bold"
                              value={opt.key}
                              aria-label={t.exercises.optionKeyAria.replace("{num}", String(oi + 1))}
                              onChange={(e) => {
                                setGroups((prev) =>
                                  prev.map((g, i) =>
                                    i === gi
                                      ? {
                                          ...g,
                                          questions: g.questions.map((qq, j) =>
                                            j === qi
                                              ? {
                                                  ...qq,
                                                  options: qq.options.map((o, k) =>
                                                    k === oi ? { ...o, key: e.target.value } : o,
                                                  ),
                                                }
                                              : qq,
                                          ),
                                        }
                                      : g,
                                  ),
                                );
                                setDirty(true);
                              }}
                            />
                            <input
                              type="text"
                              className="vibe-input vibe-input-sm flex-1"
                              placeholder={`${t.exercises.optionPrefix} ${opt.key}`}
                              aria-label={`${t.exercises.optionPrefix} ${opt.key || oi + 1}`}
                              value={opt.label}
                              onChange={(e) => {
                                setGroups((prev) =>
                                  prev.map((g, i) =>
                                    i === gi
                                      ? {
                                          ...g,
                                          questions: g.questions.map((qq, j) =>
                                            j === qi
                                              ? {
                                                  ...qq,
                                                  options: qq.options.map((o, k) =>
                                                    k === oi ? { ...o, label: e.target.value } : o,
                                                  ),
                                                }
                                              : qq,
                                          ),
                                        }
                                      : g,
                                  ),
                                );
                                setDirty(true);
                              }}
                            />
                            {q.options.length > 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setGroups((prev) =>
                                    prev.map((g, i) =>
                                      i === gi
                                        ? {
                                            ...g,
                                            questions: g.questions.map((qq, j) =>
                                              j === qi
                                                ? {
                                                    ...qq,
                                                    options: qq.options.filter((_, k) => k !== oi),
                                                  }
                                                : qq,
                                            ),
                                          }
                                        : g,
                                    ),
                                  );
                                  setDirty(true);
                                }}
                                title={t.common.delete}
                                aria-label={t.common.delete}
                                className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setGroups((prev) =>
                            prev.map((g, i) =>
                              i === gi
                                ? {
                                    ...g,
                                    questions: g.questions.map((qq, j) => {
                                      if (j !== qi) return qq;
                                      const nextKey = getNextOptionKey(qq.options);
                                      return {
                                        ...qq,
                                        options: [
                                          ...qq.options,
                                          { key: nextKey, label: "", _uid: makeUid("opt") },
                                        ],
                                      };
                                    }),
                                  }
                                : g,
                            ),
                          );
                          setDirty(true);
                        }}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        <Plus className="h-3.5 w-3.5" /> {t.exercises.addOptionBtn}
                      </button>
                    </div>
                  )}

                  <div className="mt-3 grid items-end gap-3 sm:grid-cols-3 [&>*]:min-w-0">
                    {!MANUAL_QUESTION_TYPES.has(q.type) && (
                      <div>
                        {q.type === "TRUE_FALSE_NOT_GIVEN" || q.type === "YES_NO_NOT_GIVEN" ? (
                          <SelectField
                            label={t.ielts.answerKeySingleLabel}
                            value={normalizeTfYnValue(q.type, q.acceptedAnswersText)}
                            onChange={(e) => {
                              setGroups((prev) =>
                                prev.map((g, i) =>
                                  i === gi
                                    ? {
                                        ...g,
                                        questions: g.questions.map((qq, j) =>
                                          j === qi
                                            ? { ...qq, acceptedAnswersText: e.target.value }
                                            : qq,
                                        ),
                                      }
                                    : g,
                                ),
                              );
                              setDirty(true);
                            }}
                          >
                            <option value="">—</option>
                            {(q.type === "TRUE_FALSE_NOT_GIVEN"
                              ? ["TRUE", "FALSE", "NOT GIVEN"]
                              : ["YES", "NO", "NOT GIVEN"]
                            ).map((choice) => (
                              <option key={choice} value={choice}>
                                {choice}
                              </option>
                            ))}
                          </SelectField>
                        ) : (
                          <>
                            <TextField
                              label={t.exercises.acceptedAnswersLabel}
                              placeholder={t.exercises.acceptedAnswersPh}
                              value={q.acceptedAnswersText}
                              onChange={(e) => {
                                setGroups((prev) =>
                                  prev.map((g, i) =>
                                    i === gi
                                      ? {
                                          ...g,
                                          questions: g.questions.map((qq, j) =>
                                            j === qi
                                              ? { ...qq, acceptedAnswersText: e.target.value }
                                              : qq,
                                          ),
                                        }
                                      : g,
                                  ),
                                );
                                setDirty(true);
                              }}
                            />
                            {q.type === "MULTIPLE_CHOICE" && (
                              <p className="mt-1 text-[11px] text-vibe-dim">{t.exercises.multiChoiceAndHint}</p>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    {TEXT_COMPLETION_TYPES.has(q.type) && (
                      <TextField
                        label={t.exercises.maxWordsOptional}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={10}
                        value={q.maxWords}
                        onChange={(e) => {
                          setGroups((prev) =>
                            prev.map((g, i) =>
                              i === gi
                                ? {
                                    ...g,
                                    questions: g.questions.map((qq, j) =>
                                      j === qi ? { ...qq, maxWords: e.target.value } : qq,
                                    ),
                                  }
                                : g,
                            ),
                          );
                          setDirty(true);
                        }}
                      />
                    )}
                    {isGraded && (
                      <TextField
                        label={t.exercises.pointsLabel}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={100}
                        value={q.points}
                        onChange={(e) => {
                          setGroups((prev) =>
                            prev.map((g, i) =>
                              i === gi
                                ? {
                                    ...g,
                                    questions: g.questions.map((qq, j) =>
                                      j === qi ? { ...qq, points: e.target.value } : qq,
                                    ),
                                  }
                                : g,
                            ),
                          );
                          setDirty(true);
                        }}
                      />
                    )}
                  </div>
                  <div className="mt-3">
                    <TextField
                      label={t.exercises.explanationOptional}
                      placeholder={t.exercises.explanationPh}
                      value={q.explanation}
                      onChange={(e) => {
                        setGroups((prev) =>
                          prev.map((g, i) =>
                            i === gi
                              ? {
                                  ...g,
                                  questions: g.questions.map((qq, j) =>
                                    j === qi ? { ...qq, explanation: e.target.value } : qq,
                                  ),
                                }
                              : g,
                          ),
                        );
                        setDirty(true);
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4">
              <Button
                size="small"
                onClick={() => {
                  setGroups((prev) =>
                    prev.map((g, i) =>
                      i === gi ? { ...g, questions: [...g.questions, blankQuestion(makeUid)] } : g,
                    ),
                  );
                  setDirty(true);
                }}
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {t.exercises.addQuestion}
              </Button>
            </div>
          </Card>
          );
        })}

        <Button
          onClick={() => {
            setGroups((prev) => {
              const hasViTitle = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
                title,
              );
              const usesViPrefix =
                hasViTitle ||
                prev.some((g) => g.title.trim().startsWith(`${t.exercises.vietnameseGroupPrefix} `));
              const prefix = usesViPrefix ? t.exercises.vietnameseGroupPrefix : "Part";
              return [
                ...prev,
                {
                  _uid: makeUid("g"),
                  title: `${prefix} ${prev.length + 1}`,
                  instructions: "",
                  passageText: "",
                  mediaFileId: null,
                  mediaFileName: null,
                  questions: [blankQuestion(makeUid)],
                },
              ];
            });
            setDirty(true);
          }}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          {t.exercises.addGroup}
        </Button>
      </div>

      <ModalDialog
        open={importOpen}
        onClose={() => !importBusy && setImportOpen(false)}
        title={t.exercises.importModalTitle}
        subtitle={t.exercises.importModalSub}
        wide
      >
        <Flex direction="column" gap="1rem">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="vibe-segmented"
              role="tablist"
              aria-label={t.exercises.importModalTitle}
              onKeyDown={(e) =>
                handleTabListKeyDown(e, ["json", "csv"] as const, importFormat, (next) => {
                  handleSwitchImportFormat(next);
                })
              }
            >
              <button
                type="button"
                role="tab"
                aria-selected={importFormat === "json"}
                tabIndex={importFormat === "json" ? 0 : -1}
                onClick={() => handleSwitchImportFormat("json")}
                className={`vibe-segmented-btn ${
                  importFormat === "json" ? "vibe-segmented-btn-active" : ""
                }`}
              >
                JSON
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={importFormat === "csv"}
                tabIndex={importFormat === "csv" ? 0 : -1}
                onClick={() => handleSwitchImportFormat("csv")}
                className={`vibe-segmented-btn ${
                  importFormat === "csv" ? "vibe-segmented-btn-active" : ""
                }`}
              >
                CSV
              </button>
            </div>
          </div>
          {importErrors.length > 0 && (
            <Alert variation="error">
              <div className="space-y-1 text-xs">
                {importErrors.map((er, idx) => (
                  <div key={idx}>{er}</div>
                ))}
              </div>
            </Alert>
          )}
          <TextAreaField
            label={t.exercises.importPayload}
            rows={12}
            className="font-mono text-xs"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
            <Text fontSize="0.78rem" variation="tertiary">
              {t.exercises.importAutoCheck}
            </Text>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" isDisabled={importBusy} onClick={() => setImportOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="button" variation="primary" isLoading={importBusy} onClick={handleRunImport}>
                {t.exercises.validateAppend}
              </Button>
            </div>
          </div>
        </Flex>
      </ModalDialog>

      <MaterialPickerModal
        open={Boolean(materialPickerTarget)}
        onClose={() => setMaterialPickerTarget(null)}
        onSelect={handleSelectMaterial}
        allowedKinds={
          materialPickerTarget?.kind === "worksheet"
            ? ["DOCUMENT", "IMAGE"]
            : ["DOCUMENT", "AUDIO", "VIDEO", "IMAGE"]
        }
        selectedFileAssetId={
          materialPickerTarget?.kind === "worksheet"
            ? worksheetFileId
            : materialPickerTarget?.kind === "group"
              ? (groups.find((g) => g._uid === materialPickerTarget.groupUid)?.mediaFileId ?? null)
              : null
        }
      />
    </div>
  );
}
