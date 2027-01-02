"use client";

import { useEffect, useMemo, useState } from "react";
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
import { ArrowDown, ArrowUp, Plus, Trash2, Upload, FileJson, Save } from "lucide-react";
import { ModalDialog, PageHeader, StatusBadge } from "@/components/ui";
import {
  AudienceSelector,
  type AudienceClassroomOption,
  type AudienceStudentOption,
} from "@/components/ui/AudienceSelector";
import { useLocale } from "@/components/providers/LocaleProvider";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { uploadFileSmart } from "@/lib/media/client-upload";
import type { AudienceScope } from "@/lib/auth/audience-types";
import { SAMPLE_IMPORT_CSV, SAMPLE_IMPORT_JSON } from "@/lib/importers/question-samples";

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

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

function defaultOptions() {
  return [
    { key: "A", label: "" },
    { key: "B", label: "" },
    { key: "C", label: "" },
    { key: "D", label: "" },
  ];
}

function blankQuestion(): BuilderQuestion {
  return {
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
  };
}

export function ExerciseBuilder({
  mode,
  exerciseId,
  hasSubmissions = false,
  classrooms = [],
  students = [],
  driveConfig,
  initialData,
}: {
  mode: "create" | "edit";
  exerciseId?: string;
  hasSubmissions?: boolean;
  classrooms?: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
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
    isWorksheet: boolean;
    worksheetFileId: string | null;
    worksheetFileName?: string | null;
    groups: BuilderGroup[];
  };
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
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
  const [isWorksheet, setIsWorksheet] = useState(initialData?.isWorksheet ?? false);
  const [worksheetFileId, setWorksheetFileId] = useState<string | null>(initialData?.worksheetFileId ?? null);
  const [worksheetName, setWorksheetName] = useState<string | null>(initialData?.worksheetFileName ?? null);
  const [groups, setGroups] = useState<BuilderGroup[]>(
    initialData?.groups ?? [
      {
        title: "Part 1",
        instructions: "",
        passageText: "",
        mediaFileId: null,
        mediaFileName: null,
        questions: [blankQuestion()],
      },
    ],
  );

  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<"json" | "csv">("json");
  const [importText, setImportText] = useState(SAMPLE_IMPORT_JSON);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [worksheetUploading, setWorksheetUploading] = useState(false);
  const [mediaUploadingIdx, setMediaUploadingIdx] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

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

  async function uploadAsset(file: File, category: "DOCUMENT" | "AUDIO" | "IMAGE") {
    const uploaded = await uploadFileSmart({
      file,
      category,
      optimizeMedia: category === "IMAGE",
      driveConfig: category === "DOCUMENT" ? driveConfig : undefined,
    });
    return uploaded.file as { id: string; originalName: string };
  }

  async function handleWorksheetUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setWorksheetUploading(true);
    try {
      const uploaded = await uploadAsset(file, "DOCUMENT");
      setWorksheetFileId(uploaded.id);
      setWorksheetName(uploaded.originalName);
      setIsWorksheet(true);
      setDirty(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.ielts.uploadFailed);
    } finally {
      setWorksheetUploading(false);
    }
  }

  async function handleGroupMediaUpload(gi: number, file: File | undefined) {
    if (!file) return;
    setError(null);
    setMediaUploadingIdx(gi);
    try {
      const category = file.type.startsWith("audio/")
        ? "AUDIO"
        : file.type.startsWith("image/")
          ? "IMAGE"
          : "DOCUMENT";
      const uploaded = await uploadAsset(file, category);
      setGroups((prev) =>
        prev.map((g, i) =>
          i === gi ? { ...g, mediaFileId: uploaded.id, mediaFileName: uploaded.originalName } : g,
        ),
      );
      setDirty(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.ielts.uploadFailed);
    } finally {
      setMediaUploadingIdx(null);
    }
  }

  async function handleRunImport() {
    if (importBusy) return;
    setImportErrors([]);
    setImportBusy(true);
    try {
      const res = await fetch("/api/exercises/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: importFormat, content: importText }),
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
      if (data.groups?.length) {
        const mapped: BuilderGroup[] = data.groups.map((g: {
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
          title: g.title,
          instructions: "",
          passageText: g.passageText ?? "",
          mediaFileId: null,
          mediaFileName: null,
          questions: g.questions.map((q) => ({
            type: q.type,
            prompt: q.prompt,
            options: q.options ?? [],
            acceptedAnswersText: (q.acceptedAnswers ?? []).join("|"),
            maxWords: q.maxWords ? String(q.maxWords) : "",
            points: String(q.points ?? 1),
            explanation: q.explanation ?? "",
          })),
        }));
        setGroups((prev) => [...prev, ...mapped]);
        setDirty(true);
        setImportOpen(false);
      }
    } catch {
      setImportErrors([t.ielts.importParseError]);
    } finally {
      setImportBusy(false);
    }
  }

  async function handleSave(targetStatus: "DRAFT" | "PUBLISHED") {
    if (busy) return;
    setError(null);
    if (!title.trim()) {
      setError(t.exercises.enterTitleError);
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
    setBusy(true);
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
              points: Math.min(100, Math.max(0.5, Number(q.points) || 1)),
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
      setDirty(false);
      router.push("/exercises");
      router.refresh();
    } catch {
      setError(t.exercises.saveError);
    } finally {
      setBusy(false);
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
            <Button onClick={() => setImportOpen(true)}>
              <FileJson className="mr-1.5 h-4 w-4" />
              {t.exercises.importQuestions}
            </Button>
            <Button isLoading={busy} onClick={() => handleSave("DRAFT")}>
              <Save className="mr-1.5 h-4 w-4" />
              {t.exercises.saveDraftBtn}
            </Button>
            <Button variation="primary" isLoading={busy} onClick={() => handleSave("PUBLISHED")}>
              <Save className="mr-1.5 h-4 w-4" />
              {t.exercises.saveAndPublishBtn}
            </Button>
          </>
        }
      />

      {hasSubmissions && <Alert variation="info">{t.exercises.hasSubmissionsWarning}</Alert>}
      {error && <Alert variation="error">{error}</Alert>}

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
        {groups.map((group, gi) => {
          const groupStartNum = groupStartNums[gi] ?? 0;
          return (
          <Card key={gi} variation="outlined" padding="1.25rem">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-vibe-border pb-3">
              <Heading level={5} className="font-bold">
                {t.exercises.groupHeading} {gi + 1}: {group.title || t.exercises.untitledSection}
              </Heading>
              <div className="flex max-w-full flex-wrap items-center gap-1.5">
                <label className="vibe-btn-secondary vibe-btn-sm max-w-full min-w-0 cursor-pointer">
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[180px] truncate sm:max-w-xs">
                    {mediaUploadingIdx === gi
                      ? t.exercises.uploadingLabel
                      : group.mediaFileName ?? t.exercises.attachMedia}
                  </span>
                  <input
                    type="file"
                    disabled={mediaUploadingIdx === gi}
                    accept="audio/*,image/*,.pdf,.docx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      void handleGroupMediaUpload(gi, f);
                    }}
                  />
                </label>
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
                <div key={qi} className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:p-4">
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
                                            ? defaultOptions()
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
                          <div key={oi} className="flex min-w-0 items-center gap-2">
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
                                      const nextKey = String.fromCharCode(
                                        65 + Math.min(25, qq.options.length),
                                      );
                                      return {
                                        ...qq,
                                        options: [...qq.options, { key: nextKey, label: "" }],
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
                            label={t.exercises.acceptedAnswersLabel}
                            value={
                              q.type === "TRUE_FALSE_NOT_GIVEN"
                                ? ["TRUE", "FALSE", "NOT GIVEN"].includes(
                                    q.acceptedAnswersText.trim().toUpperCase(),
                                  )
                                  ? q.acceptedAnswersText.trim().toUpperCase()
                                  : "TRUE"
                                : ["YES", "NO", "NOT GIVEN"].includes(
                                      q.acceptedAnswersText.trim().toUpperCase(),
                                    )
                                  ? q.acceptedAnswersText.trim().toUpperCase()
                                  : "YES"
                            }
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
                      i === gi ? { ...g, questions: [...g.questions, blankQuestion()] } : g,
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
                  title: `${prefix} ${prev.length + 1}`,
                  instructions: "",
                  passageText: "",
                  mediaFileId: null,
                  mediaFileName: null,
                  questions: [blankQuestion()],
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
                  setImportFormat(next);
                  setImportText(next === "json" ? SAMPLE_IMPORT_JSON : SAMPLE_IMPORT_CSV);
                  setImportErrors([]);
                })
              }
            >
              <button
                type="button"
                role="tab"
                aria-selected={importFormat === "json"}
                tabIndex={importFormat === "json" ? 0 : -1}
                onClick={() => {
                  setImportFormat("json");
                  setImportText(SAMPLE_IMPORT_JSON);
                  setImportErrors([]);
                }}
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
                onClick={() => {
                  setImportFormat("csv");
                  setImportText(SAMPLE_IMPORT_CSV);
                  setImportErrors([]);
                }}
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
    </div>
  );
}
