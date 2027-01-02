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
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Eye,
  FileJson,
  Library,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { ModalDialog, PageHeader, StatusBadge } from "@/components/ui";
import { MarkdownEditorField } from "@/components/ui/MarkdownEditorField";
import { stripMarkdownInline } from "@/lib/markdown/parse-markdown";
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
import {
  normalizeTfYnKey,
  parseSelectedOptionKeys,
  toggleMultiChoiceKey,
} from "@/lib/ielts/answer-key-ui";
import {
  EDITABLE_OPTION_TYPES,
  IELTS_BUILDER_LIMITS,
  MATCHING_OPTION_TYPES,
  OPTIONAL_WORD_BANK_TYPES,
  TEXT_COMPLETION_TYPES,
  getNextOptionKey,
  hasEditableOptionBank,
  isFixedVerdictOptionSet,
  pruneAnswerOnOptionDelete,
  sanitizeAnswersForType,
  syncAnswersOnOptionKeyRename,
} from "@/lib/ielts/builder-readiness";
import {
  formatOptionDisplayLabel,
  groupQuestionBlocks,
  isKeyOnlyOptionBank,
} from "@/lib/ielts/question-interaction";
import { parseOptionBankText } from "@/lib/ielts/test-importer";
import {
  QuestionTypeOptGroups,
  SharedOptionBankPanel,
  getBuilderInteractionBadgeLabel,
} from "@/components/ielts/builder/SharedOptionBankPanel";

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

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function defaultOptions(
  makeUid: (prefix: string) => string,
  type?: string,
): InternalOption[] {
  const keys = type === "MATCHING_HEADINGS" ? ["i", "ii", "iii", "iv"] : ["A", "B", "C", "D"];
  return keys.map((key) => ({ key, label: "", _uid: makeUid("opt") }));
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
  const [detachedBankUids, setDetachedBankUids] = useState<Set<string>>(() => new Set());
  const [pasteOpenQid, setPasteOpenQid] = useState<string | null>(null);
  const [pasteOptionsText, setPasteOptionsText] = useState("");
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
        if (!hasEditableOptionBank(q.type, q.options)) continue;
        const validOpts = q.options
          .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
          .filter((o) => o.key && o.label);
        const uniqueKeys = new Set(validOpts.map((o) => o.key.toLowerCase()));
        if (validOpts.length < 2 || uniqueKeys.size !== validOpts.length) {
          setError(
            OPTIONAL_WORD_BANK_TYPES.has(q.type)
              ? t.ielts.optionalBankValidationError
              : t.ielts.optionsValidationError,
          );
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
            const hasOptionBank = hasEditableOptionBank(q.type, q.options);
            const parsedMaxWords =
              TEXT_COMPLETION_TYPES.has(q.type) && !hasOptionBank && q.maxWords.trim()
                ? Math.min(10, Math.max(1, Math.round(Number(q.maxWords))))
                : null;
            const normalizedAcceptedText =
              q.type === "TRUE_FALSE_NOT_GIVEN" || q.type === "YES_NO_NOT_GIVEN"
                ? normalizeTfYnKey(q.type, q.acceptedAnswersText)
                : q.type === "MULTIPLE_CHOICE"
                  ? parseSelectedOptionKeys(q.acceptedAnswersText, q.options).join("|")
                  : q.acceptedAnswersText;
            return {
              ...(q.id ? { id: q.id } : {}),
              questionNumber: qNum,
              type: q.type,
              prompt: q.prompt.trim(),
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
                    : hasOptionBank
                      ? q.options
                          .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
                          .filter((o) => o.key && o.label)
                          .slice(0, IELTS_BUILDER_LIMITS.maxOptionsPerQuestion)
                      : [],
              acceptedAnswers: MANUAL_QUESTION_TYPES.has(q.type)
                ? []
                : parseCanonicalAcceptedAnswers(q.type, normalizedAcceptedText, q.options),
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

  function updateGroupQuestions(
    groupIndex: number,
    questionUids: readonly string[],
    updater: (qq: InternalQuestion) => InternalQuestion,
  ) {
    const uidSet = new Set(questionUids);
    if (uidSet.size === 0) return;
    setGroups((prev) =>
      prev.map((g, i) =>
        i === groupIndex
          ? {
              ...g,
              questions: g.questions.map((qq) => (uidSet.has(qq._uid) ? updater(qq) : qq)),
            }
          : g,
      ),
    );
    setDirty(true);
  }

  function detachQuestionFromBank(qUid: string) {
    setDetachedBankUids((prev) => {
      if (prev.has(qUid)) return prev;
      const next = new Set(prev);
      next.add(qUid);
      return next;
    });
  }

  function pruneDetachedUid(qUid: string) {
    setDetachedBankUids((prev) => {
      if (!prev.has(qUid)) return prev;
      const next = new Set(prev);
      next.delete(qUid);
      return next;
    });
  }

  const interactionBadgeLabels = {
    interactionRadio: t.ielts.interactionRadio,
    interactionCheckboxes: t.ielts.interactionCheckboxes,
    interactionVerdictBar: t.ielts.interactionVerdictBar,
    interactionDropdownDrag: t.ielts.interactionDropdownDrag,
    interactionDropdown: t.ielts.interactionDropdown,
    interactionWordBank: t.ielts.interactionWordBank,
    interactionInlineBlank: t.ielts.interactionInlineBlank,
    interactionTextAnswer: t.ielts.interactionTextAnswer,
  };

  function renderExerciseQuestionCard(
    group: InternalGroup,
    gi: number,
    q: InternalQuestion,
    qi: number,
    groupStartNum: number,
    opts?: { isInSharedBank?: boolean; onCustomizeOptions?: () => void },
  ) {
    const isInSharedBank = opts?.isInSharedBank ?? false;
    const isOptionalWordBank = OPTIONAL_WORD_BANK_TYPES.has(q.type);
    const hasWordBank = isOptionalWordBank && q.options.length > 0;
    const hasEditableBank = hasEditableOptionBank(q.type, q.options);
    const isMatching = MATCHING_OPTION_TYPES.has(q.type);
    const showMaxWords = TEXT_COMPLETION_TYPES.has(q.type) && !hasWordBank;
    const usesSingleOptionSelect =
      q.type === "SINGLE_CHOICE" ||
      q.type === "MATCHING_HEADINGS" ||
      q.type === "MATCHING_INFO" ||
      hasWordBank;
    const keyOnlyBank = isKeyOnlyOptionBank(q.options);
    const interactionBadge = MANUAL_QUESTION_TYPES.has(q.type)
      ? null
      : getBuilderInteractionBadgeLabel(q, isInSharedBank, interactionBadgeLabels);
    const promptPlaceholder =
      showMaxWords && q.type !== "SHORT_ANSWER"
        ? t.ielts.inlineBlankPlaceholderHint
        : t.exercises.promptPh;
    const isPasteOpen = pasteOpenQid === q._uid;
    const parsedStandalonePaste =
      isPasteOpen && pasteOptionsText.trim()
        ? parseOptionBankText(pasteOptionsText, q.type)
        : [];

    return (
      <div
        key={q._uid}
        className={`rounded-xl border border-vibe-border p-3.5 sm:p-4 ${
          isInSharedBank ? "bg-vibe-surface" : "bg-vibe-canvas"
        }`}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tabular text-xs font-bold text-vibe-brand">
              {t.exercises.questionLabel} {groupStartNum + qi + 1}
            </span>
            <select
              aria-label={t.exercises.questionTypeAria.replace(
                "{num}",
                String(groupStartNum + qi + 1),
              )}
              className="vibe-select vibe-select-sm w-auto max-w-full font-semibold"
              value={q.type}
              onChange={(e) => {
                const nextType = e.target.value;
                pruneDetachedUid(q._uid);
                if (pasteOpenQid === q._uid) {
                  setPasteOpenQid(null);
                  setPasteOptionsText("");
                }
                setGroups((prev) =>
                  prev.map((g, i) =>
                    i === gi
                      ? {
                          ...g,
                          questions: g.questions.map((qq, j) => {
                            if (j !== qi) return qq;
                            let nextOptions: InternalOption[];
                            if (EDITABLE_OPTION_TYPES.has(nextType)) {
                              const needsFresh =
                                qq.options.length === 0 || isFixedVerdictOptionSet(qq.options);
                              nextOptions = needsFresh
                                ? defaultOptions(makeUid, nextType)
                                : qq.options;
                            } else if (OPTIONAL_WORD_BANK_TYPES.has(nextType)) {
                              const hasFilled = qq.options.some((o) => o.label.trim().length > 0);
                              nextOptions =
                                isFixedVerdictOptionSet(qq.options) || !hasFilled ? [] : qq.options;
                            } else {
                              nextOptions = [];
                            }
                            const nextAccepted = MANUAL_QUESTION_TYPES.has(nextType)
                              ? ""
                              : sanitizeAnswersForType(
                                  nextType,
                                  qq.acceptedAnswersText,
                                  nextOptions,
                                );
                            const keepsMaxWords =
                              TEXT_COMPLETION_TYPES.has(nextType) &&
                              !(OPTIONAL_WORD_BANK_TYPES.has(nextType) && nextOptions.length > 0);
                            return {
                              ...qq,
                              type: nextType,
                              acceptedAnswersText: nextAccepted,
                              maxWords: keepsMaxWords ? qq.maxWords : "",
                              options: nextOptions,
                            };
                          }),
                        }
                      : g,
                  ),
                );
                setDirty(true);
              }}
            >
              <QuestionTypeOptGroups
                allowedTypes={QUESTION_TYPES}
                qTypeLabels={questionTypeLabels}
                groupLabels={{
                  choice: t.ielts.qGroupChoice,
                  verdict: t.ielts.qGroupVerdict,
                  matching: t.ielts.qGroupMatching,
                  completion: t.ielts.qGroupCompletion,
                  manual: `${t.ielts.skillWriting} / ${t.ielts.skillSpeaking}`,
                }}
              />
            </select>
            {interactionBadge && (
              <span className="inline-flex items-center rounded-full border border-vibe-border bg-vibe-surface px-2 py-0.5 text-[11px] font-medium text-vibe-sub">
                {interactionBadge}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {isInSharedBank && opts?.onCustomizeOptions && (
              <button
                type="button"
                onClick={opts.onCustomizeOptions}
                className="vibe-btn-ghost vibe-btn-sm"
              >
                <span>{t.ielts.customizeQuestionOptionsBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setGroups((prev) =>
                  prev.map((g, i) => {
                    if (i !== gi) return g;
                    const clone: InternalQuestion = {
                      ...q,
                      id: undefined,
                      _uid: makeUid("q"),
                      options: q.options.map((o) => ({ ...o, _uid: makeUid("opt") })),
                    };
                    const nextQs = [...g.questions];
                    nextQs.splice(qi + 1, 0, clone);
                    return { ...g, questions: nextQs };
                  }),
                );
                setDirty(true);
              }}
              title={t.ielts.duplicateQuestionLabel}
              aria-label={t.ielts.duplicateQuestionLabel}
              className="vibe-icon-btn vibe-icon-btn-sm"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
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
                    pruneDetachedUid(q._uid);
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

        {q.type === "FREE_WRITING" ||
        q.type === "SPEAKING_AUDIO" ||
        q.type === "FILE_UPLOAD" ? (
          <MarkdownEditorField
            id={`ex-q-${q._uid}-prompt`}
            label={t.exercises.promptLabel}
            rows={3}
            placeholder={promptPlaceholder}
            value={q.prompt}
            onChange={(val) => {
              setGroups((prev) =>
                prev.map((g, i) =>
                  i === gi
                    ? {
                        ...g,
                        questions: g.questions.map((qq, j) =>
                          j === qi ? { ...qq, prompt: val } : qq,
                        ),
                      }
                    : g,
                ),
              );
              setDirty(true);
            }}
            compact
          />
        ) : (
          <TextAreaField
            label={t.exercises.promptLabel}
            rows={2}
            placeholder={promptPlaceholder}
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
        )}

        {isOptionalWordBank && !hasWordBank && !isInSharedBank && (
          <div className="mt-3 border-t border-vibe-border pt-3">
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
                            const nextOptions = defaultOptions(makeUid, qq.type);
                            return {
                              ...qq,
                              options: nextOptions,
                              maxWords: "",
                              acceptedAnswersText: sanitizeAnswersForType(
                                qq.type,
                                qq.acceptedAnswersText,
                                nextOptions,
                              ),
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
              <Plus className="h-3.5 w-3.5" />
              <span>{t.ielts.addWordBankBtn}</span>
            </button>
          </div>
        )}

        {hasEditableBank && !isInSharedBank && (
          <div className="mt-3 space-y-2 border-t border-vibe-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-vibe-sub">{t.ielts.optionsLabel}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {hasWordBank && (
                  <button
                    type="button"
                    onClick={() => {
                      if (pasteOpenQid === q._uid) {
                        setPasteOpenQid(null);
                        setPasteOptionsText("");
                      }
                      setGroups((prev) =>
                        prev.map((g, i) =>
                          i === gi
                            ? {
                                ...g,
                                questions: g.questions.map((qq, j) => {
                                  if (j !== qi) return qq;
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
                                }),
                              }
                            : g,
                        ),
                      );
                      setDirty(true);
                    }}
                    className="vibe-btn-ghost vibe-btn-sm"
                  >
                    <span>{t.ielts.removeWordBankBtn}</span>
                  </button>
                )}
                {(isMatching || hasWordBank) && (
                  <button
                    type="button"
                    aria-expanded={isPasteOpen}
                    onClick={() => {
                      if (isPasteOpen) {
                        setPasteOpenQid(null);
                        setPasteOptionsText("");
                      } else {
                        setPasteOpenQid(q._uid);
                        setPasteOptionsText("");
                      }
                    }}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>{t.ielts.pasteOptionsBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={q.options.length >= IELTS_BUILDER_LIMITS.maxOptionsPerQuestion}
                  onClick={() => {
                    setGroups((prev) =>
                      prev.map((g, i) =>
                        i === gi
                          ? {
                              ...g,
                              questions: g.questions.map((qq, j) => {
                                if (j !== qi) return qq;
                                if (qq.options.length >= IELTS_BUILDER_LIMITS.maxOptionsPerQuestion) {
                                  return qq;
                                }
                                const nextKey = getNextOptionKey(qq.options, qq.type);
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
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.exercises.addOptionBtn}</span>
                </button>
              </div>
            </div>

            {isPasteOpen && (
              <div className="space-y-2 rounded-lg border border-vibe-border bg-vibe-surface p-3">
                <textarea
                  rows={4}
                  aria-label={t.ielts.pasteOptionsBtn}
                  placeholder={t.ielts.pasteOptionsPh}
                  value={pasteOptionsText}
                  onChange={(e) => setPasteOptionsText(e.target.value)}
                  className="vibe-textarea font-mono text-xs"
                />
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPasteOpenQid(null);
                      setPasteOptionsText("");
                    }}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={parsedStandalonePaste.length < 2}
                    onClick={() => {
                      if (parsedStandalonePaste.length < 2) return;
                      const sliced = parsedStandalonePaste.slice(
                        0,
                        IELTS_BUILDER_LIMITS.maxOptionsPerQuestion,
                      );
                      setGroups((prev) =>
                        prev.map((g, i) =>
                          i === gi
                            ? {
                                ...g,
                                questions: g.questions.map((qq, j) => {
                                  if (j !== qi) return qq;
                                  const nextOptions = sliced.map((o) => ({
                                    key: o.key,
                                    label: o.label,
                                    _uid: makeUid("opt"),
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
                                }),
                              }
                            : g,
                        ),
                      );
                      setDirty(true);
                      setPasteOpenQid(null);
                      setPasteOptionsText("");
                    }}
                    className="vibe-btn-primary vibe-btn-sm"
                  >
                    {t.ielts.applyPastedOptionsBtn}
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              {q.options.map((opt, oi) => (
                <div key={opt._uid} className="flex min-w-0 items-center gap-2">
                  <input
                    type="text"
                    maxLength={IELTS_BUILDER_LIMITS.optionKeyMax}
                    className="vibe-input vibe-input-sm w-14 shrink-0 text-center font-mono font-bold"
                    value={opt.key}
                    aria-label={t.exercises.optionKeyAria.replace("{num}", String(oi + 1))}
                    onChange={(e) => {
                      const val = e.target.value;
                      const oldKey = opt.key;
                      setGroups((prev) =>
                        prev.map((g, i) =>
                          i === gi
                            ? {
                                ...g,
                                questions: g.questions.map((qq, j) => {
                                  if (j !== qi) return qq;
                                  const nextOptions = qq.options.map((o, k) =>
                                    k === oi ? { ...o, key: val } : o,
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
                                }),
                              }
                            : g,
                        ),
                      );
                      setDirty(true);
                    }}
                  />
                  <input
                    type="text"
                    maxLength={IELTS_BUILDER_LIMITS.optionLabelMax}
                    className="vibe-input vibe-input-sm min-w-0 flex-1"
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
                                  questions: g.questions.map((qq, j) => {
                                    if (j !== qi) return qq;
                                    const remaining = qq.options.filter((_, k) => k !== oi);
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
                                  }),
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
          </div>
        )}

        <div className="mt-3 grid items-end gap-3 sm:grid-cols-3 [&>*]:min-w-0">
          {!MANUAL_QUESTION_TYPES.has(q.type) && (
            <div className={showMaxWords ? "" : "sm:col-span-2"}>
              {q.type === "MULTIPLE_CHOICE" ? (
                <>
                  <div
                    id={`ex-q-${q._uid}-answers-label`}
                    className="mb-1.5 block text-xs font-semibold text-vibe-sub"
                  >
                    {t.exercises.acceptedAnswersLabel}
                  </div>
                  {(() => {
                    const validOptions = q.options.filter((o) => o.key.trim().length > 0);
                    if (validOptions.length === 0) {
                      return (
                        <p className="py-2 text-xs text-vibe-dim">{t.ielts.answerKeyNoOptions}</p>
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
                          aria-labelledby={`ex-q-${q._uid}-answers-label`}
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
                                  setGroups((prev) =>
                                    prev.map((g, i) =>
                                      i === gi
                                        ? {
                                            ...g,
                                            questions: g.questions.map((qq, j) =>
                                              j === qi
                                                ? {
                                                    ...qq,
                                                    acceptedAnswersText: toggleMultiChoiceKey(
                                                      qq.acceptedAnswersText,
                                                      optKey,
                                                      qq.options,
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
                        <p className="mt-1 text-xs text-vibe-dim">{t.ielts.answerKeyMultiHint}</p>
                      </>
                    );
                  })()}
                </>
              ) : q.type === "TRUE_FALSE_NOT_GIVEN" || q.type === "YES_NO_NOT_GIVEN" ? (
                <>
                  <label
                    htmlFor={`ex-q-${q._uid}-answers`}
                    className="mb-1.5 block text-xs font-semibold text-vibe-sub"
                  >
                    {t.ielts.answerKeySingleLabel}
                  </label>
                  <select
                    id={`ex-q-${q._uid}-answers`}
                    aria-label={t.ielts.answerKeySingleLabel}
                    className="vibe-select font-medium"
                    value={normalizeTfYnKey(q.type, q.acceptedAnswersText)}
                    onChange={(e) => {
                      setGroups((prev) =>
                        prev.map((g, i) =>
                          i === gi
                            ? {
                                ...g,
                                questions: g.questions.map((qq, j) =>
                                  j === qi ? { ...qq, acceptedAnswersText: e.target.value } : qq,
                                ),
                              }
                            : g,
                        ),
                      );
                      setDirty(true);
                    }}
                  >
                    <option value="">{t.ielts.answerKeySelectPh}</option>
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
              ) : usesSingleOptionSelect ? (
                <>
                  <label
                    htmlFor={`ex-q-${q._uid}-answers`}
                    className="mb-1.5 block text-xs font-semibold text-vibe-sub"
                  >
                    {t.ielts.answerKeySingleLabel}
                  </label>
                  {(() => {
                    const validOptions = q.options.filter((o) => o.key.trim().length > 0);
                    const firstToken =
                      q.acceptedAnswersText
                        .split("|")
                        .map((part) => part.trim())
                        .find(Boolean) ?? "";
                    const normAnswer = firstToken.replace(/\s+/g, " ").toLowerCase();
                    const matched =
                      validOptions.find((o) => o.key.trim().toLowerCase() === normAnswer) ??
                      (hasWordBank && normAnswer
                        ? validOptions.find(
                            (o) =>
                              o.label.trim().length > 0 &&
                              o.label.trim().replace(/\s+/g, " ").toLowerCase() === normAnswer,
                          )
                        : undefined);
                    const selectValue = matched ? matched.key.trim() : "";
                    return (
                      <select
                        id={`ex-q-${q._uid}-answers`}
                        aria-label={t.ielts.answerKeySingleLabel}
                        className="vibe-select font-medium"
                        value={selectValue}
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
                        <option value="">{t.ielts.answerKeySelectPh}</option>
                        {validOptions.map((opt) => {
                          const optKey = opt.key.trim();
                          return (
                            <option key={opt._uid} value={optKey}>
                              {stripMarkdownInline(formatOptionDisplayLabel(opt, keyOnlyBank))}
                            </option>
                          );
                        })}
                      </select>
                    );
                  })()}
                </>
              ) : (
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
                                j === qi ? { ...qq, acceptedAnswersText: e.target.value } : qq,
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
          )}
          {showMaxWords && (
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
    );
  }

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
          <MarkdownEditorField
            id="ex-student-instructions"
            label={t.exercises.studentInstructions}
            rows={2}
            value={instructions}
            onChange={(val) => {
              setInstructions(val);
              setDirty(true);
            }}
            compact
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

            <div className="space-y-3">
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
              <MarkdownEditorField
                id={`ex-g-${group._uid}-instructions`}
                label={t.exercises.sectionInstructions}
                rows={2}
                value={group.instructions}
                onChange={(val) => {
                  setGroups((prev) =>
                    prev.map((g, i) => (i === gi ? { ...g, instructions: val } : g)),
                  );
                  setDirty(true);
                }}
                compact
              />
            </div>
            <div className="mt-3">
              <MarkdownEditorField
                id={`ex-g-${group._uid}-passage`}
                label={t.exercises.passageOptional}
                rows={4}
                placeholder={t.exercises.passagePh}
                value={group.passageText}
                onChange={(val) => {
                  setGroups((prev) =>
                    prev.map((g, i) => (i === gi ? { ...g, passageText: val } : g)),
                  );
                  setDirty(true);
                }}
                showBlankButton
              />
            </div>

            <div className="mt-5 space-y-4">
              {groupQuestionBlocks(group.questions, {
                instructions: group.instructions,
                passageText: group.passageText,
                mode: "builder",
              }).map((block) => {
                if (block.kind === "single") {
                  return renderExerciseQuestionCard(
                    group,
                    gi,
                    block.question,
                    block.indexInGroup,
                    groupStartNum,
                  );
                }

                const activeMembers = block.questions.filter(
                  (m) => !detachedBankUids.has(m.question._uid),
                );
                if (activeMembers.length < 2) {
                  return block.questions.map(({ question: q, indexInGroup: qi }) =>
                    renderExerciseQuestionCard(group, gi, q, qi, groupStartNum),
                  );
                }

                const leadQuestion = activeMembers[0].question;
                const activeUids = activeMembers.map((m) => m.question._uid);
                const activeNums = activeMembers.map((m) => groupStartNum + m.indexInGroup + 1);
                const startNumber = Math.min(...activeNums);
                const endNumber = Math.max(...activeNums);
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
                        updateGroupQuestions(gi, activeUids, (qq) => {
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
                        updateGroupQuestions(gi, activeUids, (qq) => ({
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
                        updateGroupQuestions(gi, activeUids, (qq) => {
                          if (qq.options.length >= IELTS_BUILDER_LIMITS.maxOptionsPerQuestion) {
                            return qq;
                          }
                          return {
                            ...qq,
                            options: [
                              ...qq.options,
                              { key: nextKey, label: "", _uid: makeUid("opt") },
                            ],
                          };
                        });
                      }}
                      onRemoveOption={(optionIndex) => {
                        const deletedKey = leadQuestion.options[optionIndex]?.key ?? "";
                        updateGroupQuestions(gi, activeUids, (qq) => {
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
                        updateGroupQuestions(gi, activeUids, (qq) => {
                          const nextOptions = parsedOpts.map((o) => ({
                            key: o.key,
                            label: o.label,
                            _uid: makeUid("opt"),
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
                              updateGroupQuestions(gi, activeUids, (qq) => ({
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
                              updateGroupQuestions(gi, activeUids, (qq) => {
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
                        return renderExerciseQuestionCard(group, gi, q, qi, groupStartNum, {
                          isInSharedBank: !isDetached,
                          onCustomizeOptions: !isDetached
                            ? () => detachQuestionFromBank(q._uid)
                            : undefined,
                        });
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4">
              <Button
                size="small"
                onClick={() => {
                  setGroups((prev) =>
                    prev.map((g, i) => {
                      if (i !== gi) return g;
                      const prevQ = g.questions[g.questions.length - 1];
                      if (!prevQ) {
                        return { ...g, questions: [blankQuestion(makeUid)] };
                      }
                      const inheritedType = prevQ.type;
                      const inheritedOptions: InternalOption[] =
                        inheritedType === "TRUE_FALSE_NOT_GIVEN" ||
                        inheritedType === "YES_NO_NOT_GIVEN" ||
                        MANUAL_QUESTION_TYPES.has(inheritedType)
                          ? []
                          : (MATCHING_OPTION_TYPES.has(inheritedType) ||
                                OPTIONAL_WORD_BANK_TYPES.has(inheritedType)) &&
                              prevQ.options.length >= 2
                            ? prevQ.options.map((o) => ({
                                key: o.key,
                                label: o.label,
                                _uid: makeUid("opt"),
                              }))
                            : EDITABLE_OPTION_TYPES.has(inheritedType)
                              ? defaultOptions(makeUid, inheritedType)
                              : [];
                      const nextQ: InternalQuestion = {
                        _uid: makeUid("q"),
                        type: inheritedType,
                        prompt: "",
                        options: inheritedOptions,
                        acceptedAnswersText: "",
                        maxWords:
                          TEXT_COMPLETION_TYPES.has(inheritedType) &&
                          inheritedOptions.length === 0
                            ? prevQ.maxWords
                            : "",
                        points: prevQ.points || "1",
                        explanation: "",
                      };
                      return { ...g, questions: [...g.questions, nextQ] };
                    }),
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
