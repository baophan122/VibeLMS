"use client";

import { useState } from "react";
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
import { Plus, Trash2, Upload, FileJson, Save } from "lucide-react";
import { ModalDialog, PageHeader } from "@/components/ui";
import {
  AudienceSelector,
  type AudienceClassroomOption,
  type AudienceStudentOption,
} from "@/components/ui/AudienceSelector";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { AudienceScope } from "@/lib/auth/audience-types";
import { SAMPLE_IMPORT_CSV, SAMPLE_IMPORT_JSON } from "@/lib/importers/question-importer";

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
  classrooms = [],
  students = [],
  initialData,
}: {
  mode: "create" | "edit";
  exerciseId?: string;
  classrooms?: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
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
  const { t } = useLocale();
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function uploadAsset(file: File, category: "DOCUMENT" | "AUDIO" | "IMAGE") {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("category", category);
    const res = await fetch("/api/files/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Upload failed");
    return data.file as { id: string; originalName: string };
  }

  async function handleWorksheetUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const uploaded = await uploadAsset(file, "DOCUMENT");
      setWorksheetFileId(uploaded.id);
      setWorksheetName(uploaded.originalName);
      setIsWorksheet(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
  }

  async function handleGroupMediaUpload(gi: number, file: File | undefined) {
    if (!file) return;
    setError(null);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
  }

  async function handleRunImport() {
    setImportErrors([]);
    const res = await fetch("/api/exercises/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format: importFormat, content: importText }),
    });
    const data = await res.json();
    if (!res.ok) {
      setImportErrors([data.error ?? "Import failed"]);
      return;
    }
    if (data.errors?.length) {
      setImportErrors(data.errors);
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
      if (!data.errors?.length) setImportOpen(false);
    }
  }

  async function handleSave() {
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
    const editableOptionTypes = new Set([
      "SINGLE_CHOICE",
      "MULTIPLE_CHOICE",
      "MATCHING_HEADINGS",
      "MATCHING_INFO",
    ]);
    for (const g of groups) {
      for (const q of g.questions) {
        if (!editableOptionTypes.has(q.type)) continue;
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
      const payload = {
        title,
        description,
        skill,
        kind,
        level,
        instructions,
        status: "PUBLISHED",
        audienceScope,
        audienceClassroomId: audienceScope === "CLASSROOM" ? audienceClassroomId || null : null,
        audienceStudentId: audienceScope === "DIRECT_STUDENT" ? audienceStudentId || null : null,
        isWorksheet,
        worksheetFileId,
        groups: groups.map((g) => ({
          ...(g.id ? { id: g.id } : {}),
          title: g.title,
          instructions: g.instructions,
          passageText: g.passageText.trim() || null,
          mediaFileId: g.mediaFileId,
          questions: g.questions.map((q, idx) => ({
            ...(q.id ? { id: q.id } : {}),
            questionNumber: idx + 1,
            type: q.type,
            prompt: q.prompt || "See attached prompt.",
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
            acceptedAnswers: q.acceptedAnswersText
              .split("|")
              .map((s) => s.trim())
              .filter(Boolean),
            maxWords: q.maxWords ? Number(q.maxWords) : null,
            points: Number(q.points) || 1,
            explanation: q.explanation.trim() || null,
          })),
        })),
      };

      const url = mode === "edit" && exerciseId ? `/api/exercises/${exerciseId}` : "/api/exercises";
      const method = mode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save exercise");
        return;
      }
      router.push("/exercises");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.exercises.builderEyebrow}
        title={mode === "edit" ? t.exercises.editExerciseTitle : t.exercises.createExerciseTitle}
        subtitle={t.exercises.builderSubtitle}
        actions={
          <>
            <Button onClick={() => setImportOpen(true)}>
              <FileJson className="mr-1.5 h-4 w-4" />
              {t.exercises.importQuestions}
            </Button>
            <Button variation="primary" isLoading={busy} onClick={handleSave}>
              <Save className="mr-1.5 h-4 w-4" />
              {t.exercises.saveExercise}
            </Button>
          </>
        }
      />

      {error && <Alert variation="error">{error}</Alert>}

      <Card variation="outlined" padding="1.25rem">
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label={t.exercises.exerciseTitleLabel}
            required
            placeholder={t.exercises.exerciseTitlePh}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField
              label={t.exercises.kindLabel}
              value={kind}
              onChange={(e) => setKind(e.target.value as "ASSIGNMENT" | "EXAM")}
            >
              <option value="ASSIGNMENT">{t.exercises.kindAssignment}</option>
              <option value="EXAM">{t.exercises.kindExam}</option>
            </SelectField>
            <SelectField label={t.exercises.skillFocus} value={skill} onChange={(e) => setSkill(e.target.value)}>
              {["GRAMMAR", "VOCABULARY", "READING", "LISTENING", "WRITING", "SPEAKING", "MIXED"].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </SelectField>
            <TextField
              label={t.exercises.levelLabel}
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            />
          </div>
          <TextAreaField
            label={t.classrooms.descriptionField}
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <TextAreaField
            label={t.exercises.studentInstructions}
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </div>

        <div className="mt-4">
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-vibe-border bg-vibe-canvas p-4">
          <SwitchField
            label={t.exercises.includeWorksheet}
            isChecked={isWorksheet}
            onChange={(e) => setIsWorksheet(e.target.checked)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-vibe-border-strong bg-vibe-surface px-3 py-1.5 text-xs font-semibold hover:bg-vibe-muted sm:min-h-0">
              <Upload className="h-3.5 w-3.5" />
              {worksheetName ? `${t.exercises.worksheetAttached}: ${worksheetName}` : worksheetFileId ? t.exercises.replaceWorksheet : t.exercises.uploadWorksheet}
              <input
                type="file"
                className="hidden"
                onChange={(e) => handleWorksheetUpload(e.target.files?.[0])}
              />
            </label>
            {worksheetFileId && (
              <Button
                size="small"
                variation="link"
                onClick={() => {
                  setWorksheetFileId(null);
                  setWorksheetName(null);
                }}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5 text-red-600" />
                {t.common.delete}
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Question Groups */}
      <div className="space-y-5">
        {groups.map((group, gi) => (
          <Card key={gi} variation="outlined" padding="1.25rem">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-vibe-border pb-3">
              <Heading level={5} className="font-bold">
                {t.exercises.groupHeading} {gi + 1}: {group.title || t.exercises.untitledSection}
              </Heading>
              <div className="flex items-center gap-2">
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-vibe-border px-2.5 py-1 text-xs font-semibold hover:bg-vibe-muted sm:min-h-0">
                  <Upload className="h-3.5 w-3.5" />
                  {group.mediaFileName ?? t.exercises.attachMedia}
                  <input
                    type="file"
                    accept="audio/*,image/*,.pdf,.docx"
                    className="hidden"
                    onChange={(e) => handleGroupMediaUpload(gi, e.target.files?.[0])}
                  />
                </label>
                {group.mediaFileId && (
                  <button
                    type="button"
                    onClick={() =>
                      setGroups((prev) =>
                        prev.map((g, i) =>
                          i === gi ? { ...g, mediaFileId: null, mediaFileName: null } : g,
                        ),
                      )
                    }
                    title={t.common.delete}
                    aria-label={t.common.delete}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                {groups.length > 1 && (
                  <Button
                    size="small"
                    variation="link"
                    onClick={() => setGroups((prev) => prev.filter((_, i) => i !== gi))}
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                )}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <TextField
                label={t.exercises.sectionTitle}
                value={group.title}
                onChange={(e) =>
                  setGroups((prev) =>
                    prev.map((g, i) => (i === gi ? { ...g, title: e.target.value } : g)),
                  )
                }
              />
              <TextField
                label={t.exercises.sectionInstructions}
                value={group.instructions}
                onChange={(e) =>
                  setGroups((prev) =>
                    prev.map((g, i) => (i === gi ? { ...g, instructions: e.target.value } : g)),
                  )
                }
              />
            </div>
            <div className="mt-3">
              <TextAreaField
                label={t.exercises.passageOptional}
                rows={3}
                placeholder={t.exercises.passagePh}
                value={group.passageText}
                onChange={(e) =>
                  setGroups((prev) =>
                    prev.map((g, i) => (i === gi ? { ...g, passageText: e.target.value } : g)),
                  )
                }
              />
            </div>

            <div className="mt-5 space-y-4">
              {group.questions.map((q, qi) => (
                <div key={qi} className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#1D4E89] dark:text-[#60A5FA]">
                      {t.exercises.questionLabel} {qi + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <select
                        className="min-h-[40px] min-w-0 max-w-full rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1 text-xs font-semibold sm:min-h-0"
                        value={q.type}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setGroups((prev) =>
                            prev.map((g, i) =>
                              i === gi
                                ? {
                                    ...g,
                                    questions: g.questions.map((qq, j) =>
                                      j === qi
                                        ? {
                                            ...qq,
                                            type: nextType,
                                            options:
                                              EDITABLE_OPTION_TYPES.has(nextType) &&
                                              qq.options.length === 0
                                                ? defaultOptions()
                                                : qq.options,
                                          }
                                        : qq,
                                    ),
                                  }
                                : g,
                            ),
                          );
                        }}
                      >
                        {QUESTION_TYPES.map((qt) => (
                          <option key={qt} value={qt}>
                            {qt.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                      {group.questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setGroups((prev) =>
                              prev.map((g, i) =>
                                i === gi
                                  ? { ...g, questions: g.questions.filter((_, j) => j !== qi) }
                                  : g,
                              ),
                            )
                          }
                          aria-label={t.common.delete}
                          className="flex h-9 w-9 items-center justify-center rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 sm:h-7 sm:w-7"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <TextAreaField
                    label={t.exercises.promptLabel}
                    rows={2}
                    placeholder={t.exercises.promptPh}
                    value={q.prompt}
                    onChange={(e) =>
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
                      )
                    }
                  />

                  {EDITABLE_OPTION_TYPES.has(q.type) && (
                    <div className="mt-3 space-y-2">
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt, oi) => (
                          <div key={`${oi}-${opt.key}`} className="flex items-center gap-2">
                            <input
                              type="text"
                              className="min-h-[40px] w-11 rounded-lg border border-vibe-border bg-vibe-surface px-2 py-1 text-center font-mono text-xs font-bold text-vibe-sub sm:min-h-0"
                              value={opt.key}
                              aria-label="Option key"
                              onChange={(e) =>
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
                                )
                              }
                            />
                            <input
                              type="text"
                              className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1.5 text-sm sm:min-h-0"
                              placeholder={`${t.exercises.optionPrefix} ${opt.key}`}
                              value={opt.label}
                              onChange={(e) =>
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
                                )
                              }
                            />
                            {q.options.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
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
                                  )
                                }
                                aria-label={t.common.delete}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-vibe-dim hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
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
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-dashed border-vibe-border px-2.5 py-1 text-xs font-semibold text-vibe-sub hover:border-[var(--vibe-primary,#1D4E89)] hover:text-vibe-ink"
                      >
                        <Plus className="h-3 w-3" /> {t.exercises.optionPrefix}
                      </button>
                    </div>
                  )}

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {!["FREE_WRITING", "SPEAKING_AUDIO", "FILE_UPLOAD"].includes(q.type) && (
                      <TextField
                        label={t.exercises.acceptedAnswersLabel}
                        placeholder={t.exercises.acceptedAnswersPh}
                        value={q.acceptedAnswersText}
                        onChange={(e) =>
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
                          )
                        }
                      />
                    )}
                    <TextField
                      label={t.exercises.maxWordsOptional}
                      type="number"
                      value={q.maxWords}
                      onChange={(e) =>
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
                        )
                      }
                    />
                    <TextField
                      label={t.exercises.pointsLabel}
                      type="number"
                      value={q.points}
                      onChange={(e) =>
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
                        )
                      }
                    />
                  </div>
                  <div className="mt-3">
                    <TextField
                      label={t.exercises.explanationOptional ?? "Explanation (optional)"}
                      placeholder={t.exercises.explanationOptional ?? "Explanation shown after grading"}
                      value={q.explanation}
                      onChange={(e) =>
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
                        )
                      }
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4">
              <Button
                size="small"
                onClick={() =>
                  setGroups((prev) =>
                    prev.map((g, i) =>
                      i === gi ? { ...g, questions: [...g.questions, blankQuestion()] } : g,
                    ),
                  )
                }
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {t.exercises.addQuestion}
              </Button>
            </div>
          </Card>
        ))}

        <Button
          onClick={() =>
            setGroups((prev) => [
              ...prev,
              {
                title: `Part ${prev.length + 1}`,
                instructions: "",
                passageText: "",
                mediaFileId: null,
                mediaFileName: null,
                questions: [blankQuestion()],
              },
            ])
          }
        >
          <Plus className="mr-1.5 h-4 w-4" />
          {t.exercises.addGroup}
        </Button>
      </div>

      <ModalDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={t.exercises.importModalTitle}
        subtitle={t.exercises.importModalSub}
        wide
      >
        <Flex direction="column" gap="1rem">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="small"
              variation={importFormat === "json" ? "primary" : undefined}
              onClick={() => {
                setImportFormat("json");
                setImportText(SAMPLE_IMPORT_JSON);
                setImportErrors([]);
              }}
            >
              JSON
            </Button>
            <Button
              size="small"
              variation={importFormat === "csv" ? "primary" : undefined}
              onClick={() => {
                setImportFormat("csv");
                setImportText(SAMPLE_IMPORT_CSV);
                setImportErrors([]);
              }}
            >
              CSV
            </Button>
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
          <Flex justifyContent="space-between" alignItems="center" wrap="wrap" gap="0.5rem">
            <Text fontSize="0.78rem" variation="tertiary">
              {t.exercises.importAutoCheck}
            </Text>
            <Flex gap="0.625rem" wrap="wrap">
              <Button onClick={() => setImportOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button variation="primary" onClick={handleRunImport}>
                {t.exercises.validateAppend}
              </Button>
            </Flex>
          </Flex>
        </Flex>
      </ModalDialog>
    </div>
  );
}
