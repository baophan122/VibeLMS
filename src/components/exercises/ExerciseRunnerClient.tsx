"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { Clock, Eye, FileDown, Send, Trash2, Upload, Save } from "lucide-react";
import { countWords } from "@/lib/ielts/answer-grader";
import { formatCountdown } from "@/lib/ielts/timer";
import { ModalDialog, PageHeader, SkillBadge } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { VibeMediaPlayer } from "@/components/media/VibeMediaPlayer";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";
import { VibeDocumentViewer } from "@/components/media/VibeDocumentViewer";
import { compressImageFile } from "@/lib/media/compress";
import { formatDateTime } from "@/lib/utils";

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
  mediaFile: { id: string; originalName: string; mimeType: string } | null;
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
  isRevision = false,
  revisionFeedback = null,
  hasActiveDraft = false,
  worksheetFile,
  initialAttachedFile = null,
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
  isRevision?: boolean;
  revisionFeedback?: string | null;
  hasActiveDraft?: boolean;
  worksheetFile: { id: string; originalName: string } | null;
  initialAttachedFile?: { id: string; originalName: string } | null;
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
  const clockOffsetRef = useRef<number>(
    initialNowMs != null ? initialNowMs - Date.now() : 0,
  );
  const [nowMs, setNowMs] = useState<number>(initialNowMs ?? Date.now());
  const [dirty, setDirty] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [worksheetPreviewOpen, setWorksheetPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    setNowMs(Date.now() + clockOffsetRef.current);
    if (!expiresAt && !openAt && !dueAt) return;
    const id = setInterval(() => setNowMs(Date.now() + clockOffsetRef.current), 1000);
    return () => clearInterval(id);
  }, [expiresAt, openAt, dueAt]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const notOpenYet = Boolean(openAt && nowMs < Date.parse(openAt));
  const pastDueLocked = Boolean(dueAt && !allowLate && !isRevision && nowMs > Date.parse(dueAt));
  const remainingSec = expiresAt ? Math.max(0, Math.floor((Date.parse(expiresAt) - nowMs) / 1000)) : null;
  const timeExpired = Boolean(expiresAt && !isRevision && nowMs > Date.parse(expiresAt));
  const editLocked = notOpenYet || pastDueLocked || timeExpired;
  const canFinalizeExpired = Boolean(timeExpired && hasActiveDraft && !notOpenYet && !pastDueLocked);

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
          setExpiresAt(String(data.submission.expiresAt));
        }
        setDirty(false);
        if (action === "save") {
          setSavedNotice(t.exercises.draftSaved);
        } else {
          router.push(`/submissions/${data.submission.id}`);
          router.refresh();
        }
      } finally {
        setBusy(false);
      }
    },
    [assignmentId, attachedFileId, answers, groups, router, t.exercises.deadlinePassed, t.exercises.draftSaved],
  );

  useEffect(() => {
    if (
      canFinalizeExpired &&
      remainingSec === 0 &&
      !autoSubmittedRef.current &&
      !busy
    ) {
      autoSubmittedRef.current = true;
      void send("submit");
    }
  }, [canFinalizeExpired, remainingSec, busy, send]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        eyebrow={t.exercises.assignmentEyebrow}
        title={title}
        subtitle={instructions || t.exercises.answerCarefully}
        actions={<SkillBadge skill={skill} />}
      />

      {(openAt || dueAt || remainingSec != null || timeLimitMin) && (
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
                {t.exercises.timeRemainingLabel}: <strong className="font-mono text-vibe-ink">{timeLimitMin} {t.ielts.minsUnit}</strong>
              </span>
            )}
          </div>
          {remainingSec != null && !isRevision && (
            <span
              className={`font-tabular inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${
                remainingSec === 0
                  ? "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300"
                  : remainingSec <= 300
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                    : "bg-[#1D4E89]/10 text-[#1D4E89] dark:text-[#93C5FD]"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {formatCountdown(remainingSec)}
            </span>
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
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </Card>
      )}

      {groups.map((group) => (
        <Card key={group.id} variation="outlined" padding="1.25rem">
          <Heading level={4} className="font-bold">
            {group.title}
          </Heading>
          {group.instructions && (
            <Text variation="secondary" fontSize="0.85rem" marginTop="0.25rem" className="block">
              {group.instructions}
            </Text>
          )}
          {group.mediaFile && (
            <div className="mt-4">
              {group.mediaFile.mimeType.startsWith("audio/") ? (
                <VibeMediaPlayer
                  kind="audio"
                  src={`/api/files/${group.mediaFile.id}`}
                  mimeType={group.mediaFile.mimeType}
                  title={group.mediaFile.originalName}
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
              const normalizedOptions = (q.options as Array<unknown>).map((opt, idx) =>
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
              );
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
                    <span className="font-mono text-xs font-bold text-[var(--vibe-primary,#1D4E89)] dark:text-[#60A5FA]">
                      Q{q.questionNumber ?? ""} · {q.points}{" "}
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
                              ? "border-[var(--vibe-primary,#1D4E89)] bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] font-semibold"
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
                              ? "border-[var(--vibe-primary,#1D4E89)] bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] font-semibold"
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
                        className="w-full rounded-lg border border-vibe-border bg-vibe-surface p-3.5 text-sm leading-relaxed focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
                        placeholder={t.exercises.essayPlaceholder}
                        value={val.responseText}
                        onChange={(e) => setText(q.id, e.target.value)}
                      />
                      <div className="mt-1.5 text-right font-mono text-xs text-vibe-sub">
                        {countWords(val.responseText)} {t.exercises.wordsUnit}
                      </div>
                    </div>
                  ) : q.type === "SPEAKING_AUDIO" || q.type === "FILE_UPLOAD" ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-vibe-border bg-vibe-surface px-4 py-2 text-xs font-semibold hover:bg-vibe-muted">
                          <Upload className="h-4 w-4 shrink-0" />
                          <span className="break-all">{val.responseText || t.exercises.uploadResponseFile}</span>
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
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
                      className="min-h-[42px] w-full rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2 text-sm focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:max-w-md"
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

      <div className="flex flex-wrap items-center justify-end gap-3 pb-8">
        <Button variation="link" isDisabled={editLocked} isLoading={busy} onClick={() => send("save")}>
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
        <div className="mt-5 flex justify-end gap-2">
          <Button isDisabled={busy} onClick={() => setConfirmSubmitOpen(false)}>
            {t.common.cancel}
          </Button>
          <Button variation="primary" isLoading={busy} onClick={() => send("submit")}>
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
