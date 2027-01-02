"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { ArrowLeft, Clock, Eye, FileDown, Play, Send, Trash2, Upload, Save } from "lucide-react";
import { countWords } from "@/lib/ielts/answer-grader";
import { formatCountdown } from "@/lib/ielts/timer";
import { ModalDialog, PageHeader, SkillBadge } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { VibeMediaPlayer } from "@/components/media/VibeMediaPlayer";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";
import { VibeDocumentViewer } from "@/components/media/VibeDocumentViewer";
import { PracticeListeningPlayer } from "@/components/ielts/PracticeListeningPlayer";
import { compressImageFile } from "@/lib/media/compress";
import { formatDateTime } from "@/lib/utils";

const MAX_BOUNDARY_TIMEOUT_MS = 24 * 60 * 60 * 1000;

const ExerciseCountdownBadge = memo(function ExerciseCountdownBadge({
  expiresAt,
  clockOffsetMs,
  onExpire,
}: {
  expiresAt: string;
  clockOffsetMs: number;
  onExpire: () => void;
}) {
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const expiredFiredRef = useRef(false);

  const computeRemaining = useCallback(() => {
    return Math.max(0, Math.floor((Date.parse(expiresAt) - (Date.now() + clockOffsetMs)) / 1000));
  }, [expiresAt, clockOffsetMs]);

  const [remainingSec, setRemainingSec] = useState<number>(computeRemaining);

  useEffect(() => {
    expiredFiredRef.current = false;
    const initial = computeRemaining();
    setRemainingSec(initial);
    if (initial <= 0) {
      expiredFiredRef.current = true;
      onExpireRef.current();
      return;
    }
    const id = setInterval(() => {
      const next = computeRemaining();
      setRemainingSec(next);
      if (next <= 0) {
        clearInterval(id);
        if (!expiredFiredRef.current) {
          expiredFiredRef.current = true;
          onExpireRef.current();
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [computeRemaining]);

  return (
    <span
      className={`font-tabular inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${
        remainingSec === 0
          ? "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300"
          : remainingSec <= 300
            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
            : "vibe-nav-active"
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      {formatCountdown(remainingSec)}
    </span>
  );
});

interface RunnerQuestion {
  id: string;
  questionNumber: number | null;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  maxWords: number | null;
  points: number;
}

interface RunnerGroup {
  id: string;
  title: string;
  instructions: string;
  passageText: string | null;
  mediaFile: {
    id: string;
    originalName: string;
    mimeType: string;
    hasSyncedTranscript?: boolean;
  } | null;
  audioFile?: {
    id: string;
    originalName: string;
    mimeType: string;
    hasSyncedTranscript?: boolean;
  } | null;
  questions: RunnerQuestion[];
}

export function ExerciseRunnerClient({
  assignmentId,
  title,
  instructions,
  skill,
  openAt,
  dueAt,
  allowLate = true,
  expiresAt: initialExpiresAt,
  initialNowMs,
  timeLimitMin,
  isStudent = true,
  backHref = "/exercises",
  isRevision = false,
  revisionFeedback = null,
  hasActiveDraft: initialHasActiveDraft = false,
  worksheetFile,
  initialAttachedFile = null,
  vocabEnabled = true,
  groups,
  initialAnswers,
}: {
  assignmentId: string;
  title: string;
  instructions: string;
  skill: string;
  openAt?: string | null;
  dueAt?: string | null;
  allowLate?: boolean;
  expiresAt?: string | null;
  initialNowMs?: number;
  timeLimitMin?: number | null;
  isStudent?: boolean;
  backHref?: string;
  isRevision?: boolean;
  revisionFeedback?: string | null;
  hasActiveDraft?: boolean;
  worksheetFile: { id: string; originalName: string } | null;
  initialAttachedFile?: { id: string; originalName: string } | null;
  vocabEnabled?: boolean;
  groups: RunnerGroup[];
  initialAnswers: Record<string, { responseText: string; selectedOptions: string[]; fileAssetId?: string | null }>;
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [answers, setAnswers] = useState(initialAnswers);
  const [attachedFileId, setAttachedFileId] = useState<string | null>(initialAttachedFile?.id ?? null);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(
    initialAttachedFile?.originalName ?? null,
  );
  const [expiresAt, setExpiresAt] = useState<string | null>(initialExpiresAt ?? null);
  const [hasActiveDraft, setHasActiveDraft] = useState<boolean>(initialHasActiveDraft);
  const [clockOffsetMs] = useState<number>(() =>
    initialNowMs != null ? initialNowMs - Date.now() : 0,
  );
  const initialNow = initialNowMs ?? Date.now();
  const [notOpenYet, setNotOpenYet] = useState<boolean>(() =>
    Boolean(openAt && initialNow < Date.parse(openAt)),
  );
  const [pastDueLocked, setPastDueLocked] = useState<boolean>(() =>
    Boolean(dueAt && !allowLate && !isRevision && initialNow > Date.parse(dueAt)),
  );
  const [timeExpired, setTimeExpired] = useState<boolean>(() =>
    Boolean(initialExpiresAt && !isRevision && initialNow >= Date.parse(initialExpiresAt)),
  );
  const [dirty, setDirty] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [worksheetPreviewOpen, setWorksheetPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoSubmittedRef = useRef(false);

  // Schedule single exact timeout for openAt unlock (only if within 24h)
  useEffect(() => {
    if (!openAt) {
      setNotOpenYet(false);
      return;
    }
    const delayMs = Date.parse(openAt) - (Date.now() + clockOffsetMs);
    if (delayMs <= 0) {
      setNotOpenYet(false);
      return;
    }
    setNotOpenYet(true);
    if (delayMs > MAX_BOUNDARY_TIMEOUT_MS) return;
    const id = setTimeout(() => setNotOpenYet(false), delayMs + 50);
    return () => clearTimeout(id);
  }, [openAt, clockOffsetMs]);

  // Schedule single exact timeout for hard dueAt lock (only if within 24h)
  useEffect(() => {
    if (!dueAt || allowLate || isRevision) {
      setPastDueLocked(false);
      return;
    }
    const delayMs = Date.parse(dueAt) - (Date.now() + clockOffsetMs);
    if (delayMs <= 0) {
      setPastDueLocked(true);
      return;
    }
    setPastDueLocked(false);
    if (delayMs > MAX_BOUNDARY_TIMEOUT_MS) return;
    const id = setTimeout(() => setPastDueLocked(true), delayMs + 50);
    return () => clearTimeout(id);
  }, [dueAt, allowLate, isRevision, clockOffsetMs]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const handleTimerExpire = useCallback(() => {
    setTimeExpired(true);
  }, []);

  const editLocked = notOpenYet || pastDueLocked || timeExpired;
  const canFinalizeExpired = Boolean(
    timeExpired && (hasActiveDraft || expiresAt) && !notOpenYet && !pastDueLocked,
  );
  const showTimedStartGate = Boolean(
    isStudent && timeLimitMin && !hasActiveDraft && !expiresAt && !isRevision,
  );

  const normalizedGroups = useMemo(
    () =>
      groups.map((g) => ({
        ...g,
        questions: g.questions.map((q) => ({
          ...q,
          normalizedOptions: (q.options as Array<unknown>).map((opt, idx) =>
            typeof opt === "string"
              ? { key: opt, label: opt }
              : opt && typeof opt === "object"
                ? {
                    key: String((opt as { key?: unknown }).key ?? String.fromCharCode(65 + idx)),
                    label: String(
                      (opt as { label?: unknown; key?: unknown }).label ??
                        (opt as { key?: unknown }).key ??
                        "",
                    ),
                  }
                : { key: String(opt ?? idx), label: String(opt ?? "") },
          ),
        })),
      })),
    [groups],
  );

  const totalQuestions = useMemo(
    () => normalizedGroups.reduce((sum, g) => sum + g.questions.length, 0),
    [normalizedGroups],
  );

  const unansweredCount = useMemo(() => {
    let missing = 0;
    for (const g of groups) {
      for (const q of g.questions) {
        const a = answers[q.id];
        const hasVal =
          Boolean(a?.responseText?.trim()) ||
          (a?.selectedOptions?.length ?? 0) > 0 ||
          Boolean(a?.fileAssetId);
        if (!hasVal) missing++;
      }
    }
    return missing;
  }, [groups, answers]);

  function setText(qId: string, val: string) {
    setDirty(true);
    setAnswers((prev) => ({
      ...prev,
      [qId]: { ...(prev[qId] ?? { selectedOptions: [] }), responseText: val },
    }));
  }

  function setSingleChoice(qId: string, key: string) {
    setDirty(true);
    setAnswers((prev) => ({
      ...prev,
      [qId]: { responseText: key, selectedOptions: [key] },
    }));
  }

  function toggleMultiChoice(qId: string, key: string) {
    setDirty(true);
    setAnswers((prev) => {
      const current = prev[qId]?.selectedOptions ?? [];
      const next = current.includes(key)
        ? current.filter((k) => k !== key)
        : [...current, key];
      return { ...prev, [qId]: { responseText: next.join(","), selectedOptions: next } };
    });
  }

  async function uploadStudentFile(file: File | undefined, questionId?: string) {
    if (!file) return;
    setError(null);
    try {
      const category = file.type.startsWith("audio/")
        ? "SPEAKING_RECORDING"
        : file.type.startsWith("image/")
          ? "IMAGE"
          : "DOCUMENT";
      const targetFile =
        category === "IMAGE" ? (await compressImageFile(file)).file : file;
      const fd = new FormData();
      fd.append("file", targetFile);
      fd.append("category", category);
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.ielts.uploadFailed);
        return;
      }
      setDirty(true);
      if (questionId) {
        setAnswers((prev) => ({
          ...prev,
          [questionId]: {
            responseText: data.file.originalName,
            selectedOptions: [],
            fileAssetId: data.file.id,
          },
        }));
      } else {
        setAttachedFileId(data.file.id);
        setAttachedFileName(data.file.originalName);
      }
    } catch {
      setError(t.ielts.uploadFailed);
    }
  }

  const send = useCallback(
    async (action: "save" | "submit") => {
      setBusy(true);
      setError(null);
      setSavedNotice(null);
      setConfirmSubmitOpen(false);
      try {
        const allQs = groups.flatMap((g) => g.questions);
        const res = await fetch(`/api/assignments/${assignmentId}/submissions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            attachedFileId: attachedFileId ?? null,
            answers: allQs.map((q) => ({
              questionId: q.id,
              responseText: answers[q.id]?.responseText ?? "",
              selectedOptions: answers[q.id]?.selectedOptions ?? [],
              fileAssetId: answers[q.id]?.fileAssetId ?? null,
            })),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error ?? t.exercises.deadlinePassed);
          return;
        }
        if (data.submission?.expiresAt) {
          const nextExpiresAt = String(data.submission.expiresAt);
          setExpiresAt(nextExpiresAt);
          if (!isRevision && Date.now() + clockOffsetMs >= Date.parse(nextExpiresAt)) {
            setTimeExpired(true);
          }
        }
        setDirty(false);
        if (action === "save") {
          setHasActiveDraft(true);
          setSavedNotice(t.exercises.draftSaved);
        } else {
          router.push(`/submissions/${data.submission.id}`);
          router.refresh();
        }
      } finally {
        setBusy(false);
      }
    },
    [
      assignmentId,
      attachedFileId,
      answers,
      clockOffsetMs,
      groups,
      isRevision,
      router,
      t.exercises.deadlinePassed,
      t.exercises.draftSaved,
    ],
  );

  const handleStartTimedAttempt = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/assignments/${assignmentId}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          answers: [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.exercises.timedGateStartError);
        return;
      }
      if (data.alreadySubmitted && data.submission?.id) {
        router.push(`/submissions/${data.submission.id}`);
        router.refresh();
        return;
      }
      const nextExpiresAt = data.submission?.expiresAt ? String(data.submission.expiresAt) : null;
      setExpiresAt(nextExpiresAt);
      setHasActiveDraft(true);
      if (nextExpiresAt && !isRevision && Date.now() + clockOffsetMs >= Date.parse(nextExpiresAt)) {
        setTimeExpired(true);
      }
    } catch {
      setError(t.exercises.timedGateStartError);
    } finally {
      setBusy(false);
    }
  }, [assignmentId, clockOffsetMs, isRevision, router, t.exercises.timedGateStartError]);

  useEffect(() => {
    if (canFinalizeExpired && !autoSubmittedRef.current && !busy) {
      autoSubmittedRef.current = true;
      void send("submit");
    }
  }, [canFinalizeExpired, busy, send]);

  if (showTimedStartGate) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader
          eyebrow={t.exercises.assignmentEyebrow}
          title={title}
          subtitle={instructions || t.exercises.answerCarefully}
          actions={<SkillBadge skill={skill} />}
        />

        {notOpenYet && <Alert variation="warning">{t.exercises.notOpenYet}</Alert>}
        {!notOpenYet && pastDueLocked && <Alert variation="error">{t.exercises.deadlinePassed}</Alert>}
        {error && <Alert variation="error">{error}</Alert>}

        <Card variation="outlined" padding="1.5rem">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-vibe-border bg-vibe-canvas text-vibe-brand">
              <Clock className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <Heading level={4} className="font-bold">
                {t.exercises.timedGateTitle}
              </Heading>
              <p className="mt-1.5 text-sm leading-relaxed text-vibe-sub">
                {t.exercises.timedGateDesc}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                {t.exercises.timeLimitShort}
              </div>
              <div className="mt-1 font-tabular text-base font-extrabold text-vibe-ink">
                {timeLimitMin} {t.ielts.minsUnit}
              </div>
            </div>
            {totalQuestions > 0 && (
              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.exercises.timedGateQuestionsLabel}
                </div>
                <div className="mt-1 font-mono font-tabular text-base font-extrabold text-vibe-ink">
                  {totalQuestions}
                </div>
              </div>
            )}
            {dueAt && (
              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.classrooms.duePrefix}
                </div>
                <div className="mt-1 font-tabular text-xs font-bold text-vibe-ink">
                  {formatDateTime(dueAt, locale)}
                </div>
                <div className="mt-0.5 text-[11px] text-vibe-dim">
                  {allowLate ? t.exercises.lateAllowedHint : t.exercises.noLateHint}
                </div>
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
            <Link href={backHref} className="vibe-btn-secondary">
              <ArrowLeft className="h-4 w-4" /> {t.common.back}
            </Link>
            <button
              type="button"
              disabled={busy || notOpenYet || pastDueLocked}
              onClick={handleStartTimedAttempt}
              className="vibe-btn-primary"
            >
              <Play className="h-4 w-4" />
              {busy ? t.exercises.timedGateStarting : t.exercises.timedGateStartBtn}
            </button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        eyebrow={t.exercises.assignmentEyebrow}
        title={title}
        subtitle={instructions || t.exercises.answerCarefully}
        actions={<SkillBadge skill={skill} />}
      />

      {(openAt || dueAt || expiresAt || timeLimitMin) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-surface px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-vibe-sub">
            {openAt && (
              <span>
                {t.exercises.opensAtPrefix}: <strong className="text-vibe-ink">{formatDateTime(openAt, locale)}</strong>
              </span>
            )}
            {dueAt && (
              <span>
                {t.classrooms.duePrefix}: <strong className="text-vibe-ink">{formatDateTime(dueAt, locale)}</strong>{" "}
                ({allowLate ? t.exercises.lateAllowedHint : t.exercises.noLateHint})
              </span>
            )}
            {!expiresAt && timeLimitMin && (
              <span>
                {t.exercises.timeRemainingLabel}: <strong className="font-tabular text-vibe-ink">{timeLimitMin} {t.ielts.minsUnit}</strong>
              </span>
            )}
          </div>
          {expiresAt && !isRevision && (
            <ExerciseCountdownBadge
              expiresAt={expiresAt}
              clockOffsetMs={clockOffsetMs}
              onExpire={handleTimerExpire}
            />
          )}
        </div>
      )}

      {isRevision && (
        <Alert variation="warning" heading={t.exercises.revisionBannerTitle}>
          {revisionFeedback || t.exercises.answerCarefully}
        </Alert>
      )}
      {notOpenYet && <Alert variation="warning">{t.exercises.notOpenYet}</Alert>}
      {!notOpenYet && pastDueLocked && <Alert variation="error">{t.exercises.deadlinePassed}</Alert>}
      {!notOpenYet && !pastDueLocked && timeExpired && (
        <Alert variation="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{t.exercises.timeLimitExpired}</span>
            {canFinalizeExpired && (
              <Button size="small" variation="primary" isLoading={busy} onClick={() => send("submit")}>
                {t.exercises.submitExpiredBtn}
              </Button>
            )}
          </div>
        </Alert>
      )}
      {error && <Alert variation="error">{error}</Alert>}
      {savedNotice && <Alert variation="success">{savedNotice}</Alert>}

      {worksheetFile && (
        <Card variation="outlined" padding="1rem">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-sm font-semibold">
              {t.exercises.attachedWorksheetLabel}: <span className="break-all font-mono text-xs">{worksheetFile.originalName}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWorksheetPreviewOpen(true)}
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <Eye className="h-3.5 w-3.5" /> {t.materials.previewWorksheetBtn}
              </button>
              <a
                href={`/api/files/${worksheetFile.id}?download=1`}
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <FileDown className="h-3.5 w-3.5" /> {t.exercises.openWorksheet}
              </a>
              <label className="vibe-btn-secondary vibe-btn-sm max-w-full min-w-0 cursor-pointer">
                <Upload className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[200px] truncate sm:max-w-xs">
                  {attachedFileName ?? t.exercises.attachCompletedFile}
                </span>
                <input
                  type="file"
                  disabled={editLocked}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    void uploadStudentFile(file);
                  }}
                />
              </label>
              {attachedFileId && !editLocked && (
                <button
                  type="button"
                  onClick={() => {
                    setAttachedFileId(null);
                    setAttachedFileName(null);
                    setDirty(true);
                  }}
                  aria-label={t.exercises.removeFileLabel}
                  title={t.exercises.removeFileLabel}
                  className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </Card>
      )}

      {normalizedGroups.map((group) => (
        <Card key={group.id} variation="outlined" padding="1.25rem">
          <Heading level={4} className="font-bold">
            {group.title}
          </Heading>
          {group.instructions && (
            <Text variation="secondary" fontSize="0.85rem" marginTop="0.25rem" className="block">
              {group.instructions}
            </Text>
          )}
          {group.audioFile && (
            <div className="mt-4">
              <PracticeListeningPlayer
                title={group.title || title}
                audioFile={{
                  id: group.audioFile.id,
                  originalName: group.audioFile.originalName,
                  hasSyncedTranscript: group.audioFile.hasSyncedTranscript,
                }}
                vocabEnabled={vocabEnabled}
                allowTranscript={!timeLimitMin}
                embedded
              />
            </div>
          )}
          {group.mediaFile && (
            <div className="mt-4">
              {group.mediaFile.mimeType.startsWith("audio/") ? (
                <PracticeListeningPlayer
                  title={group.title || group.mediaFile.originalName}
                  audioFile={{
                    id: group.mediaFile.id,
                    originalName: group.mediaFile.originalName,
                    hasSyncedTranscript: group.mediaFile.hasSyncedTranscript,
                  }}
                  vocabEnabled={vocabEnabled}
                  allowTranscript={!timeLimitMin}
                  embedded
                />
              ) : group.mediaFile.mimeType.startsWith("video/") ? (
                <VibeMediaPlayer
                  kind="video"
                  src={`/api/files/${group.mediaFile.id}`}
                  mimeType={group.mediaFile.mimeType}
                  title={group.mediaFile.originalName}
                />
              ) : group.mediaFile.mimeType.startsWith("image/") ? (
                <VibeZoomableImage
                  src={`/api/files/${group.mediaFile.id}`}
                  alt={group.mediaFile.originalName}
                  className="max-h-80 w-full rounded-lg border border-vibe-border object-contain"
                  containerClassName="w-full"
                />
              ) : (
                <VibeDocumentViewer
                  fileId={group.mediaFile.id}
                  fileName={group.mediaFile.originalName}
                  mimeType={group.mediaFile.mimeType}
                />
              )}
            </div>
          )}
          {group.passageText && (
            <div className="prose-reading mt-4 whitespace-pre-wrap break-words rounded-xl border border-vibe-border bg-vibe-canvas p-4 text-[15px] sm:p-5">
              {group.passageText}
            </div>
          )}

          <div className="mt-5 space-y-5">
            {group.questions.map((q) => {
              const val = answers[q.id] ?? { responseText: "", selectedOptions: [] };
              const normalizedOptions = q.normalizedOptions;
              const isChoice = [
                "SINGLE_CHOICE",
                "TRUE_FALSE_NOT_GIVEN",
                "YES_NO_NOT_GIVEN",
                "MATCHING_HEADINGS",
                "MATCHING_INFO",
              ].includes(q.type);
              return (
                <div key={q.id} className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-tabular text-xs font-bold text-vibe-brand">
                      <span className="font-mono">Q{q.questionNumber ?? ""}</span> · {q.points}{" "}
                      {q.points === 1 ? t.exercises.pointUnitSingular : t.exercises.pointsUnitShort}
                    </span>
                    {q.maxWords && (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        {t.exercises.maxWordsHint} {q.maxWords}{" "}
                        {q.maxWords === 1 ? t.exercises.wordUnitSingular : t.exercises.wordsUnit}
                      </span>
                    )}
                  </div>
                  <p className="mb-3 break-words text-sm font-semibold text-vibe-ink">{q.prompt}</p>

                  {isChoice ? (
                    <div className="space-y-2">
                      {normalizedOptions.map((opt) => (
                        <label
                          key={opt.key}
                          className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${
                            val.selectedOptions.includes(opt.key)
                              ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] font-semibold"
                              : "border-vibe-border bg-vibe-surface hover:border-vibe-border-strong"
                          }`}
                        >
                          <input
                            type="radio"
                            disabled={editLocked}
                            name={`q-${q.id}`}
                            checked={val.selectedOptions.includes(opt.key)}
                            onChange={() => setSingleChoice(q.id, opt.key)}
                          />
                          {opt.key !== opt.label && (
                            <span className="font-mono text-xs font-bold">{opt.key}.</span>
                          )}
                          <span className="min-w-0 break-words">{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  ) : q.type === "MULTIPLE_CHOICE" ? (
                    <div className="space-y-2">
                      {normalizedOptions.map((opt) => (
                        <label
                          key={opt.key}
                          className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${
                            val.selectedOptions.includes(opt.key)
                              ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] font-semibold"
                              : "border-vibe-border bg-vibe-surface hover:border-vibe-border-strong"
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={editLocked}
                            checked={val.selectedOptions.includes(opt.key)}
                            onChange={() => toggleMultiChoice(q.id, opt.key)}
                          />
                          {opt.key !== opt.label && (
                            <span className="font-mono text-xs font-bold">{opt.key}.</span>
                          )}
                          <span className="min-w-0 break-words">{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  ) : q.type === "FREE_WRITING" ? (
                    <div>
                      <textarea
                        rows={10}
                        disabled={editLocked}
                        aria-label={`Q${q.questionNumber ?? ""} ${q.prompt}`}
                        className="vibe-textarea p-3.5 leading-relaxed"
                        placeholder={t.exercises.essayPlaceholder}
                        value={val.responseText}
                        onChange={(e) => setText(q.id, e.target.value)}
                      />
                      <div className="mt-1.5 text-right font-tabular text-xs text-vibe-sub">
                        {countWords(val.responseText)} {t.exercises.wordsUnit}
                      </div>
                    </div>
                  ) : q.type === "SPEAKING_AUDIO" || q.type === "FILE_UPLOAD" ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="vibe-btn-secondary max-w-full min-w-0 cursor-pointer">
                          <Upload className="h-4 w-4 shrink-0" />
                          <span className="truncate">{val.responseText || t.exercises.uploadResponseFile}</span>
                          <input
                            type="file"
                            accept={q.type === "SPEAKING_AUDIO" ? "audio/*" : undefined}
                            disabled={editLocked}
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              void uploadStudentFile(file, q.id);
                            }}
                          />
                        </label>
                        {val.fileAssetId && !editLocked && (
                          <button
                            type="button"
                            onClick={() => {
                              setDirty(true);
                              setAnswers((prev) => ({
                                ...prev,
                                [q.id]: { responseText: "", selectedOptions: [], fileAssetId: null },
                              }));
                            }}
                            aria-label={t.exercises.removeFileLabel}
                            title={t.exercises.removeFileLabel}
                            className="vibe-icon-btn vibe-icon-btn-danger"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {q.type === "SPEAKING_AUDIO" && val.fileAssetId && (
                        <audio controls className="w-full" src={`/api/files/${val.fileAssetId}`} />
                      )}
                    </div>
                  ) : (
                    <input
                      type="text"
                      disabled={editLocked}
                      aria-label={`Q${q.questionNumber ?? ""} ${q.prompt}`}
                      className="vibe-input sm:max-w-md"
                      placeholder={t.exercises.typeAnswerPh}
                      value={val.responseText}
                      onChange={(e) => setText(q.id, e.target.value)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      ))}

      <div className="flex flex-wrap items-center justify-end gap-2 pb-8">
        <Button isDisabled={editLocked} isLoading={busy} onClick={() => send("save")}>
          <Save className="mr-1.5 h-4 w-4" /> {t.exercises.saveDraft}
        </Button>
        <Button
          variation="primary"
          isDisabled={editLocked && !canFinalizeExpired}
          isLoading={busy}
          onClick={() => (canFinalizeExpired ? send("submit") : setConfirmSubmitOpen(true))}
        >
          <Send className="mr-1.5 h-4 w-4" />{" "}
          {canFinalizeExpired ? t.exercises.submitExpiredBtn : t.exercises.submitAssignment}
        </Button>
      </div>

      <ModalDialog
        open={confirmSubmitOpen}
        onClose={() => !busy && setConfirmSubmitOpen(false)}
        title={t.exercises.submitConfirmTitle}
        subtitle={title}
      >
        <p className="text-sm text-vibe-sub">
          {unansweredCount > 0
            ? `${t.exercises.submitConfirmUnanswered} (${unansweredCount})`
            : t.exercises.submitConfirmAllAnswered}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
          <Button type="button" isDisabled={busy} onClick={() => setConfirmSubmitOpen(false)}>
            {t.common.cancel}
          </Button>
          <Button type="button" variation="primary" isLoading={busy} onClick={() => send("submit")}>
            <Send className="mr-1.5 h-4 w-4" /> {t.exercises.submitAssignment}
          </Button>
        </div>
      </ModalDialog>
      {worksheetFile && (
        <ModalDialog
          open={worksheetPreviewOpen}
          onClose={() => setWorksheetPreviewOpen(false)}
          title={worksheetFile.originalName}
          size="lg"
        >
          <VibeDocumentViewer
            fileId={worksheetFile.id}
            fileName={worksheetFile.originalName}
            title={worksheetFile.originalName}
          />
        </ModalDialog>
      )}
    </div>
  );
}
