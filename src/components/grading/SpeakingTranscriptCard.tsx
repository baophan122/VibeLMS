"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  buildSegmentPrefixMaxEnd,
  findActiveSegmentId,
  formatTimestamp,
  type SerializedAudioTranscript,
  type TranscriptSegment,
} from "@/lib/asr/segments";
import { computeSpeakingFluencyMetrics } from "@/lib/asr/speaking-metrics";

const TranscriptSegmentRow = memo(function TranscriptSegmentRow({
  seg,
  isActive,
  activeTimeSec,
  onSeekTo,
  onSelectWord,
}: {
  seg: TranscriptSegment;
  isActive: boolean;
  activeTimeSec: number;
  onSeekTo: (sec: number) => void;
  onSelectWord?: (wordText: string, sec: number) => void;
}) {
  return (
    <div
      data-seg-id={seg.id}
      className={`flex items-start gap-2 rounded-md px-1.5 py-1 transition-colors ${
        isActive ? "bg-vibe-muted/70" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => onSeekTo(seg.start)}
        className="mt-0.5 inline-flex min-h-[40px] shrink-0 items-center rounded bg-vibe-canvas px-1.5 py-0.5 font-mono font-tabular text-[11px] font-semibold text-vibe-sub hover:text-vibe-brand sm:min-h-0"
      >
        {formatTimestamp(seg.start)}
      </button>
      <div className="min-w-0 flex-1 break-words text-vibe-ink">
        {seg.words && seg.words.length > 0 ? (
          seg.words.map((w, wi) => {
            const isActiveWord =
              isActive &&
              activeTimeSec >= Math.max(0, w.start - 0.05) &&
              activeTimeSec <= w.end + 0.08;
            return (
              <span key={`${seg.id}-w-${wi}`}>
                <button
                  type="button"
                  data-active-word={isActiveWord ? "true" : undefined}
                  onClick={() => {
                    onSeekTo(w.start);
                    onSelectWord?.(w.text, w.start);
                  }}
                  className={`inline rounded px-0.5 transition-colors hover:bg-vibe-muted ${
                    isActiveWord ? "vibe-brand-bg font-semibold" : "text-vibe-ink"
                  }`}
                >
                  {w.text}
                </button>{" "}
              </span>
            );
          })
        ) : (
          <button
            type="button"
            onClick={() => {
              onSeekTo(seg.start);
              onSelectWord?.(seg.text.slice(0, 80), seg.start);
            }}
            className="text-left hover:text-vibe-brand"
          >
            {seg.text}
          </button>
        )}
      </div>
    </div>
  );
});

export function SpeakingTranscriptCard({
  fileAssetId,
  editable,
  transcriptionEnabled,
  audioRef,
  currentTimeSec: externalCurrentTimeSec,
  onSeekTo,
  onSelectWord,
}: {
  fileAssetId: string;
  editable: boolean;
  transcriptionEnabled: boolean;
  audioRef?: React.RefObject<HTMLAudioElement | null>;
  currentTimeSec?: number;
  onSeekTo: (sec: number) => void;
  onSelectWord?: (wordText: string, sec: number) => void;
}) {
  const { t } = useLocale();
  const [transcript, setTranscript] = useState<SerializedAudioTranscript | null>(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [serverEnabled, setServerEnabled] = useState(transcriptionEnabled);
  const [internalTimeSec, setInternalTimeSec] = useState(0);
  const mountedRef = useRef(true);
  const fetchGenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const onSeekToRef = useRef(onSeekTo);
  const onSelectWordRef = useRef(onSelectWord);

  useEffect(() => {
    onSeekToRef.current = onSeekTo;
  }, [onSeekTo]);

  useEffect(() => {
    onSelectWordRef.current = onSelectWord;
  }, [onSelectWord]);

  const stableSeekTo = useCallback((sec: number) => {
    onSeekToRef.current(sec);
  }, []);

  const stableSelectWord = useCallback((wordText: string, sec: number) => {
    onSelectWordRef.current?.(wordText, sec);
  }, []);

  const fetchTranscript = useCallback(
    async (gen: number) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(`/api/files/${fileAssetId}/transcript`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
          enabled?: boolean;
          transcript?: SerializedAudioTranscript | null;
        };
        if (!mountedRef.current || fetchGenRef.current !== gen || controller.signal.aborted) {
          return;
        }
        if (typeof data.enabled === "boolean") setServerEnabled(data.enabled);
        setTranscript(data.transcript ?? null);
      } catch {
        // Ignore transient poll/abort errors
      } finally {
        if (mountedRef.current && fetchGenRef.current === gen && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [fileAssetId],
  );

  useEffect(() => {
    mountedRef.current = true;
    const gen = ++fetchGenRef.current;
    setTranscript(null);
    setLoading(true);
    setError(null);
    void fetchTranscript(gen);
    return () => {
      mountedRef.current = false;
      fetchGenRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [fetchTranscript]);

  // Poll every 3s while queued or processing (only while tab is visible)
  useEffect(() => {
    if (!transcript || (transcript.status !== "QUEUED" && transcript.status !== "PROCESSING")) {
      return;
    }
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchTranscript(fetchGenRef.current);
      }
    }, 3000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchTranscript(fetchGenRef.current);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [transcript, fetchTranscript]);

  const isTranscriptReady = Boolean(transcript && transcript.status === "READY");

  // Own the 15 Hz audioRef rAF subscription locally so AudioTimestampFeedback & SpeakingWaveformPlayer never re-render
  useEffect(() => {
    if (!audioRef || !isTranscriptReady || collapsed) return;
    const el = audioRef.current;
    if (!el) return;
    let rafId: number | null = null;
    let lastMs = 0;

    const tick = () => {
      const cur = audioRef.current;
      if (!cur) return;
      const now = performance.now();
      if (now - lastMs >= 65) {
        lastMs = now;
        setInternalTimeSec(cur.currentTime);
      }
      if (!cur.paused && !cur.ended) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const syncNow = () => {
      if (audioRef.current) setInternalTimeSec(audioRef.current.currentTime);
    };
    const onPlay = () => {
      if (rafId === null) rafId = requestAnimationFrame(tick);
    };
    const onStop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      syncNow();
    };

    syncNow();
    if (!el.paused && !el.ended) {
      rafId = requestAnimationFrame(tick);
    }

    el.addEventListener("timeupdate", syncNow);
    el.addEventListener("seeked", syncNow);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onStop);
    el.addEventListener("ended", onStop);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener("timeupdate", syncNow);
      el.removeEventListener("seeked", syncNow);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onStop);
      el.removeEventListener("ended", onStop);
    };
  }, [audioRef, fileAssetId, isTranscriptReady, collapsed]);

  const currentTimeSec = audioRef ? internalTimeSec : (externalCurrentTimeSec ?? 0);

  const sortedSegments = useMemo(() => {
    const segs = transcript?.segments;
    if (!segs || segs.length <= 1) return segs ?? [];
    for (let i = 1; i < segs.length; i++) {
      if (segs[i].start < segs[i - 1].start) {
        return [...segs].sort((a, b) => a.start - b.start);
      }
    }
    return segs;
  }, [transcript]);

  const prefixMaxEnd = useMemo(() => buildSegmentPrefixMaxEnd(sortedSegments), [sortedSegments]);

  const activeSegmentId = useMemo(() => {
    if (!transcript || transcript.status !== "READY" || currentTimeSec < 0) return null;
    return findActiveSegmentId(sortedSegments, currentTimeSec, prefixMaxEnd);
  }, [transcript, sortedSegments, prefixMaxEnd, currentTimeSec]);

  const activeWordKey = useMemo(() => {
    if (!activeSegmentId || !transcript) return null;
    const seg = transcript.segments.find((s) => s.id === activeSegmentId);
    if (!seg?.words?.length) return `${activeSegmentId}:seg`;
    for (let i = 0; i < seg.words.length; i++) {
      const w = seg.words[i];
      if (
        currentTimeSec >= Math.max(0, w.start - 0.05) &&
        currentTimeSec <= w.end + 0.08
      ) {
        return `${activeSegmentId}:${i}`;
      }
    }
    return `${activeSegmentId}:seg`;
  }, [activeSegmentId, transcript, currentTimeSec]);

  useEffect(() => {
    if (!autoFollow || !activeSegmentId || collapsed) return;
    const box = listRef.current;
    if (!box) return;
    const targetEl =
      box.querySelector<HTMLElement>('[data-active-word="true"]') ??
      box.querySelector<HTMLElement>(`[data-seg-id="${activeSegmentId}"]`);
    if (!targetEl) return;
    const boxRect = box.getBoundingClientRect();
    const elRect = targetEl.getBoundingClientRect();
    const relTop = elRect.top - boxRect.top + box.scrollTop;
    const relBottom = elRect.bottom - boxRect.top + box.scrollTop;
    if (relTop < box.scrollTop + 16 || relBottom > box.scrollTop + box.clientHeight - 20) {
      box.scrollTo({
        top: Math.max(0, relTop - box.clientHeight * 0.35),
        behavior: "smooth",
      });
    }
  }, [autoFollow, activeSegmentId, activeWordKey, collapsed]);

  async function triggerTranscription(force = false) {
    if (triggering) return;
    const gen = ++fetchGenRef.current;
    abortRef.current?.abort();
    abortRef.current = null;
    setTriggering(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/${fileAssetId}/transcript`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        transcript?: SerializedAudioTranscript;
        error?: string;
      };
      if (!mountedRef.current || fetchGenRef.current !== gen) return;
      if (!res.ok) {
        setError(data.error ?? t.transcript.generateError);
        return;
      }
      if (data.transcript) {
        setTranscript(data.transcript);
        setCollapsed(false);
      }
    } catch {
      if (mountedRef.current && fetchGenRef.current === gen) setError(t.transcript.generateError);
    } finally {
      if (mountedRef.current && fetchGenRef.current === gen) setTriggering(false);
    }
  }

  const metrics = useMemo(() => {
    if (!transcript || transcript.status !== "READY" || transcript.segments.length === 0) {
      return null;
    }
    return computeSpeakingFluencyMetrics(transcript.segments, transcript.durationSec);
  }, [transcript]);

  if (loading) return null;

  // For students (read-only), stay completely invisible if no ready transcript exists
  if (!editable && (!transcript || transcript.status !== "READY")) {
    return null;
  }

  // For teachers when no transcript exists yet
  if (!transcript) {
    if (!serverEnabled) return null;
    return (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-vibe-border-strong bg-vibe-canvas px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs text-vibe-sub">
          <FileText className="h-3.5 w-3.5 text-vibe-brand" />
          {t.grading.speakingTranscriptTitle}
        </span>
        <button
          type="button"
          disabled={triggering}
          onClick={() => void triggerTranscription(false)}
          className="vibe-btn-secondary vibe-btn-sm"
        >
          {triggering ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {t.grading.generateSpeakingTranscript}
        </button>
        {error && (
          <div
            role="alert"
            aria-live="assertive"
            className="w-full text-xs font-medium text-red-600 dark:text-red-400"
          >
            {error}
          </div>
        )}
      </div>
    );
  }

  const isInFlight = transcript.status === "QUEUED" || transcript.status === "PROCESSING";
  const isFailed = transcript.status === "FAILED";
  const isReady = transcript.status === "READY";

  const paceToneClass =
    metrics?.paceBand === "steady"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60"
      : metrics?.paceBand === "slow" || metrics?.paceBand === "fast"
        ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60"
        : "bg-vibe-muted text-vibe-sub border-vibe-border";

  const paceLabel =
    metrics?.paceBand === "steady"
      ? t.grading.paceSteady
      : metrics?.paceBand === "slow"
        ? t.grading.paceSlow
        : metrics?.paceBand === "fast"
          ? t.grading.paceFast
          : null;

  return (
    <div className="mt-3 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-vibe-ink">
          <FileText className="h-3.5 w-3.5 text-vibe-brand" />
          <span>{t.grading.speakingTranscriptTitle}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {editable && serverEnabled && !isInFlight && (
            <button
              type="button"
              disabled={triggering}
              onClick={() => void triggerTranscription(true)}
              aria-label={t.grading.regenerateTranscript}
              title={t.grading.regenerateTranscript}
              className="vibe-icon-btn vibe-icon-btn-sm"
            >
              {triggering ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          {isReady && (
            <button
              type="button"
              aria-expanded={!collapsed}
              onClick={() => setCollapsed((c) => !c)}
              className="vibe-btn-ghost vibe-btn-sm"
            >
              {collapsed ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  {t.grading.showTranscript}
                </>
              ) : (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  {t.grading.hideTranscript}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {isInFlight && (
        <div
          role="status"
          aria-live="polite"
          className="mt-2 flex items-center gap-2 text-xs text-vibe-sub"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-vibe-brand" />
          <span>{t.grading.transcribingAudio}</span>
        </div>
      )}

      {isFailed && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          <span>
            {transcript.errorMessage === "CANCELLED_BY_ADMIN" ||
            transcript.errorMessage === "Cancelled by administrator."
              ? t.admin.transcriptCancelledByAdmin
              : transcript.errorMessage || t.transcript.failedFallback}
          </span>
          {editable && serverEnabled && (
            <button
              type="button"
              disabled={triggering}
              onClick={() => void triggerTranscription(true)}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t.grading.regenerateTranscript}
            </button>
          )}
        </div>
      )}

      {isReady && !collapsed && (
        <div className="mt-2.5 space-y-2.5">
          {metrics && metrics.wordCount > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.grading.fluencyWpm}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span className="font-tabular text-sm font-extrabold text-vibe-ink">
                    {metrics.wordsPerMinute !== null ? (
                      <>
                        <span className="font-mono">{metrics.wordsPerMinute}</span>{" "}
                        <span className="text-xs font-semibold text-vibe-sub">
                          {t.grading.wpmUnit}
                        </span>
                      </>
                    ) : (
                      <span className="font-mono">—</span>
                    )}
                  </span>
                  {paceLabel && (
                    <span
                      className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${paceToneClass}`}
                    >
                      {paceLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.grading.fluencyWords}
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                  <span className="font-mono font-tabular text-sm font-extrabold text-vibe-ink">
                    {metrics.wordCount}
                  </span>
                  {metrics.lexicalDiversityPct !== null && (
                    <span className="font-tabular text-[11px] text-vibe-sub">
                      {metrics.lexicalDiversityPct}% {t.grading.fluencyUniquePct}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.grading.fluencyLongPauses}
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                  <span className="font-mono font-tabular text-sm font-extrabold text-vibe-ink">
                    {metrics.longPauseCount}
                  </span>
                  {metrics.longestPauseSec !== null && (
                    <span className="font-tabular text-[11px] text-vibe-sub">
                      {t.grading.maxPausePrefix} {metrics.longestPauseSec}s
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.grading.fluencyFillers}
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                  <span className="font-mono font-tabular text-sm font-extrabold text-vibe-ink">
                    {metrics.fillerCount}
                  </span>
                  <span className="truncate text-[11px] text-vibe-sub">
                    {metrics.fillerItems.length > 0
                      ? metrics.fillerItems
                          .slice(0, 3)
                          .map((f) => `${f.phrase}×${f.count}`)
                          .join(", ")
                      : t.grading.noFillersDetected}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-vibe-dim">
              {editable ? t.grading.clickWordToSeekHint : t.grading.clickWordToJumpHint}
            </p>
            <button
              type="button"
              aria-pressed={autoFollow}
              title={t.transcript.autoFollowTooltip}
              onClick={() => setAutoFollow((prev) => !prev)}
              className={autoFollow ? "vibe-pill vibe-pill-active" : "vibe-pill"}
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              {t.transcript.autoFollowLabel}
            </button>
          </div>

          <div
            ref={listRef}
            className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-vibe-border bg-vibe-surface p-2.5 text-sm leading-relaxed"
          >
            {transcript.segments.map((seg) => {
              const isActive = seg.id === activeSegmentId;
              return (
                <TranscriptSegmentRow
                  key={seg.id}
                  seg={seg}
                  isActive={isActive}
                  activeTimeSec={isActive ? currentTimeSec : -1}
                  onSeekTo={stableSeekTo}
                  onSelectWord={onSelectWord ? stableSelectWord : undefined}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
