"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Card, Heading, Text, TextAreaField } from "@aws-amplify/ui-react";
import {
  CheckCircle2,
  Save,
  ExternalLink,
  RotateCcw,
  Trash2,
  Upload,
  History,
  AlertTriangle,
  Check,
  X,
  ArrowRight,
  PenTool,
  Mic,
  Headphones,
  BookOpen,
} from "lucide-react";
import {
  AnnotatedTextWorkspace,
  AudioTimestampFeedback,
  type GradingSnippet,
} from "./AnnotationWorkspace";
import { RubricPanel } from "./RubricPanel";
import {
  SPEAKING_RUBRIC,
  WRITING_TASK_2_RUBRIC,
  getWritingTask1Rubric,
} from "@/lib/ielts/rubrics";
import { resolveWritingTaskSlots } from "@/lib/ielts/writing-slots";
import {
  computeOverallIeltsBand,
  computeOverallWritingBand,
  computeSpeakingBand,
  computeWritingTaskBand,
  rawToListeningBand,
  rawToReadingBand,
  type IeltsModule,
} from "@/lib/ielts/band-conversion";
import { formatExpectedAnswerDisplay } from "@/lib/ielts/exam-policy";
import {
  formatQuestionNumberTag,
  getQuestionNumberSpan,
} from "@/lib/ielts/question-numbering";
import { MarkdownContent } from "@/components/ui/MarkdownContent";
import { stripMarkdownInline } from "@/lib/markdown/parse-markdown";
import type { AnnotationSpan } from "@/lib/grading/annotations";
import { BandBadge, StatusBadge } from "@/components/ui";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit, revisionActionLabel } from "@/lib/i18n/helpers";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { countWords } from "@/lib/ielts/answer-grader";
import { formatDateTime } from "@/lib/utils";

interface ObjectiveItem {
  questionId: string;
  questionNumber: number | null;
  type: string;
  groupTitle: string;
  prompt: string;
  points: number;
  responseText: string;
  selectedOptions: string[];
  acceptedAnswers: string[];
  explanation: string | null;
  autoIsCorrect: boolean | null;
  autoScore: number | null;
  overrideScore: number | null;
  overrideNote: string | null;
}

interface IeltsGraderProps {
  attemptId: string;
  initialUpdatedAt?: string;
  studentName: string;
  testTitle: string;
  module: IeltsModule;
  status: string;
  nextPendingHref: string | null;
  transcriptionEnabled?: boolean;
  listeningItems: ObjectiveItem[];
  readingItems: ObjectiveItem[];
  writingTasks: Array<{
    questionId: string;
    label: string;
    taskNumber?: number | null;
    prompt: string;
    chartFileId: string | null;
    minWords: number;
    responseText: string;
  }>;
  speakingResponses: Array<{
    questionId: string;
    label: string;
    prompt: string;
    fileAssetId: string | null;
    fileName: string | null;
  }>;
  initialRubric: {
    task1?: Record<string, number> | null;
    task2?: Record<string, number> | null;
    speaking?: Record<string, number> | null;
  };
  initialFeedback: string;
  initialCorrectedFile?: { id: string; originalName: string } | null;
  initialSnippets?: GradingSnippet[];
  initialAnnotations: AnnotationSpan[];
  revisions: Array<{ id: string; action: string; note: string | null; graderName: string; createdAt: string }>;
}

type StudioTab = "WRITING" | "SPEAKING" | "LISTENING" | "READING" | "HISTORY";

export function IeltsGraderClient({
  attemptId,
  initialUpdatedAt,
  studentName,
  testTitle,
  module,
  status,
  nextPendingHref,
  transcriptionEnabled = true,
  listeningItems,
  readingItems,
  writingTasks,
  speakingResponses,
  initialRubric,
  initialFeedback,
  initialCorrectedFile = null,
  initialSnippets = [],
  initialAnnotations,
  revisions,
}: IeltsGraderProps) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [tab, setTab] = useState<StudioTab>(
    writingTasks.length > 0
      ? "WRITING"
      : speakingResponses.length > 0
        ? "SPEAKING"
        : listeningItems.length > 0
          ? "LISTENING"
          : "READING",
  );
  // Unified Writing Task 1 vs Task 2 mapping (shared with TRF Report page)
  const { task1: task1Item, task2: task2Item } = useMemo(
    () => resolveWritingTaskSlots(writingTasks),
    [writingTasks],
  );
  const hasBothWritingTasks = Boolean(task1Item && task2Item);
  const task1Blank = Boolean(task1Item && !initialRubric.task1 && task1Item.responseText.trim().length === 0);
  const task2Blank = Boolean(task2Item && !initialRubric.task2 && task2Item.responseText.trim().length === 0);
  const speakingBlank = Boolean(
    speakingResponses.length > 0 &&
      !initialRubric.speaking &&
      speakingResponses.every((sr) => !sr.fileAssetId),
  );

  const [annotations, setAnnotations] = useState<AnnotationSpan[]>(initialAnnotations);
  const [t1, setT1] = useState<Record<string, number>>(
    initialRubric.task1 ??
      (task1Blank
        ? { taskAchievement: 0, coherenceCohesion: 0, lexicalResource: 0, grammaticalRange: 0 }
        : { taskAchievement: 6, coherenceCohesion: 6, lexicalResource: 6, grammaticalRange: 6 }),
  );
  const [t2, setT2] = useState<Record<string, number>>(
    initialRubric.task2 ??
      (task2Blank
        ? { taskAchievement: 0, coherenceCohesion: 0, lexicalResource: 0, grammaticalRange: 0 }
        : { taskAchievement: 6, coherenceCohesion: 6, lexicalResource: 6, grammaticalRange: 6 }),
  );
  const [sp, setSp] = useState<Record<string, number>>(
    initialRubric.speaking ??
      (speakingBlank
        ? { fluencyCoherence: 0, lexicalResource: 0, grammaticalRange: 0, pronunciation: 0 }
        : { fluencyCoherence: 6, lexicalResource: 6, grammaticalRange: 6, pronunciation: 6 }),
  );
  const [overrides, setOverrides] = useState<Record<string, { score: number; note: string }>>(() => {
    const map: Record<string, { score: number; note: string }> = {};
    for (const item of [...listeningItems, ...readingItems]) {
      if (item.overrideScore != null) {
        map[item.questionId] = { score: item.overrideScore, note: item.overrideNote ?? "" };
      }
    }
    return map;
  });
  const [clearedOverrideIds, setClearedOverrideIds] = useState<string[]>([]);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | undefined>(initialUpdatedAt);
  useEffect(() => {
    if (initialUpdatedAt) setExpectedUpdatedAt(initialUpdatedAt);
  }, [initialUpdatedAt]);

  const [overallFeedback, setOverallFeedback] = useState(initialFeedback);
  const [revisionNote, setRevisionNote] = useState("");
  const [correctedFileId, setCorrectedFileId] = useState<string | null>(initialCorrectedFile?.id ?? null);
  const [correctedName, setCorrectedName] = useState<string | null>(
    initialCorrectedFile?.originalName ?? null,
  );
  const [snippets, setSnippets] = useState<GradingSnippet[]>(initialSnippets);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const savingRef = useRef(false);
  const uploadingRef = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const lCalc = useMemo(() => {
    if (listeningItems.length === 0) return { raw: null, max: 0, band: null };
    let raw = 0;
    let max = 0;
    for (const item of listeningItems) {
      max += item.points;
      raw += overrides[item.questionId]?.score ?? item.autoScore ?? 0;
    }
    return { raw, max, band: rawToListeningBand(raw, max) };
  }, [listeningItems, overrides]);

  const rCalc = useMemo(() => {
    if (readingItems.length === 0) return { raw: null, max: 0, band: null };
    let raw = 0;
    let max = 0;
    for (const item of readingItems) {
      max += item.points;
      raw += overrides[item.questionId]?.score ?? item.autoScore ?? 0;
    }
    return { raw, max, band: rawToReadingBand(raw, module, max) };
  }, [readingItems, overrides, module]);

  const t1Band = task1Item
    ? computeWritingTaskBand({
        taskAchievement: t1.taskAchievement,
        coherenceCohesion: t1.coherenceCohesion,
        lexicalResource: t1.lexicalResource,
        grammaticalRange: t1.grammaticalRange,
      })
    : null;
  const t2Band = task2Item
    ? computeWritingTaskBand({
        taskAchievement: t2.taskAchievement,
        coherenceCohesion: t2.coherenceCohesion,
        lexicalResource: t2.lexicalResource,
        grammaticalRange: t2.grammaticalRange,
      })
    : null;
  const wBand = computeOverallWritingBand(t1Band, t2Band);
  const sBand =
    speakingResponses.length > 0
      ? computeSpeakingBand({
          fluencyCoherence: sp.fluencyCoherence,
          lexicalResource: sp.lexicalResource,
          grammaticalRange: sp.grammaticalRange,
          pronunciation: sp.pronunciation,
        })
      : null;

  const isT1MarkedBlank = Boolean(task1Item && t1Band === 0);
  const isT2MarkedBlank = Boolean(task2Item && t2Band === 0);
  const isSpeakingMarkedBlank = Boolean(speakingResponses.length > 0 && sBand === 0);

  const { overall } = computeOverallIeltsBand({
    listening: lCalc.band,
    reading: rCalc.band,
    writing: wBand,
    speaking: sBand,
  });

  // Compare scored skills against the actual skills present in this test (I-22)
  const expectedSkillCount =
    (listeningItems.length > 0 ? 1 : 0) +
    (readingItems.length > 0 ? 1 : 0) +
    (writingTasks.length > 0 ? 1 : 0) +
    (speakingResponses.length > 0 ? 1 : 0);
  const scoredSkillCount = [lCalc.band, rCalc.band, wBand, sBand].filter((b) => b != null).length;
  const isProvisional = scoredSkillCount < expectedSkillCount;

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
      setNotice(null);
      setError(null);
      try {
        const res = await fetch(`/api/ielts/attempts/${attemptId}/grade`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
            overallFeedback,
            note: revisionNote.trim() || undefined,
            correctedFileId: correctedFileId ?? null,
            rubricScores: {
              task1: task1Item ? t1 : null,
              task2: task2Item ? t2 : null,
              speaking: speakingResponses.length > 0 ? sp : null,
            },
            blankTasks: {
              task1: isT1MarkedBlank,
              task2: isT2MarkedBlank,
              speaking: isSpeakingMarkedBlank,
            },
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
        if (typeof data?.attempt?.updatedAt === "string") {
          setExpectedUpdatedAt(data.attempt.updatedAt);
        }
        setDirty(false);
        setClearedOverrideIds([]);
        setRevisionNote("");
        if (goNext && nextPendingHref) {
          router.push(nextPendingHref);
          router.refresh();
          return;
        }
        setNotice(
          action === "PUBLISHED"
            ? `${t.grading.gradePublishedMsg} (${overall?.toFixed(1) ?? "—"})`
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
      attemptId,
      expectedUpdatedAt,
      overallFeedback,
      revisionNote,
      correctedFileId,
      task1Item,
      task2Item,
      isT1MarkedBlank,
      isT2MarkedBlank,
      isSpeakingMarkedBlank,
      speakingResponses,
      t1,
      t2,
      sp,
      overrides,
      clearedOverrideIds,
      annotations,
      overall,
      nextPendingHref,
      router,
      t.grading.gradePublishedMsg,
      t.grading.revisionRequestedMsg,
      t.grading.draftSavedMsg,
      t.grading.saveGradeFailed,
    ],
  );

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

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const visibleTabs = [
    ...(writingTasks.length > 0
      ? [{ key: "WRITING" as const, label: `${t.grading.writingTab} (${writingTasks.length})`, icon: PenTool }]
      : []),
    ...(speakingResponses.length > 0
      ? [{ key: "SPEAKING" as const, label: `${t.grading.speakingTab} (${speakingResponses.length})`, icon: Mic }]
      : []),
    ...(listeningItems.length > 0
      ? [{ key: "LISTENING" as const, label: `${t.grading.listeningTab} (${listeningItems.length})`, icon: Headphones }]
      : []),
    ...(readingItems.length > 0
      ? [{ key: "READING" as const, label: `${t.grading.readingTab} (${readingItems.length})`, icon: BookOpen }]
      : []),
    { key: "HISTORY" as const, label: `${t.grading.historyTab} (${revisions.length})`, icon: History },
  ];

  function renderObjectivePanel(items: ObjectiveItem[]) {
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-vibe-border bg-vibe-canvas px-4 py-2.5 text-xs">
          <span className="font-semibold text-vibe-sub">
            {t.grading.overrideHintPrefix}
          </span>
          <span className="font-tabular font-bold text-vibe-brand">
            {(() => {
              const overrideCount = Object.keys(overrides).filter((k) =>
                items.some((i) => i.questionId === k),
              ).length;
              return `${overrideCount} ${pickCountUnit(
                overrideCount,
                t.grading.overrideUnitSingular,
                t.grading.overrideCountUnit,
                locale,
              )}`;
            })()}
          </span>
        </div>
        {items.map((item, idx) => {
          const ov = overrides[item.questionId];
          const score = ov?.score ?? item.autoScore ?? 0;
          const displayScore = Math.round(score * 100) / 100;
          const isRight = score >= item.points;
          const isPartial = !isRight && item.points > 1 && score > 0;
          const span = getQuestionNumberSpan(item, item.questionNumber ?? idx + 1);
          const expectedDisplay = formatExpectedAnswerDisplay(item.type, item.acceptedAnswers);
          return (
            <Card key={item.questionId} variation="outlined" padding="0.875rem">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-tabular font-bold text-vibe-brand">
                      {formatQuestionNumberTag(span.label, t.ielts.questionNumberTag)}
                    </span>
                    <span className="text-vibe-dim">{item.groupTitle}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-tabular text-[10px] font-bold ${
                        isRight
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : isPartial
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                      }`}
                    >
                      {ov
                        ? t.grading.overrideLabel
                        : isPartial
                          ? t.ielts.partialCreditBadge
                          : t.grading.autoLabel}{" "}
                      ·{" "}
                      <span className="font-mono">
                        {displayScore}/{item.points}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 break-words text-sm font-medium text-vibe-ink">
                    <MarkdownContent content={item.prompt} inline />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    <span>
                      <strong>{t.grading.studentLabel}:</strong>{" "}
                      {item.selectedOptions.length > 0
                        ? item.selectedOptions.join(", ")
                        : item.responseText || <em className="text-vibe-dim">{t.grading.blankLabel}</em>}
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      <strong>{t.grading.keyLabel}:</strong> {expectedDisplay ?? "—"}
                    </span>
                  </div>
                  {item.explanation && (
                    <div className="mt-1 text-[11px] text-vibe-dim">{item.explanation}</div>
                  )}
                  {ov && (
                    <input
                      type="text"
                      enterKeyHint="send"
                      aria-label={t.grading.overrideNotePh}
                      className="vibe-input vibe-input-sm mt-2 border-amber-300 bg-amber-50/40 dark:border-amber-700/60 dark:bg-amber-950/20"
                      placeholder={t.grading.overrideNotePh}
                      value={ov.note}
                      onChange={(e) => {
                        setOverrides((prev) => ({
                          ...prev,
                          [item.questionId]: { ...prev[item.questionId], note: e.target.value },
                        }));
                        setDirty(true);
                      }}
                    />
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {item.points > 1 ? (
                    Number.isInteger(item.points) && item.points <= 6 ? (
                      <div
                        className="vibe-segmented"
                        role="group"
                        aria-label={t.ielts.partialScoreLabel}
                      >
                        {Array.from({ length: item.points + 1 }, (_, mark) => {
                          const active = Math.abs(score - mark) < 0.001;
                          return (
                            <button
                              key={mark}
                              type="button"
                              aria-pressed={active}
                              title={`${t.ielts.partialScoreLabel}: ${mark}/${item.points}`}
                              onClick={() => {
                                setClearedOverrideIds((ids) =>
                                  ids.filter((id) => id !== item.questionId),
                                );
                                setOverrides((prev) => ({
                                  ...prev,
                                  [item.questionId]: {
                                    score: mark,
                                    note:
                                      prev[item.questionId]?.note ??
                                      (mark >= item.points
                                        ? t.grading.acceptedByExaminer
                                        : mark === 0
                                          ? t.grading.markedIncorrectByExaminer
                                          : `${t.ielts.partialScoreLabel}: ${mark}/${item.points}`),
                                  },
                                }));
                                setDirty(true);
                              }}
                              className={`vibe-segmented-btn font-mono font-tabular ${
                                active ? "vibe-segmented-btn-active" : ""
                              }`}
                            >
                              {mark}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <select
                        aria-label={t.ielts.partialScoreLabel}
                        title={t.ielts.partialScoreLabel}
                        className="vibe-select vibe-select-sm w-auto font-mono font-tabular"
                        value={String(displayScore)}
                        onChange={(e) => {
                          const mark = Number(e.target.value);
                          if (!Number.isFinite(mark)) return;
                          setClearedOverrideIds((ids) =>
                            ids.filter((id) => id !== item.questionId),
                          );
                          setOverrides((prev) => ({
                            ...prev,
                            [item.questionId]: {
                              score: mark,
                              note:
                                prev[item.questionId]?.note ??
                                (mark >= item.points
                                  ? t.grading.acceptedByExaminer
                                  : mark === 0
                                    ? t.grading.markedIncorrectByExaminer
                                    : `${t.ielts.partialScoreLabel}: ${mark}/${item.points}`),
                            },
                          }));
                          setDirty(true);
                        }}
                      >
                        {Array.from(
                          new Set([
                            ...Array.from({ length: Math.floor(item.points) + 1 }, (_, m) => m),
                            item.points,
                            displayScore,
                          ]),
                        )
                          .filter((m) => m >= 0 && m <= item.points)
                          .sort((a, b) => a - b)
                          .map((mark) => (
                            <option key={mark} value={String(mark)}>
                              {mark}/{item.points}
                            </option>
                          ))}
                      </select>
                    )
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setClearedOverrideIds((ids) => ids.filter((id) => id !== item.questionId));
                          setOverrides((prev) => ({
                            ...prev,
                            [item.questionId]: {
                              score: item.points,
                              note: prev[item.questionId]?.note ?? t.grading.acceptedByExaminer,
                            },
                          }));
                          setDirty(true);
                        }}
                        className={`vibe-icon-btn vibe-icon-btn-sm ${
                          isRight
                            ? "border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white"
                            : "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
                        }`}
                        title={t.grading.overrideCorrectTitle}
                        aria-label={t.grading.overrideCorrectTitle}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setClearedOverrideIds((ids) => ids.filter((id) => id !== item.questionId));
                          setOverrides((prev) => ({
                            ...prev,
                            [item.questionId]: {
                              score: 0,
                              note: prev[item.questionId]?.note ?? t.grading.markedIncorrectByExaminer,
                            },
                          }));
                          setDirty(true);
                        }}
                        className={`vibe-icon-btn vibe-icon-btn-sm ${
                          !isRight && !isPartial
                            ? "border-red-500 bg-red-600 text-white hover:bg-red-700 hover:text-white"
                            : "vibe-icon-btn-danger"
                        }`}
                        title={t.grading.overrideIncorrectTitle}
                        aria-label={t.grading.overrideIncorrectTitle}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {ov && (
                    <button
                      type="button"
                      onClick={() => {
                        setOverrides((prev) => {
                          const copy = { ...prev };
                          delete copy[item.questionId];
                          return copy;
                        });
                        setClearedOverrideIds((ids) =>
                          ids.includes(item.questionId) ? ids : [...ids, item.questionId],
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
              </div>
            </Card>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <StatusBadge status={status} />
            <span className="text-xs font-semibold text-vibe-sub">
              {module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule}
            </span>
            {dirty && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {t.grading.unsavedChanges}
              </span>
            )}
          </div>
          <Heading level={1} className="break-words text-xl font-extrabold sm:text-2xl">
            {studentName} — {testTitle}
          </Heading>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link
            href={`/ielts/attempts/${attemptId}/report`}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <ExternalLink className="h-3.5 w-3.5" /> {t.grading.previewTrf}
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={() => save("DRAFT_SAVED")}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <Save className="h-3.5 w-3.5" /> {t.grading.saveDraft}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => save("REVISION_REQUESTED")}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" /> {t.grading.requestRevision}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => save("PUBLISHED")}
            className="vibe-btn-primary vibe-btn-sm"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> {t.grading.publishReport}
          </button>
          {nextPendingHref && (
            <button
              type="button"
              disabled={busy}
              onClick={() => save("PUBLISHED", true)}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              {t.grading.publishAndNext} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Live Band Summary Bar */}
      <Card variation="outlined" padding="1rem">
        <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-5">
          <div>
            <Text fontSize="0.7rem" variation="tertiary" className="uppercase">
              {t.grading.listeningTab} {lCalc.raw != null ? `(${lCalc.raw}/${lCalc.max})` : ""}
            </Text>
            <div className="mt-1">
              <BandBadge band={lCalc.band} />
            </div>
          </div>
          <div>
            <Text fontSize="0.7rem" variation="tertiary" className="uppercase">
              {t.grading.readingTab} {rCalc.raw != null ? `(${rCalc.raw}/${rCalc.max})` : ""}
            </Text>
            <div className="mt-1">
              <BandBadge band={rCalc.band} />
            </div>
          </div>
          <div>
            <Text fontSize="0.7rem" variation="tertiary" className="uppercase">
              {hasBothWritingTasks ? t.grading.writingWeightLabel : t.grading.writingTab}
            </Text>
            <div className="mt-1">
              <BandBadge band={wBand} />
            </div>
          </div>
          <div>
            <Text fontSize="0.7rem" variation="tertiary" className="uppercase">
              {t.grading.speakingTab}
            </Text>
            <div className="mt-1">
              <BandBadge band={sBand} />
            </div>
          </div>
          <div className="vibe-brand-bg col-span-2 rounded-lg px-2 py-1 sm:col-span-1">
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-85">
              {isProvisional ? t.grading.provisionalLabel : t.grading.overallBandLabel}
            </div>
            <div className="font-mono font-tabular text-xl font-extrabold">{overall?.toFixed(1) ?? "—"}</div>
          </div>
        </div>
      </Card>

      {error && <Alert variation="error">{error}</Alert>}
      {notice && <Alert variation="success">{notice}</Alert>}

      {/* Tabbed Studio Switcher */}
      <div className="border-b border-vibe-border pb-3">
        <div
          className="vibe-segmented flex-wrap"
          role="tablist"
          aria-label={t.grading.title}
          onKeyDown={(e) =>
            handleTabListKeyDown(
              e,
              visibleTabs.map((item) => item.key),
              tab,
              setTab,
            )
          }
        >
          {visibleTabs.map((tabItem) => {
            const Icon = tabItem.icon;
            return (
              <button
                key={tabItem.key}
                type="button"
                role="tab"
                aria-selected={tab === tabItem.key}
                tabIndex={tab === tabItem.key ? 0 : -1}
                onClick={() => setTab(tabItem.key)}
                className={`vibe-segmented-btn ${
                  tab === tabItem.key ? "vibe-segmented-btn-active" : ""
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tabItem.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {tab === "WRITING" &&
            writingTasks.map((wt) => {
              const wc = countWords(wt.responseText);
              const underLength = wc > 0 && wc < wt.minWords;
              return (
                <Card key={wt.questionId} variation="outlined" padding="1.25rem">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <Heading level={5} className="font-bold">
                      {wt.label}
                    </Heading>
                    <div className="flex flex-wrap items-center gap-2">
                      {underLength && (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" /> {t.grading.underLengthPenalty} ({wt.minWords})
                        </span>
                      )}
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-vibe-muted px-2.5 py-0.5 font-tabular text-xs font-semibold text-vibe-sub">
                        {wc} / {wt.minWords}{" "}
                        {pickCountUnit(
                          wt.minWords,
                          t.exercises.wordUnitSingular,
                          t.exercises.wordsUnit,
                          locale,
                        )}
                      </span>
                    </div>
                  </div>
                  {wt.chartFileId && (
                    <div className="mb-3">
                      <VibeZoomableImage
                        src={`/api/files/${wt.chartFileId}`}
                        alt={t.grading.task1ChartAlt}
                        className="max-h-60 w-full rounded-lg border border-vibe-border bg-white object-contain p-2"
                        containerClassName="w-full rounded-lg"
                      />
                    </div>
                  )}
                  <div className="mb-3 text-xs text-vibe-sub">
                    <MarkdownContent content={wt.prompt} />
                  </div>
                  <AnnotatedTextWorkspace
                    text={wt.responseText}
                    targetKey={`writing:${wt.questionId}`}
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
                </Card>
              );
            })}

          {tab === "SPEAKING" &&
            speakingResponses.map((sr) => (
              <div key={sr.questionId}>
                {sr.fileAssetId ? (
                  <AudioTimestampFeedback
                    audioFileId={sr.fileAssetId}
                    targetKey={`speaking:${sr.questionId}`}
                    label={`${sr.label} — ${stripMarkdownInline(sr.prompt)}`}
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
                ) : (
                  <Card variation="outlined" padding="1rem">
                    <div className="text-sm font-bold">{sr.label}</div>
                    <div className="mt-1 text-xs text-vibe-sub">
                      <MarkdownContent content={sr.prompt} />
                    </div>
                    <div className="mt-2 text-xs italic text-vibe-dim">{t.grading.noAudioUploaded}</div>
                  </Card>
                )}
              </div>
            ))}

          {tab === "LISTENING" && renderObjectivePanel(listeningItems)}
          {tab === "READING" && renderObjectivePanel(readingItems)}

          {tab === "HISTORY" && (
            <Card variation="outlined" padding="1.25rem">
              <Heading level={5} className="mb-3 font-bold">
                {t.grading.revisionHistory}
              </Heading>
              {revisions.length === 0 ? (
                <Text variation="tertiary" fontSize="0.85rem">
                  {t.grading.noRevisionsYet}
                </Text>
              ) : (
                <div className="space-y-2.5">
                  {revisions.map((r) => (
                    <div key={r.id} className="rounded-lg border border-vibe-border bg-vibe-canvas p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-vibe-ink">
                          {revisionActionLabel(r.action, t, locale)}
                        </span>
                        <span className="text-vibe-dim">{formatDateTime(r.createdAt, locale)}</span>
                      </div>
                      <div className="mt-0.5 text-vibe-sub">{r.graderName}</div>
                      {r.note && <div className="mt-1 text-vibe-ink">{r.note}</div>}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>

        {/* Sticky Right Examiner Rubric Rail */}
        <div className="space-y-4">
          {task1Item && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {isT1MarkedBlank ? (
                  <span className="rounded-full bg-vibe-muted px-2.5 py-1 text-[11px] font-bold text-vibe-sub">
                    {t.grading.blankTaskMarkedBadge}
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-vibe-sub">{task1Item.label}</span>
                )}
                {!isT1MarkedBlank && (
                  <button
                    type="button"
                    onClick={() => {
                      setT1({
                        taskAchievement: 0,
                        coherenceCohesion: 0,
                        lexicalResource: 0,
                        grammaticalRange: 0,
                      });
                      setDirty(true);
                    }}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    {t.grading.markBlankBandZero}
                  </button>
                )}
              </div>
              <RubricPanel
                title={
                  hasBothWritingTasks
                    ? t.grading.task1RubricWeight
                    : task1Item.label || t.grading.rubricWritingTitle
                }
                criteria={getWritingTask1Rubric(module)}
                scores={t1}
                computedBand={t1Band}
                onChange={(key, val) => {
                  setT1((prev) => ({ ...prev, [key]: val }));
                  setDirty(true);
                }}
              />
            </div>
          )}
          {task2Item && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {isT2MarkedBlank ? (
                  <span className="rounded-full bg-vibe-muted px-2.5 py-1 text-[11px] font-bold text-vibe-sub">
                    {t.grading.blankTaskMarkedBadge}
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-vibe-sub">{task2Item.label}</span>
                )}
                {!isT2MarkedBlank && (
                  <button
                    type="button"
                    onClick={() => {
                      setT2({
                        taskAchievement: 0,
                        coherenceCohesion: 0,
                        lexicalResource: 0,
                        grammaticalRange: 0,
                      });
                      setDirty(true);
                    }}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    {t.grading.markBlankBandZero}
                  </button>
                )}
              </div>
              <RubricPanel
                title={
                  hasBothWritingTasks
                    ? t.grading.task2RubricWeight
                    : task2Item.label || t.grading.rubricWritingTitle
                }
                criteria={WRITING_TASK_2_RUBRIC}
                scores={t2}
                computedBand={t2Band}
                onChange={(key, val) => {
                  setT2((prev) => ({ ...prev, [key]: val }));
                  setDirty(true);
                }}
              />
            </div>
          )}
          {speakingResponses.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {isSpeakingMarkedBlank ? (
                  <span className="rounded-full bg-vibe-muted px-2.5 py-1 text-[11px] font-bold text-vibe-sub">
                    {t.grading.blankTaskMarkedBadge}
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-vibe-sub">
                    {t.grading.speakingTab}
                  </span>
                )}
                {!isSpeakingMarkedBlank && (
                  <button
                    type="button"
                    onClick={() => {
                      setSp({
                        fluencyCoherence: 0,
                        lexicalResource: 0,
                        grammaticalRange: 0,
                        pronunciation: 0,
                      });
                      setDirty(true);
                    }}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    {t.grading.markBlankBandZero}
                  </button>
                )}
              </div>
              <RubricPanel
                title={t.grading.speakingRubricTitle}
                criteria={SPEAKING_RUBRIC}
                scores={sp}
                computedBand={sBand}
                onChange={(key, val) => {
                  setSp((prev) => ({ ...prev, [key]: val }));
                  setDirty(true);
                }}
              />
            </div>
          )}
          <Card variation="outlined" padding="1rem">
            <div className="space-y-3">
              <TextAreaField
                label={t.grading.examinerSummaryLabel}
                rows={4}
                placeholder={t.grading.examinerSummaryPh}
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
                value={revisionNote}
                onChange={(e) => setRevisionNote(e.target.value)}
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
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
