"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Button, Card, Flex, Heading, Text, TextAreaField } from "@aws-amplify/ui-react";
import {
  CheckCircle2,
  Save,
  RotateCcw,
  Upload,
  FileDown,
  History,
  ArrowRight,
  Check,
  X,
} from "lucide-react";
import { AnnotatedTextWorkspace, AudioTimestampFeedback } from "./AnnotationWorkspace";
import { RubricPanel } from "./RubricPanel";
import { WRITING_TASK_2_RUBRIC } from "@/lib/ielts/rubrics";
import { computeWritingTaskBand } from "@/lib/ielts/band-conversion";
import type { AnnotationSpan } from "@/lib/grading/annotations";
import { countWords } from "@/lib/ielts/answer-grader";
import { diffWords } from "@/lib/grading/text-diff";
import { StatusBadge } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateTime } from "@/lib/utils";

interface GraderProps {
  submissionId: string;
  studentName: string;
  assignmentTitle: string;
  classroomTitle: string;
  status: string;
  attachedFile?: { id: string; originalName: string } | null;
  nextPendingHref: string | null;
  answers: Array<{
    questionId: string;
    questionNumber: number | null;
    type: string;
    prompt: string;
    points: number;
    responseText: string;
    selectedOptions: string[];
    acceptedAnswers: string[];
    autoIsCorrect: boolean | null;
    autoScore: number | null;
    overrideScore: number | null;
    overrideNote: string | null;
    fileAssetId: string | null;
    fileOriginalName: string | null;
    previousText?: string | null;
  }>;
  initialRubric: Record<string, number> | null;
  initialFeedback: string;
  initialCorrectedFile?: { id: string; originalName: string } | null;
  initialManualScore?: number | null;
  initialMaxScore?: number | null;
  initialAnnotations: AnnotationSpan[];
  revisions: Array<{ id: string; action: string; note: string | null; graderName: string; createdAt: string }>;
}

export function ExerciseGraderClient({
  submissionId,
  studentName,
  assignmentTitle,
  classroomTitle,
  status,
  attachedFile = null,
  nextPendingHref,
  answers,
  initialRubric,
  initialFeedback,
  initialCorrectedFile = null,
  initialManualScore = null,
  initialMaxScore = null,
  initialAnnotations,
  revisions,
}: GraderProps) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [annotations, setAnnotations] = useState<AnnotationSpan[]>(initialAnnotations);
  const [rubric, setRubric] = useState<Record<string, number>>(
    initialRubric ?? {
      taskAchievement: 6,
      coherenceCohesion: 6,
      lexicalResource: 6,
      grammaticalRange: 6,
    },
  );
  const [overrides, setOverrides] = useState<Record<string, { score: number; note: string }>>(() => {
    const map: Record<string, { score: number; note: string }> = {};
    for (const a of answers) {
      if (a.overrideScore != null) {
        map[a.questionId] = { score: a.overrideScore, note: a.overrideNote ?? "" };
      }
    }
    return map;
  });
  const [overallFeedback, setOverallFeedback] = useState(initialFeedback);
  const [note, setNote] = useState("");
  const [correctedFileId, setCorrectedFileId] = useState<string | null>(initialCorrectedFile?.id ?? null);
  const [correctedName, setCorrectedName] = useState<string | null>(
    initialCorrectedFile?.originalName ?? null,
  );
  const [manualScoreInput, setManualScoreInput] = useState<string>(
    initialManualScore != null ? String(initialManualScore) : "",
  );
  const [manualMaxInput, setManualMaxInput] = useState<string>(
    initialMaxScore != null ? String(initialMaxScore) : "10",
  );
  const [dirty, setDirty] = useState(false);
  const [showDiffIds, setShowDiffIds] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasWriting = answers.some((a) => a.type === "FREE_WRITING");
  const computedBand = hasWriting
    ? computeWritingTaskBand({
        taskAchievement: rubric.taskAchievement,
        coherenceCohesion: rubric.coherenceCohesion,
        lexicalResource: rubric.lexicalResource,
        grammaticalRange: rubric.grammaticalRange,
      })
    : null;

  const objectiveSummary = useMemo(() => {
    let score = 0;
    let max = 0;
    for (const a of answers) {
      if (a.autoIsCorrect == null) continue;
      max += a.points;
      score += overrides[a.questionId]?.score ?? a.autoScore ?? 0;
    }
    return { score, max };
  }, [answers, overrides]);

  const hasNonWritingManual = answers.some((a) => a.type === "SPEAKING_AUDIO" || a.type === "FILE_UPLOAD");
  const showManualScoreBox = !hasWriting && (objectiveSummary.max === 0 || hasNonWritingManual);

  const diffsByQuestionId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof diffWords>>();
    for (const ans of answers) {
      if (showDiffIds[ans.questionId] && ans.previousText != null && ans.previousText !== ans.responseText) {
        map.set(ans.questionId, diffWords(ans.previousText, ans.responseText));
      }
    }
    return map;
  }, [answers, showDiffIds]);

  async function uploadCorrected(file: File | undefined) {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("category", "CORRECTED_FILE");
    const res = await fetch("/api/files/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (res.ok) {
      setCorrectedFileId(data.file.id);
      setCorrectedName(data.file.originalName);
      setDirty(true);
    } else {
      setError(data.error ?? t.grading.uploadFailed);
    }
  }

  const save = useCallback(
    async (action: "DRAFT_SAVED" | "PUBLISHED" | "REVISION_REQUESTED", goNext = false) => {
      setBusy(true);
      setError(null);
      setMessage(null);
      try {
        const parsedManualScore =
          manualScoreInput.trim() !== "" && Number.isFinite(Number(manualScoreInput))
            ? Number(manualScoreInput)
            : null;
        const parsedManualMax =
          manualMaxInput.trim() !== "" && Number.isFinite(Number(manualMaxInput)) && Number(manualMaxInput) > 0
            ? Number(manualMaxInput)
            : null;
        const effectiveOverallScore = hasWriting
          ? objectiveSummary.max > 0 && computedBand != null
            ? Number((objectiveSummary.score + computedBand).toFixed(1))
            : computedBand
          : showManualScoreBox && parsedManualScore != null
            ? Number((objectiveSummary.score + parsedManualScore).toFixed(1))
            : objectiveSummary.max > 0
              ? objectiveSummary.score
              : null;
        const effectiveMaxScore = hasWriting
          ? objectiveSummary.max > 0
            ? objectiveSummary.max + 9
            : 9
          : showManualScoreBox && parsedManualMax != null
            ? objectiveSummary.max + parsedManualMax
            : objectiveSummary.max > 0
              ? objectiveSummary.max
              : null;

        const res = await fetch(`/api/submissions/${submissionId}/grade`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            overallFeedback,
            overallScore: effectiveOverallScore,
            maxScore: effectiveMaxScore,
            note: note.trim() || undefined,
            rubricScores: hasWriting ? rubric : null,
            correctedFileId: correctedFileId ?? undefined,
            overrides: Object.entries(overrides).map(([questionId, ov]) => ({
              questionId,
              overrideScore: ov.score,
              overrideNote: ov.note || undefined,
            })),
            annotations: annotations.map((a) => ({
              targetKey: a.targetKey,
              startOffset: a.startOffset,
              endOffset: a.endOffset,
              quoteText: a.quoteText,
              audioTimeSec: a.audioTimeSec,
              category: a.category,
              severity: a.severity,
              comment: a.comment,
              suggestion: a.suggestion,
              replyAudioFileId: a.replyAudioFileId ?? null,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? t.grading.saveGradeFailed);
          return;
        }
        setDirty(false);
        setNote("");
        if (goNext && nextPendingHref) {
          router.push(nextPendingHref);
          router.refresh();
          return;
        }
        setMessage(
          action === "PUBLISHED"
            ? t.grading.gradePublishedMsg
            : action === "REVISION_REQUESTED"
              ? t.grading.revisionRequestedMsg
              : t.grading.draftSavedMsg,
        );
        router.refresh();
      } finally {
        setBusy(false);
      }
    },
    [
      submissionId,
      overallFeedback,
      hasWriting,
      computedBand,
      objectiveSummary,
      showManualScoreBox,
      manualScoreInput,
      manualMaxInput,
      note,
      rubric,
      correctedFileId,
      overrides,
      annotations,
      nextPendingHref,
      router,
      t.grading.gradePublishedMsg,
      t.grading.revisionRequestedMsg,
      t.grading.draftSavedMsg,
      t.grading.saveGradeFailed,
    ],
  );

  // Ctrl+S / Cmd+S shortcut to save draft
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save("DRAFT_SAVED");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <StatusBadge status={status} />
            <span className="text-xs font-semibold text-vibe-sub">{classroomTitle}</span>
            {dirty && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {t.grading.unsavedChanges}
              </span>
            )}
          </div>
          <Heading level={2} className="break-words text-xl font-extrabold sm:text-2xl">
            {studentName} — {assignmentTitle}
          </Heading>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button size="small" isLoading={busy} onClick={() => save("DRAFT_SAVED")}>
            <Save className="mr-1.5 h-3.5 w-3.5" /> {t.grading.saveDraft}
          </Button>
          <Button size="small" isLoading={busy} onClick={() => save("REVISION_REQUESTED")}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> {t.grading.requestRevision}
          </Button>
          <Button size="small" variation="primary" isLoading={busy} onClick={() => save("PUBLISHED")}>
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> {t.grading.publishGrade}
          </Button>
          {nextPendingHref && (
            <Button
              size="small"
              variation="primary"
              isLoading={busy}
              onClick={() => save("PUBLISHED", true)}
            >
              {t.grading.publishAndNext} <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {objectiveSummary.max > 0 && (
        <Card variation="outlined" padding="0.875rem">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-vibe-sub">
              {t.grading.objectiveScoreLabel}
            </span>
            <span className="font-mono text-base font-extrabold text-[#1D4E89] dark:text-[#60A5FA]">
              {objectiveSummary.score} / {objectiveSummary.max}
            </span>
          </div>
        </Card>
      )}

      {attachedFile && (
        <Card variation="outlined" padding="0.875rem">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-vibe-sub">{t.grading.attachedFileLabel}</span>
            <a
              href={`/api/files/${attachedFile.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-[#1D4E89] underline sm:min-h-0"
            >
              <FileDown className="h-3.5 w-3.5 shrink-0" />
              <span className="break-all">{attachedFile.originalName}</span>
            </a>
          </div>
        </Card>
      )}

      {error && <Alert variation="error">{error}</Alert>}
      {message && <Alert variation="success">{message}</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {answers.map((ans) => {
            const ov = overrides[ans.questionId];
            const effectiveScore = ov?.score ?? ans.autoScore ?? 0;
            const isWriting = ans.type === "FREE_WRITING";
            const wc = isWriting ? countWords(ans.responseText) : 0;

            return (
              <Card key={ans.questionId} variation="outlined" padding="1.25rem">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#1D4E89] dark:text-[#60A5FA]">
                    Q{ans.questionNumber ?? ""} · {ans.type.replace(/_/g, " ")}
                  </span>
                  {isWriting ? (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-vibe-muted px-2.5 py-0.5 font-mono text-xs font-semibold text-vibe-sub">
                      {wc} {t.exercises.wordsUnit}
                    </span>
                  ) : ans.autoIsCorrect != null ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          effectiveScore >= ans.points
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                        }`}
                      >
                        {ov ? t.grading.overrideLabel : t.grading.autoLabel}: {effectiveScore}/{ans.points}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOverrides((p) => ({
                            ...p,
                            [ans.questionId]: { score: ans.points, note: p[ans.questionId]?.note ?? t.grading.acceptedByTeacher },
                          }));
                          setDirty(true);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 sm:h-7 sm:w-7"
                        title={t.grading.overrideCorrectTitle}
                        aria-label={t.grading.overrideCorrectTitle}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOverrides((p) => ({
                            ...p,
                            [ans.questionId]: { score: 0, note: p[ans.questionId]?.note ?? t.grading.markedIncorrectByTeacher },
                          }));
                          setDirty(true);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded border border-red-300 text-red-700 hover:bg-red-50 sm:h-7 sm:w-7"
                        title={t.grading.overrideIncorrectTitle}
                        aria-label={t.grading.overrideIncorrectTitle}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
                <p className="mb-3 text-sm font-semibold">{ans.prompt}</p>

                {isWriting ? (
                  <div className="space-y-3">
                    {ans.previousText != null && ans.previousText !== ans.responseText && (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() =>
                            setShowDiffIds((p) => ({ ...p, [ans.questionId]: !p[ans.questionId] }))
                          }
                          className="rounded-md border border-[var(--vibe-secondary,#0E7490)]/40 bg-[var(--vibe-secondary,#0E7490)]/10 px-2.5 py-1 text-[11px] font-bold text-[var(--vibe-secondary,#0E7490)] hover:opacity-85"
                        >
                          {showDiffIds[ans.questionId] ? t.grading.hideDiff : t.grading.comparePrevDraft}
                        </button>
                        {showDiffIds[ans.questionId] && (
                          <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-4 text-sm leading-relaxed">
                            {(diffsByQuestionId.get(ans.questionId) ?? []).map((tok, ti) => (
                              <span
                                key={ti}
                                className={
                                  tok.type === "add"
                                    ? "rounded bg-emerald-200/70 px-0.5 text-emerald-950 dark:bg-emerald-900/60 dark:text-emerald-100"
                                    : tok.type === "remove"
                                      ? "rounded bg-rose-200/70 px-0.5 text-rose-950 line-through dark:bg-rose-900/50 dark:text-rose-200"
                                      : ""
                                }
                              >
                                {tok.text}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    <AnnotatedTextWorkspace
                      text={ans.responseText}
                      targetKey={`answer:${ans.questionId}`}
                      annotations={annotations}
                      editable
                      onAddAnnotation={(ann) => {
                        setAnnotations((prev) => [...prev, { ...ann, id: crypto.randomUUID() }]);
                        setDirty(true);
                      }}
                      onUpdateAnnotation={(id, patch) => {
                        setAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
                        setDirty(true);
                      }}
                      onRemoveAnnotation={(id) => {
                        setAnnotations((prev) => prev.filter((a) => a.id !== id));
                        setDirty(true);
                      }}
                    />
                  </div>
                ) : ans.type === "SPEAKING_AUDIO" && ans.fileAssetId ? (
                  <AudioTimestampFeedback
                    audioFileId={ans.fileAssetId}
                    targetKey={`answer:${ans.questionId}`}
                    label={ans.fileOriginalName ?? t.grading.studentRecording}
                    annotations={annotations}
                    editable
                    onAddAnnotation={(ann) => {
                      setAnnotations((prev) => [...prev, { ...ann, id: crypto.randomUUID() }]);
                      setDirty(true);
                    }}
                    onRemoveAnnotation={(id) => {
                      setAnnotations((prev) => prev.filter((a) => a.id !== id));
                      setDirty(true);
                    }}
                  />
                ) : ans.type === "FILE_UPLOAD" && ans.fileAssetId ? (
                  <a
                    href={`/api/files/${ans.fileAssetId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs font-semibold text-[#1D4E89] hover:bg-vibe-muted sm:min-h-0"
                  >
                    <FileDown className="h-3.5 w-3.5 shrink-0" />
                    <span className="break-all">{ans.fileOriginalName ?? t.grading.attachedFileLabel}</span>
                  </a>
                ) : (
                  <div className="space-y-2 text-sm">
                    <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                      <span className="font-semibold">{t.grading.studentLabel}: </span>
                      {ans.selectedOptions.length > 0
                        ? ans.selectedOptions.join(", ")
                        : ans.responseText || <em className="text-vibe-dim">{t.grading.noAnswer}</em>}
                    </div>
                    {ans.acceptedAnswers.length > 0 && (
                      <div className="text-xs text-vibe-sub">
                        <strong>{t.grading.acceptedKeyLabel}:</strong> {ans.acceptedAnswers.join(" / ")}
                      </div>
                    )}
                    {ov && (
                      <input
                        type="text"
                        className="w-full rounded-lg border border-amber-300 bg-amber-50/50 px-2.5 py-1.5 text-xs dark:bg-amber-950/20"
                        placeholder={t.grading.overrideNotePh}
                        value={ov.note}
                        onChange={(e) => {
                          setOverrides((p) => ({
                            ...p,
                            [ans.questionId]: { ...p[ans.questionId], note: e.target.value },
                          }));
                          setDirty(true);
                        }}
                      />
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>

        <div className="space-y-4">
          {hasWriting && (
            <RubricPanel
              title={t.grading.rubricWritingTitle}
              criteria={WRITING_TASK_2_RUBRIC}
              scores={rubric}
              computedBand={computedBand}
              onChange={(key, val) => {
                setRubric((prev) => ({ ...prev, [key]: val }));
                setDirty(true);
              }}
            />
          )}

          {showManualScoreBox && (
            <Card variation="outlined" padding="1rem">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                {t.grading.manualScoreLabel ?? "Manual Score"}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-vibe-sub">
                    {t.exercises.pointsLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={manualScoreInput}
                    onChange={(e) => {
                      setManualScoreInput(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-vibe-sub">
                    Max
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={0.5}
                    value={manualMaxInput}
                    onChange={(e) => {
                      setManualMaxInput(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 font-mono text-sm"
                  />
                </div>
              </div>
            </Card>
          )}

          <Card variation="outlined" padding="1rem">
            <Flex direction="column" gap="0.75rem">
              <TextAreaField
                label={t.grading.overallFeedbackLabel}
                rows={4}
                placeholder={t.grading.overallFeedbackPh}
                value={overallFeedback}
                onChange={(e) => {
                  setOverallFeedback(e.target.value);
                  setDirty(true);
                }}
              />
              <TextAreaField
                label={t.grading.revisionNoteLabel}
                rows={2}
                placeholder={t.grading.revisionNotePh}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <label className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs font-semibold hover:bg-vibe-muted">
                <Upload className="h-3.5 w-3.5" />
                {correctedName ?? t.grading.attachAnnotatedFile}
                <input
                  type="file"
                  accept=".pdf,.docx,.png,.jpg,.jpeg,.txt"
                  className="hidden"
                  onChange={(e) => uploadCorrected(e.target.files?.[0])}
                />
              </label>
            </Flex>
          </Card>

          {revisions.length > 0 && (
            <Card variation="outlined" padding="1rem">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                <History className="h-3.5 w-3.5" /> {t.grading.revisionHistory}
              </div>
              <div className="space-y-2 text-xs">
                {revisions.map((r) => (
                  <div key={r.id} className="rounded border border-vibe-border bg-vibe-canvas p-2">
                    <div className="font-bold">{r.action.replace(/_/g, " ")}</div>
                    <Text fontSize="0.72rem" variation="tertiary">
                      {r.graderName} · {formatDateTime(r.createdAt, locale)}
                    </Text>
                    {r.note && <div className="mt-1 text-vibe-sub">{r.note}</div>}
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Link
            href="/grading"
            className="block py-2 text-center text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
          >
            {t.grading.backToQueue}
          </Link>
        </div>
      </div>
    </div>
  );
}
