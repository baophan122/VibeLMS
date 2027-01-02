"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Heading,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Text,
} from "@aws-amplify/ui-react";
import {
  AlertTriangle,
  CloudUpload,
  Database,
  HardDrive,
  Loader2,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";
import { ConfirmDialog, ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateTime } from "@/lib/utils";
import type {
  AdminStorageSnapshot,
  DriveOffloadJobStatus,
} from "@/lib/admin/storage-ops";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function AdminStorageOpsCard() {
  const { t, locale } = useLocale();
  const [snapshot, setSnapshot] = useState<AdminStorageSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const includeEditedId = useId();
  const [confirmKind, setConfirmKind] = useState<
    | "prune_tts_cache"
    | "prune_preview_cache"
    | "offload_to_drive"
    | "regenerate_all_transcripts"
    | null
  >(null);
  const [includeTeacherEdited, setIncludeTeacherEdited] = useState(false);

  const closeConfirm = useCallback(() => {
    setConfirmKind(null);
    setIncludeTeacherEdited(false);
  }, []);
  const lastJobsPollAtRef = useRef(0);
  const prevOffloadStatusRef = useRef<DriveOffloadJobStatus["status"] | null>(null);
  const mountedRef = useRef(true);
  const pollGenRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);

  const abortActivePoll = useCallback(() => {
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
  }, []);

  const loadSnapshot = useCallback(async () => {
    const gen = ++pollGenRef.current;
    abortActivePoll();
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    try {
      const res = await fetch("/api/admin/storage", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("load failed");
      const data = (await res.json()) as AdminStorageSnapshot;
      if (!mountedRef.current || pollGenRef.current !== gen || controller.signal.aborted) {
        return;
      }
      setSnapshot(data);
      prevOffloadStatusRef.current = data.offloadJob?.status ?? null;
    } catch {
      if (mountedRef.current && pollGenRef.current === gen && !controller.signal.aborted) {
        setNotice({ kind: "error", text: t.admin.storageLoadError });
      }
    } finally {
      if (mountedRef.current && pollGenRef.current === gen && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [abortActivePoll, t.admin.storageLoadError]);

  const pollTranscriptionJobs = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const gen = pollGenRef.current;
    pollAbortRef.current?.abort();
    const controller = new AbortController();
    pollAbortRef.current = controller;
    lastJobsPollAtRef.current = Date.now();
    try {
      const res = await fetch("/api/admin/storage?jobsOnly=1", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as {
        transcription?: AdminStorageSnapshot["transcription"];
        offloadJob?: DriveOffloadJobStatus;
      };
      if (
        !mountedRef.current ||
        pollGenRef.current !== gen ||
        controller.signal.aborted
      ) {
        return;
      }
      if (data.transcription || data.offloadJob) {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                ...(data.transcription ? { transcription: data.transcription } : {}),
                ...(data.offloadJob ? { offloadJob: data.offloadJob } : {}),
              }
            : prev,
        );
      }
      if (data.offloadJob) {
        const prevStatus = prevOffloadStatusRef.current;
        const nextStatus = data.offloadJob.status;
        prevOffloadStatusRef.current = nextStatus;
        if (prevStatus === "running" && nextStatus === "completed") {
          setNotice({
            kind: "success",
            text: t.admin.offloadCompleted
              .replace("{migrated}", String(data.offloadJob.migrated))
              .replace("{freed}", formatBytes(data.offloadJob.freedBytes)),
          });
          void loadSnapshot();
        } else if (prevStatus === "running" && nextStatus === "failed") {
          setNotice({
            kind: "error",
            text: t.admin.offloadFailed.replace("{failed}", String(data.offloadJob.failed)),
          });
          void loadSnapshot();
        }
      }
    } catch {
      // Ignore transient poll/abort errors; manual refresh handles full reload
    }
  }, [loadSnapshot, t.admin.offloadCompleted, t.admin.offloadFailed]);

  useEffect(() => {
    mountedRef.current = true;
    void loadSnapshot();
    return () => {
      mountedRef.current = false;
      pollGenRef.current += 1;
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
      pollAbortRef.current?.abort();
      pollAbortRef.current = null;
    };
  }, [loadSnapshot]);

  const offloadRunning = snapshot?.offloadJob?.status === "running";
  const hasActiveJobs = Boolean(
    snapshot &&
      (snapshot.transcription.counts.queued > 0 ||
        snapshot.transcription.counts.processing > 0 ||
        offloadRunning),
  );
  const pollIntervalMs = offloadRunning ? 2500 : 5000;

  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void pollTranscriptionJobs();
    }, pollIntervalMs);
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastJobsPollAtRef.current < pollIntervalMs) return;
      void pollTranscriptionJobs();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hasActiveJobs, pollIntervalMs, pollTranscriptionJobs]);

  async function runAction(
    payload:
      | { action: "prune_tts_cache" }
      | { action: "prune_preview_cache" }
      | { action: "offload_to_drive" }
      | { action: "retry_transcript"; fileAssetId: string }
      | { action: "cancel_transcript"; fileAssetId: string }
      | { action: "clear_failed_transcripts" }
      | { action: "regenerate_all_transcripts"; includeTeacherEdited?: boolean },
    key: string,
  ) {
    if (busyAction) return;
    pollGenRef.current += 1;
    abortActivePoll();
    setBusyAction(key);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/storage/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        action?: string;
        deletedCount?: number;
        freedBytes?: number;
        fileName?: string | null;
        clearedCount?: number;
        queuedCount?: number;
        skippedActive?: number;
        skippedEdited?: number;
        summary?: string;
        error?: string;
        code?: string;
        started?: boolean;
        job?: DriveOffloadJobStatus;
        snapshot?: AdminStorageSnapshot;
      };
      if (!mountedRef.current) return;
      if (!res.ok) {
        setNotice({ kind: "error", text: data.error ?? t.admin.storageLoadError });
        return;
      }
      pollGenRef.current += 1;
      abortActivePoll();
      if (data.snapshot) {
        setSnapshot(data.snapshot);
      } else if (data.job) {
        setSnapshot((prev) => (prev ? { ...prev, offloadJob: data.job! } : prev));
      }
      if (payload.action === "offload_to_drive") {
        const effectiveJob = data.snapshot?.offloadJob ?? data.job;
        const effectiveStatus = effectiveJob?.status ?? null;
        prevOffloadStatusRef.current = effectiveStatus;
        if (data.started === false) {
          setNotice({ kind: "success", text: t.admin.offloadNothingToDo });
        } else if (effectiveStatus === "completed" && effectiveJob) {
          setNotice({
            kind: "success",
            text: t.admin.offloadCompleted
              .replace("{migrated}", String(effectiveJob.migrated))
              .replace("{freed}", formatBytes(effectiveJob.freedBytes)),
          });
        } else if (effectiveStatus === "failed" && effectiveJob) {
          setNotice({
            kind: "error",
            text: t.admin.offloadFailed.replace("{failed}", String(effectiveJob.failed)),
          });
        }
      } else if (payload.action === "prune_tts_cache" && typeof data.deletedCount === "number") {
        setNotice({
          kind: "success",
          text: t.admin.storagePrunedTtsSummary
            .replace("{count}", String(data.deletedCount))
            .replace("{size}", formatBytes(data.freedBytes ?? 0)),
        });
      } else if (
        payload.action === "prune_preview_cache" &&
        typeof data.deletedCount === "number"
      ) {
        setNotice({
          kind: "success",
          text: t.admin.storagePrunedPreviewSummary
            .replace("{count}", String(data.deletedCount))
            .replace("{size}", formatBytes(data.freedBytes ?? 0)),
        });
      } else if (payload.action === "retry_transcript") {
        const jobName =
          data.fileName?.trim() ||
          snapshot?.transcription.jobs.find((j) => j.fileAssetId === payload.fileAssetId)
            ?.fileName ||
          t.admin.queueColFile;
        setNotice({
          kind: "success",
          text: t.admin.storageRetriedTranscriptSummary.replace("{name}", jobName),
        });
      } else if (payload.action === "cancel_transcript") {
        const jobName =
          data.fileName?.trim() ||
          snapshot?.transcription.jobs.find((j) => j.fileAssetId === payload.fileAssetId)
            ?.fileName ||
          t.admin.queueColFile;
        setNotice({
          kind: "success",
          text: t.admin.storageCancelledTranscriptSummary.replace("{name}", jobName),
        });
      } else if (
        payload.action === "clear_failed_transcripts" &&
        typeof data.clearedCount === "number"
      ) {
        setNotice({
          kind: "success",
          text: t.admin.storageClearedFailedSummary.replace("{count}", String(data.clearedCount)),
        });
      } else if (
        payload.action === "regenerate_all_transcripts" &&
        typeof data.queuedCount === "number"
      ) {
        const skippedNote =
          typeof data.skippedEdited === "number" && data.skippedEdited > 0
            ? ` ${t.admin.regenerateAllSkippedEditedNote.replace(
                "{count}",
                String(data.skippedEdited),
              )}`
            : "";
        setNotice({
          kind: "success",
          text:
            data.queuedCount > 0
              ? `${t.admin.storageRegeneratedAllSummary.replace("{count}", String(data.queuedCount))}${skippedNote}`
              : `${t.admin.storageRegenerateAllNothingSummary}${skippedNote}`,
        });
      } else {
        setNotice({ kind: "success", text: t.admin.storageActionSuccess });
      }
    } catch {
      if (mountedRef.current) {
        setNotice({ kind: "error", text: t.admin.storageLoadError });
      }
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
        setConfirmKind(null);
        setIncludeTeacherEdited(false);
      }
    }
  }

  function statusBadgeVariation(status: string): "info" | "warning" | "success" | "error" {
    if (status === "READY") return "success";
    if (status === "FAILED") return "error";
    if (status === "PROCESSING") return "warning";
    return "info";
  }

  function statusLabel(status: string): string {
    if (status === "READY") return t.admin.queueStatusReady;
    if (status === "FAILED") return t.admin.queueStatusFailed;
    if (status === "PROCESSING") return t.admin.queueStatusProcessing;
    return t.admin.queueStatusQueued;
  }

  function formatJobErrorMessage(errorMessage: string): string {
    if (
      errorMessage === "CANCELLED_BY_ADMIN" ||
      errorMessage === "Cancelled by administrator."
    ) {
      return t.admin.transcriptCancelledByAdmin;
    }
    return errorMessage;
  }

  return (
    <Card variation="outlined" padding="1.5rem">
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <Heading level={5} className="font-bold">
              {t.admin.storageOpsTitle}
            </Heading>
            <Text variation="tertiary" fontSize="0.82rem" className="mt-1 block">
              {t.admin.storageOpsSubtitle}
            </Text>
          </div>
          <button
            type="button"
            disabled={loading || Boolean(busyAction)}
            onClick={() => void loadSnapshot()}
            aria-label={t.admin.storageRefreshAria}
            title={t.admin.storageRefreshAria}
            className="vibe-icon-btn vibe-icon-btn-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {notice && (
          <Alert
            variation={notice.kind === "success" ? "success" : "error"}
            isDismissible
            onDismiss={() => setNotice(null)}
          >
            {notice.text}
          </Alert>
        )}

        {snapshot && (
          <>
            {/* Storage Breakdown Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                  <span>{t.admin.storageLocalUploads}</span>
                  <HardDrive className="h-4 w-4 text-vibe-brand" />
                </div>
                <div className="mt-1.5 font-mono font-tabular text-lg font-extrabold text-vibe-ink">
                  {formatBytes(snapshot.disk.uploads.bytes)}
                </div>
                <div className="mt-0.5 font-tabular text-[11px] text-vibe-sub">
                  {snapshot.files.localCount} {t.admin.storageFilesUnit}
                </div>
              </div>

              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                  <span>{t.admin.storageCloudFiles}</span>
                  <CloudUpload className="h-4 w-4 text-vibe-secondary" />
                </div>
                <div className="mt-1.5 font-mono font-tabular text-lg font-extrabold text-vibe-ink">
                  {formatBytes(snapshot.files.driveBytes)}
                </div>
                <div className="mt-0.5 font-tabular text-[11px] text-vibe-sub">
                  {snapshot.files.driveCount} {t.admin.storageFilesUnit}
                </div>
              </div>

              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                  <span>{t.admin.storageCaches}</span>
                  <Trash2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="mt-1.5 font-mono font-tabular text-lg font-extrabold text-vibe-ink">
                  {formatBytes(
                    snapshot.disk.ttsCache.bytes + snapshot.disk.previewCache.bytes,
                  )}
                </div>
                <div className="mt-0.5 font-tabular text-[11px] text-vibe-sub">
                  {t.admin.storageTtsLabel}: {formatBytes(snapshot.disk.ttsCache.bytes)} ·{" "}
                  {t.admin.storagePreviewLabel}: {formatBytes(snapshot.disk.previewCache.bytes)}
                </div>
              </div>

              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                  <span>{t.admin.storageDatabase}</span>
                  <Database className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="mt-1.5 font-mono font-tabular text-lg font-extrabold text-vibe-ink">
                  {formatBytes(snapshot.disk.databaseBytes)}
                </div>
                <div className="mt-0.5 font-tabular text-[11px] text-vibe-sub">
                  {t.admin.storageTotalTracked.replace(
                    "{size}",
                    formatBytes(snapshot.disk.totalTrackedBytes),
                  )}
                </div>
              </div>
            </div>

            {/* Maintenance Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction) || snapshot.disk.ttsCache.files === 0}
                onClick={() => setConfirmKind("prune_tts_cache")}
                className="vibe-btn-secondary vibe-btn-sm disabled:opacity-50"
              >
                {busyAction === "prune_tts_cache" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                {t.admin.pruneTtsBtn} ({formatBytes(snapshot.disk.ttsCache.bytes)})
              </button>

              <button
                type="button"
                disabled={Boolean(busyAction) || snapshot.disk.previewCache.files === 0}
                onClick={() => setConfirmKind("prune_preview_cache")}
                className="vibe-btn-secondary vibe-btn-sm disabled:opacity-50"
              >
                {busyAction === "prune_preview_cache" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                {t.admin.prunePreviewBtn} ({formatBytes(snapshot.disk.previewCache.bytes)})
              </button>

              <button
                type="button"
                disabled={
                  Boolean(busyAction) ||
                  offloadRunning ||
                  !snapshot.drive.ready ||
                  snapshot.files.offloadEligibleCount === 0
                }
                onClick={() => setConfirmKind("offload_to_drive")}
                className="vibe-btn-primary vibe-btn-sm disabled:opacity-50"
              >
                {busyAction === "offload_to_drive" || offloadRunning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="h-3.5 w-3.5" />
                )}
                {t.admin.offloadDriveBtn}
                {snapshot.files.offloadEligibleCount > 0
                  ? ` (${snapshot.files.offloadEligibleCount} · ${formatBytes(
                      snapshot.files.offloadEligibleBytes,
                    )})`
                  : ""}
              </button>
            </div>

            {offloadRunning && snapshot.offloadJob && (
              <div
                role="status"
                aria-live="polite"
                className="space-y-2 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 font-semibold text-vibe-ink">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-vibe-brand" />
                    {t.admin.offloadRunning}
                  </span>
                  <span className="font-tabular text-vibe-sub">
                    {t.admin.offloadProgress
                      .replace("{processed}", String(snapshot.offloadJob.processedFiles))
                      .replace("{total}", String(snapshot.offloadJob.totalFiles))}
                  </span>
                </div>
                <progress
                  className="vibe-progress w-full"
                  value={
                    snapshot.offloadJob.totalFiles > 0
                      ? Math.min(
                          100,
                          Math.round(
                            ((snapshot.offloadJob.processedFiles +
                              (snapshot.offloadJob.currentFileTotalBytes > 0
                                ? Math.min(
                                    1,
                                    snapshot.offloadJob.currentFileBytesUploaded /
                                      snapshot.offloadJob.currentFileTotalBytes,
                                  )
                                : 0)) /
                              snapshot.offloadJob.totalFiles) *
                              100,
                          ),
                        )
                      : 0
                  }
                  max={100}
                  aria-label={t.admin.offloadRunning}
                />
                {snapshot.offloadJob.currentFileName && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-vibe-dim">
                    <span className="truncate font-tabular">
                      {t.admin.offloadCurrentFile.replace(
                        "{name}",
                        snapshot.offloadJob.currentFileName,
                      )}
                    </span>
                    <span className="shrink-0 font-mono font-tabular">
                      {formatBytes(snapshot.offloadJob.currentFileBytesUploaded)} /{" "}
                      {formatBytes(snapshot.offloadJob.currentFileTotalBytes)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Transcription Queue */}
            <div className="space-y-3 border-t border-vibe-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Heading level={6} className="text-sm font-bold">
                    {t.admin.queueTitle}
                  </Heading>
                  <Badge
                    size="small"
                    variation={
                      snapshot.transcription.runtime.activeWorkers > 0
                        ? "success"
                        : "info"
                    }
                    className="shrink-0 whitespace-nowrap font-tabular"
                  >
                    {snapshot.transcription.runtime.activeWorkers > 0
                      ? t.admin.queueWorkersActive
                          .replace("{active}", String(snapshot.transcription.runtime.activeWorkers))
                          .replace("{max}", String(snapshot.transcription.runtime.maxConcurrency))
                      : snapshot.transcription.runtime.workerRunning
                        ? t.admin.queueRuntimeReady.replace(
                            "{max}",
                            String(snapshot.transcription.runtime.maxConcurrency),
                          )
                        : t.admin.queueRuntimeIdle}
                  </Badge>
                  <span className="font-tabular text-xs text-vibe-sub">
                    {t.admin.queueStatusQueued}: {snapshot.transcription.counts.queued} ·{" "}
                    {t.admin.queueStatusProcessing}: {snapshot.transcription.counts.processing} ·{" "}
                    {t.admin.queueStatusFailed}: {snapshot.transcription.counts.failed} ·{" "}
                    {t.admin.queueStatusReady}: {snapshot.transcription.counts.ready}
                  </span>
                </div>
                {(snapshot.transcription.counts.ready + snapshot.transcription.counts.failed > 0 ||
                  snapshot.transcription.counts.failed > 0) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {snapshot.transcription.counts.ready + snapshot.transcription.counts.failed > 0 && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          setIncludeTeacherEdited(false);
                          setConfirmKind("regenerate_all_transcripts");
                        }}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t.admin.queueRegenerateAllBtn} (
                        {snapshot.transcription.counts.ready + snapshot.transcription.counts.failed})
                      </button>
                    )}
                    {snapshot.transcription.counts.failed > 0 && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void runAction({ action: "clear_failed_transcripts" }, "clear_failed")
                        }
                        className="vibe-btn-danger vibe-btn-sm"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t.admin.queueClearFailedBtn} ({snapshot.transcription.counts.failed})
                      </button>
                    )}
                  </div>
                )}
              </div>

              {snapshot.transcription.jobs.length === 0 ? (
                <p className="text-xs text-vibe-sub">{t.admin.queueEmpty}</p>
              ) : (
                <Card variation="outlined" padding="0" className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <Table highlightOnHover variation="striped" className="min-w-[600px]">
                      <TableHead>
                        <TableRow>
                          <TableCell as="th" className="whitespace-nowrap">
                            {t.admin.queueColFile}
                          </TableCell>
                          <TableCell as="th" className="whitespace-nowrap">
                            {t.admin.queueColStatus}
                          </TableCell>
                          <TableCell as="th" className="whitespace-nowrap">
                            {t.admin.queueColUpdated}
                          </TableCell>
                          <TableCell as="th" className="whitespace-nowrap text-right">
                            {t.admin.queueColActions}
                          </TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {snapshot.transcription.jobs.map((job) => (
                          <TableRow key={job.id}>
                            <TableCell>
                              <div className="max-w-xs truncate text-xs font-semibold text-vibe-ink">
                                {job.fileName}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-tabular text-[11px] text-vibe-dim">
                                <span className="font-mono">{formatBytes(job.sizeBytes)}</span>
                                {job.errorMessage && (
                                  <span className="truncate text-red-600 dark:text-red-400">
                                    · {formatJobErrorMessage(job.errorMessage)}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <div className="flex flex-nowrap items-center gap-1.5">
                                <Badge
                                  size="small"
                                  variation={statusBadgeVariation(job.status)}
                                  className="shrink-0 whitespace-nowrap"
                                >
                                  {statusLabel(job.status)}
                                </Badge>
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap font-tabular text-xs text-vibe-sub">
                              {formatDateTime(job.updatedAt, locale)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <div className="flex flex-nowrap items-center justify-end gap-1.5">
                                {(job.status === "FAILED" || job.status === "READY") && (
                                  <button
                                    type="button"
                                    disabled={Boolean(busyAction)}
                                    onClick={() =>
                                      void runAction(
                                        {
                                          action: "retry_transcript",
                                          fileAssetId: job.fileAssetId,
                                        },
                                        `retry:${job.fileAssetId}`,
                                      )
                                    }
                                    className="vibe-btn-secondary vibe-btn-sm"
                                  >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    {job.status === "READY"
                                      ? t.transcript.regenerateBtn
                                      : t.admin.queueRetryBtn}
                                  </button>
                                )}
                                {(job.status === "QUEUED" || job.status === "PROCESSING") && (
                                  <button
                                    type="button"
                                    disabled={Boolean(busyAction)}
                                    onClick={() =>
                                      void runAction(
                                        {
                                          action: "cancel_transcript",
                                          fileAssetId: job.fileAssetId,
                                        },
                                        `cancel:${job.fileAssetId}`,
                                      )
                                    }
                                    className="vibe-btn-danger vibe-btn-sm"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    {t.admin.queueCancelBtn}
                                  </button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              )}
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmKind && confirmKind !== "regenerate_all_transcripts")}
        onClose={closeConfirm}
        onConfirm={() => {
          if (!confirmKind || confirmKind === "regenerate_all_transcripts") return;
          void runAction({ action: confirmKind }, confirmKind);
        }}
        title={
          confirmKind === "offload_to_drive"
            ? t.admin.offloadDriveConfirmTitle
            : t.admin.pruneCacheConfirmTitle
        }
        body={
          confirmKind === "offload_to_drive"
            ? t.admin.offloadDriveConfirmBody
            : t.admin.pruneCacheConfirmBody
        }
        destructive={confirmKind !== "offload_to_drive"}
        confirmLabel={
          confirmKind === "offload_to_drive"
            ? t.admin.offloadDriveConfirmBtn
            : t.admin.pruneCacheConfirmBtn
        }
        busy={Boolean(busyAction)}
      />

      {(() => {
        const totalRegenerableCount =
          (snapshot?.transcription.counts.ready ?? 0) +
          (snapshot?.transcription.counts.failed ?? 0);
        const editedReadyCount = snapshot?.transcription.editedReadyCount ?? 0;
        const targetRegenerateCount = includeTeacherEdited
          ? totalRegenerableCount
          : Math.max(0, totalRegenerableCount - editedReadyCount);

        return (
          <ModalDialog
            open={confirmKind === "regenerate_all_transcripts"}
            onClose={() => {
              if (!busyAction) closeConfirm();
            }}
            title={t.admin.regenerateAllConfirmTitle}
          >
            <div className="space-y-4">
              <p className="text-sm text-vibe-sub">
                {t.admin.regenerateAllConfirmBody.replace(
                  "{count}",
                  String(targetRegenerateCount),
                )}
              </p>

              {!includeTeacherEdited && editedReadyCount > 0 && (
                <p className="rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 font-tabular text-xs font-medium text-vibe-sub">
                  {t.admin.regenerateAllSkippedEditedNote.replace(
                    "{count}",
                    String(editedReadyCount),
                  )}
                </p>
              )}

              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <label
                  htmlFor={includeEditedId}
                  className="flex cursor-pointer items-start gap-2.5 text-sm font-medium text-vibe-ink"
                >
                  <input
                    id={includeEditedId}
                    type="checkbox"
                    checked={includeTeacherEdited}
                    disabled={Boolean(busyAction)}
                    onChange={(e) => setIncludeTeacherEdited(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-vibe-border-strong accent-vibe-primary"
                  />
                  <span className="leading-snug">
                    {t.admin.regenerateAllIncludeEditedLabel}
                  </span>
                </label>
              </div>

              {includeTeacherEdited && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 dark:border-red-800/80 dark:bg-red-950/45 dark:text-red-300"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.admin.regenerateAllOverwriteWarning}</span>
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" isDisabled={Boolean(busyAction)} onClick={closeConfirm}>
                {t.common.cancel}
              </Button>
              <Button
                type="button"
                variation={includeTeacherEdited ? "destructive" : "primary"}
                isDisabled={
                  Boolean(busyAction) || (!includeTeacherEdited && targetRegenerateCount === 0)
                }
                isLoading={busyAction === "regenerate_all_transcripts"}
                onClick={() => {
                  void runAction(
                    {
                      action: "regenerate_all_transcripts",
                      includeTeacherEdited,
                    },
                    "regenerate_all_transcripts",
                  );
                }}
              >
                {includeTeacherEdited && <AlertTriangle className="mr-1.5 h-4 w-4" />}
                {t.admin.regenerateAllConfirmBtn}
              </Button>
            </div>
          </ModalDialog>
        );
      })()}
    </Card>
  );
}
