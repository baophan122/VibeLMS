"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Button, Card, Flex, Heading, Text, TextAreaField } from "@aws-amplify/ui-react";
import {
  CheckCircle2,
  Save,
  RotateCcw,
  Trash2,
  Upload,
  FileDown,
  History,
  ArrowRight,
  Check,
  X,
} from "lucide-react";
import {
  AnnotatedTextWorkspace,
  AudioTimestampFeedback,
  type GradingSnippet,
} from "./AnnotationWorkspace";
import { RubricPanel } from "./RubricPanel";
import { WRITING_TASK_2_RUBRIC } from "@/lib/ielts/rubrics";
import { computeWritingTaskBand } from "@/lib/ielts/band-conversion";
import { formatExpectedAnswerDisplay } from "@/lib/ielts/exam-policy";
import type { AnnotationSpan } from "@/lib/grading/annotations";
import { countWords } from "@/lib/ielts/answer-grader";
import { diffWords } from "@/lib/grading/text-diff";
import { StatusBadge } from "@/components/ui";
import { MarkdownContent } from "@/components/ui/MarkdownContent";
import { VibeMediaPlayer } from "@/components/media/VibeMediaPlayer";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit, revisionActionLabel } from "@/lib/i18n/helpers";
import { formatDateTime } from "@/lib/utils";

interface GraderGroupMeta {
  id: string;
  title: string;
  instructions: string;
  passageText: string | null;
  mediaFile: { id: string; originalName: string; mimeType: string } | null;
  questionIds: string[];
}

interface GraderProps {
  submissionId: string;
  studentName: string;
  assignmentTitle: string;
  classroomTitle: string;
  status: string;
  attachedFile?: { id: string; originalName: string } | null;
  nextPendingHref: string | null;
  transcriptionEnabled?: boolean;
  groups?: GraderGroupMeta[];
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
  initialManualMax?: number | null;
  initialSnippets?: GradingSnippet[];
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
  transcriptionEnabled = true,
  groups,
  answers,
  initialRubric,
  initialFeedback,
  initialCorrectedFile = null,
  initialManualScore = null,
  initialManualMax = null,
  initialSnippets = [],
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
  const [clearedOverrideIds, setClearedOverrideIds] = useState<string[]>([]);
  const [overallFeedback, setOverallFeedback] = useState(initialFeedback);
  const [note, setNote] = useState("");
  const [correctedFileId, setCorrectedFileId] = useState<string | null>(initialCorrectedFile?.id ?? null);
  const [correctedName, setCorrectedName] = useState<string | null>(
    initialCorrectedFile?.originalName ?? null,
  );
  const configuredNonWritingManualMax = useMemo(
    () =>
      answers.reduce(
        (sum, a) =>
          a.type === "SPEAKING_AUDIO" || a.type === "FILE_UPLOAD"
            ? sum + (Number.isFinite(a.points) ? a.points : 0)
            : sum,
        0,
      ),
    [answers],
  );
  const [manualScoreInput, setManualScoreInput] = useState<string>(
    initialManualScore != null ? String(initialManualScore) : "",
  );
  const [manualMaxInput, setManualMaxInput] = useState<string>(
    initialManualMax != null
      ? String(initialManualMax)
      : String(configuredNonWritingManualMax > 0 ? configuredNonWritingManualMax : 10),
  );
  const [snippets, setSnippets] = useState<GradingSnippet[]>(initialSnippets);
  const [dirty, setDirty] = useState(false);
  const [showDiffIds, setShowDiffIds] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const savingRef = useRef(false);
  const uploadingRef = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manualScoreSubmitError, setManualScoreSubmitError] = useState<string | null>(null);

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
  const showManualScoreBox = hasNonWritingManual || (!hasWriting && objectiveSummary.max === 0);

  const manualMaxNum = Number(manualMaxInput);
  const hasValidManualMax =
    manualMaxInput.trim() !== "" && Number.isFinite(manualMaxNum) && manualMaxNum > 0;
  const manualMaxInvalid = showManualScoreBox && manualMaxInput.trim() !== "" && !hasValidManualMax;
  const liveManualBoundsError = useMemo(() => {
    if (!showManualScoreBox) return null;
    if (manualScoreInput.trim() === "") {
      return manualMaxInvalid
        ? t.grading.manualScoreBoundsError.replace("{max}", "0")
        : null;
    }
    const parsedScore = Number(manualScoreInput);
    const maxBound = hasValidManualMax ? manualMaxNum : 0;
    if (!Number.isFinite(parsedScore) || !hasValidManualMax || parsedScore < 0 || parsedScore > maxBound) {
      return t.grading.manualScoreBoundsError.replace("{max}", String(maxBound));
    }
    return null;
  }, [showManualScoreBox, manualScoreInput, manualMaxInvalid, hasValidManualMax, manualMaxNum, t.grading.manualScoreBoundsError]);
  const manualScoreErrorMsg = liveManualBoundsError ?? manualScoreSubmitError;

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
    if (!file || uploadingRef.current || savingRef.current) return;
    uploadingRef.current = true;
    setUploadingFile(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", "CORRECTED_FILE");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.file?.id) {
        setCorrectedFileId(data.file.id);
        setCorrectedName(data.file.originalName);
        setDirty(true);
      } else {
        setError(data?.error ?? t.grading.uploadFailed);
      }
    } catch {
      setError(t.grading.uploadFailed);
    } finally {
      uploadingRef.current = false;
      setUploadingFile(false);
    }
  }

  const save = useCallback(
    async (action: "DRAFT_SAVED" | "PUBLISHED" | "REVISION_REQUESTED", goNext = false) => {
      if (savingRef.current) return;
      savingRef.current = true;
      setBusy(true);
      setError(null);
      setManualScoreSubmitError(null);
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

        if (action === "PUBLISHED" && showManualScoreBox && parsedManualScore === null) {
          setManualScoreSubmitError(t.grading.manualScoreRequiredError);
          setError(t.grading.manualScoreRequiredError);
          return;
        }
        if (showManualScoreBox && parsedManualScore !== null) {
          const maxBound = parsedManualMax ?? 0;
          if (parsedManualMax === null || parsedManualScore < 0 || parsedManualScore > maxBound) {
            const boundsMsg = t.grading.manualScoreBoundsError.replace("{max}", String(maxBound));
            setManualScoreSubmitError(boundsMsg);
            setError(boundsMsg);
            return;
          }
        }
        if (action === "PUBLISHED" && hasWriting && computedBand === null) {
          setError(t.grading.manualScoreRequiredError);
          return;
        }
        const writingScorePart = hasWriting && computedBand != null ? computedBand : 0;
        const writingMaxPart = hasWriting ? 9 : 0;
        const manualScorePart =
          showManualScoreBox && parsedManualScore != null ? parsedManualScore : 0;
        const manualMaxPart =
          showManualScoreBox && parsedManualMax != null ? parsedManualMax : 0;
        const hasAnyScore =
          (hasWriting && computedBand != null) ||
          (showManualScoreBox && parsedManualScore != null) ||
          objectiveSummary.max > 0;
        const effectiveOverallScore = hasAnyScore
          ? Number((objectiveSummary.score + writingScorePart + manualScorePart).toFixed(1))
          : null;
        const rawMaxTotal = objectiveSummary.max + writingMaxPart + manualMaxPart;
        const effectiveMaxScore =
          rawMaxTotal > 0 ? Number(rawMaxTotal.toFixed(1)) : null;

        const res = await fetch(`/api/submissions/${submissionId}/grade`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            overallFeedback,
            overallScore: effectiveOverallScore,
            maxScore: effectiveMaxScore,
            manualScore: showManualScoreBox ? parsedManualScore : null,
            manualMax: showManualScoreBox ? parsedManualMax : null,
            note: note.trim() || undefined,
            rubricScores: hasWriting ? rubric : null,
            correctedFileId: correctedFileId ?? null,
            overrides: Object.entries(overrides).map(([questionId, ov]) => ({
              questionId,
              overrideScore: ov.score,
              overrideNote: ov.note || undefined,
            })),
            clearedOverrideIds,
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
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data?.error ?? t.grading.saveGradeFailed);
          return;
        }
        setDirty(false);
        setClearedOverrideIds([]);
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
      } catch {
        setError(t.grading.saveGradeFailed);
      } finally {
        savingRef.current = false;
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
      clearedOverrideIds,
      annotations,
      nextPendingHref,
      router,
      t.grading.gradePublishedMsg,
      t.grading.revisionRequestedMsg,
      t.grading.draftSavedMsg,
      t.grading.saveGradeFailed,
      t.grading.manualScoreRequiredError,
      t.grading.manualScoreBoundsError,
    ],
  );

  // Warn on page unload when there are unsaved grading changes
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const answerById = useMemo(() => new Map(answers.map((a) => [a.questionId, a])), [answers]);
  const groupedBlocks: Array<{ group: GraderGroupMeta | null; items: typeof answers }> = useMemo(() => {
    if (!groups || groups.length === 0) return [{ group: null, items: answers }];
    return groups.map((g) => ({
      group: g,
      items: g.questionIds
        .map((id) => answerById.get(id))
        .filter((x): x is (typeof answers)[number] => Boolean(x)),
    }));
  }, [groups, answers, answerById]);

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

  // Ctrl+S / Cmd+S shortcut to save draft
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!busy && !savingRef.current) {
          void save("DRAFT_SAVED");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save, busy]);

  return (
    <div className="space-y-6">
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
          <Heading level={1} className="break-words text-xl font-extrabold sm:text-2xl">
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
            <span className="font-mono font-tabular text-base font-extrabold text-vibe-brand">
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
              className="vibe-link inline-flex min-h-[40px] items-center gap-1.5 underline sm:min-h-0"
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
          {groupedBlocks.map(({ group, items }, blockIdx) => (
            <div key={group?.id ?? `block-${blockIdx}`} className="space-y-4">
              {group && (groupedBlocks.length > 1 || group.instructions || group.passageText || group.mediaFile) && (
                <Card variation="outlined" padding="1.25rem">
                  <Heading level={5} className="font-bold">
                    {group.title}
                  </Heading>
                  {group.instructions && (
                    <div className="mt-1 text-xs text-vibe-sub">
                      <MarkdownContent content={group.instructions} />
                    </div>
                  )}
                  {group.mediaFile && (
                    <div className="mt-3">
                      {group.mediaFile.mimeType.startsWith("audio/") ? (
                        <VibeMediaPlayer
                          kind="audio"
                          src={`/api/files/${group.mediaFile.id}`}
                          mimeType={group.mediaFile.mimeType}
                          title={group.mediaFile.originalName}
                        />
                      ) : group.mediaFile.mimeType.startsWith("image/") ? (
                        <VibeZoomableImage
                          src={`/api/files/${group.mediaFile.id}`}
                          alt={group.mediaFile.originalName}
                          className="max-h-72 w-full rounded-lg border border-vibe-border object-contain"
                          containerClassName="w-full"
                        />
                      ) : (
                        <a
                          href={`/api/files/${group.mediaFile.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="vibe-link inline-flex min-h-[40px] items-center gap-1.5 text-xs underline sm:min-h-0"
                        >
                          <FileDown className="h-3.5 w-3.5" /> {group.mediaFile.originalName}
                        </a>
                      )}
                    </div>
                  )}
                  {group.passageText && (
                    <div className="prose-reading mt-3 break-words rounded-xl border border-vibe-border bg-vibe-canvas p-4 text-[15px]">
                      <MarkdownContent content={group.passageText} />
                    </div>
                  )}
                </Card>
              )}
              {items.map((ans) => {
            const ov = overrides[ans.questionId];
            const effectiveScore = ov?.score ?? ans.autoScore ?? 0;
            const isWriting = ans.type === "FREE_WRITING";
            const wc = isWriting ? countWords(ans.responseText) : 0;
            const expectedDisplay = formatExpectedAnswerDisplay(ans.type, ans.acceptedAnswers);

            return (
              <Card key={ans.questionId} variation="outlined" padding="1.25rem">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-tabular text-xs font-bold text-vibe-brand">
                    <span className="font-mono">Q{ans.questionNumber ?? ""}</span> · {questionTypeLabels[ans.type] ?? ans.type.replace(/_/g, " ")}
                  </span>
                  {isWriting ? (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-vibe-muted px-2.5 py-0.5 font-tabular text-xs font-semibold text-vibe-sub">
                      {wc}{" "}
                      {pickCountUnit(wc, t.exercises.wordUnitSingular, t.exercises.wordsUnit, locale)}
                    </span>
                  ) : ans.autoIsCorrect != null ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-tabular text-[11px] font-bold ${
                          effectiveScore >= ans.points
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                        }`}
                      >
                        {ov ? t.grading.overrideLabel : t.grading.autoLabel}:{" "}
                        <span className="font-mono">
                          {effectiveScore}/{ans.points}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setClearedOverrideIds((ids) => ids.filter((id) => id !== ans.questionId));
                          setOverrides((p) => ({
                            ...p,
                            [ans.questionId]: { score: ans.points, note: p[ans.questionId]?.note ?? t.grading.acceptedByTeacher },
                          }));
                          setDirty(true);
                        }}
                        className="vibe-icon-btn vibe-icon-btn-sm border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
                        title={t.grading.overrideCorrectTitle}
                        aria-label={t.grading.overrideCorrectTitle}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setClearedOverrideIds((ids) => ids.filter((id) => id !== ans.questionId));
                          setOverrides((p) => ({
                            ...p,
                            [ans.questionId]: { score: 0, note: p[ans.questionId]?.note ?? t.grading.markedIncorrectByTeacher },
                          }));
                          setDirty(true);
                        }}
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                        title={t.grading.overrideIncorrectTitle}
                        aria-label={t.grading.overrideIncorrectTitle}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      {ans.points > 1 && (
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={ans.points}
                          step={0.5}
                          aria-label={`${t.grading.overrideLabel} Q${ans.questionNumber ?? ""}`}
                          value={ov ? String(ov.score) : ""}
                          placeholder={String(ans.autoScore ?? 0)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === "") return;
                            const num = Math.max(0, Math.min(ans.points, Number(raw)));
                            if (!Number.isFinite(num)) return;
                            setClearedOverrideIds((ids) => ids.filter((id) => id !== ans.questionId));
                            setOverrides((p) => ({
                              ...p,
                              [ans.questionId]: { score: num, note: p[ans.questionId]?.note ?? "" },
                            }));
                            setDirty(true);
                          }}
                          className="vibe-input vibe-input-sm w-16 text-center font-mono font-tabular"
                        />
                      )}
                      {ov && (
                        <button
                          type="button"
                          onClick={() => {
                            setOverrides((p) => {
                              const copy = { ...p };
                              delete copy[ans.questionId];
                              return copy;
                            });
                            setClearedOverrideIds((ids) =>
                              ids.includes(ans.questionId) ? ids : [...ids, ans.questionId],
                            );
                            setDirty(true);
                          }}
                          className="vibe-btn-secondary vibe-btn-sm"
                          title={t.grading.clearOverrideTitle}
                        >
                          {t.grading.clearOverrideBtn}
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
                <div className="mb-3 break-words text-sm font-semibold">
                  <MarkdownContent content={ans.prompt} inline />
                </div>

                {isWriting ? (
                  <div className="space-y-3">
                    {ans.previousText != null && ans.previousText !== ans.responseText && (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() =>
                            setShowDiffIds((p) => ({ ...p, [ans.questionId]: !p[ans.questionId] }))
                          }
                          className="vibe-btn-secondary vibe-btn-sm"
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
                      snippets={snippets}
                      onSnippetsChange={setSnippets}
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
                    transcriptionEnabled={transcriptionEnabled}
                    onAddAnnotation={(ann) => {
                      setAnnotations((prev) => [...prev, { ...ann, id: crypto.randomUUID() }]);
                      setDirty(true);
                    }}
                    onUpdateAnnotation={(id, patch) => {
                      setAnnotations((prev) =>
                        prev.map((a) => (a.id === id ? { ...a, ...patch } : a)),
                      );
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
                    className="vibe-btn-secondary vibe-btn-sm max-w-full min-w-0"
                  >
                    <FileDown className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{ans.fileOriginalName ?? t.grading.attachedFileLabel}</span>
                  </a>
                ) : (
                  <div className="space-y-2 text-sm">
                    <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                      <span className="font-semibold">{t.grading.studentLabel}: </span>
                      {ans.selectedOptions.length > 0
                        ? ans.selectedOptions.join(", ")
                        : ans.responseText || <em className="text-vibe-dim">{t.grading.noAnswer}</em>}
                    </div>
                    {expectedDisplay && (
                      <div className="text-xs text-vibe-sub">
                        <strong>{t.grading.acceptedKeyLabel}:</strong> {expectedDisplay}
                      </div>
                    )}
                    {ov && (
                      <input
                        type="text"
                        enterKeyHint="send"
                        aria-label={t.grading.overrideNotePh}
                        className="vibe-input vibe-input-sm border-amber-300 bg-amber-50/50 dark:border-amber-700/60 dark:bg-amber-950/20"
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
          ))}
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
                {t.grading.manualScoreLabel}
              </div>
              <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0">
                <div>
                  <label htmlFor="manual-score-points" className="mb-1 block text-[11px] font-semibold text-vibe-sub">
                    {t.exercises.pointsLabel}
                  </label>
                  <input
                    id="manual-score-points"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={Number(manualMaxInput) > 0 ? Number(manualMaxInput) : undefined}
                    step={0.5}
                    aria-invalid={Boolean(manualScoreErrorMsg)}
                    aria-describedby={manualScoreErrorMsg ? "manual-score-error" : undefined}
                    value={manualScoreInput}
                    onChange={(e) => {
                      setManualScoreInput(e.target.value);
                      setManualScoreSubmitError(null);
                      setDirty(true);
                    }}
                    className={`vibe-input font-mono font-tabular ${
                      manualScoreErrorMsg ? "border-red-500 dark:border-red-500" : ""
                    }`}
                  />
                </div>
                <div>
                  <label htmlFor="manual-score-max" className="mb-1 block text-[11px] font-semibold text-vibe-sub">
                    {t.grading.maxLabel}
                  </label>
                  <input
                    id="manual-score-max"
                    type="number"
                    inputMode="decimal"
                    min={1}
                    step={0.5}
                    aria-invalid={manualMaxInvalid || Boolean(liveManualBoundsError && !hasValidManualMax)}
                    aria-describedby={manualScoreErrorMsg ? "manual-score-error" : undefined}
                    value={manualMaxInput}
                    onChange={(e) => {
                      setManualMaxInput(e.target.value);
                      setManualScoreSubmitError(null);
                      setDirty(true);
                    }}
                    className={`vibe-input font-mono font-tabular ${
                      manualMaxInvalid || Boolean(liveManualBoundsError && !hasValidManualMax)
                        ? "border-red-500 dark:border-red-500"
                        : ""
                    }`}
                  />
                </div>
              </div>
              {manualScoreErrorMsg && (
                <p
                  id="manual-score-error"
                  role="alert"
                  className="mt-2 text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {manualScoreErrorMsg}
                </p>
              )}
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
              <div className="flex items-center gap-2">
                <label className="vibe-btn-secondary min-w-0 flex-1 cursor-pointer">
                  <Upload className="h-4 w-4 shrink-0" />
                  <span className="truncate">{correctedName ?? t.grading.attachAnnotatedFile}</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.png,.jpg,.jpeg,.txt"
                    disabled={busy || uploadingFile}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      void uploadCorrected(f);
                    }}
                  />
                </label>
                {correctedFileId && (
                  <button
                    type="button"
                    onClick={() => {
                      setCorrectedFileId(null);
                      setCorrectedName(null);
                      setDirty(true);
                    }}
                    aria-label={t.grading.removeAnnotatedFile}
                    title={t.grading.removeAnnotatedFile}
                    className="vibe-icon-btn vibe-icon-btn-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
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
                    <div className="font-bold">{revisionActionLabel(r.action, t, locale)}</div>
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
