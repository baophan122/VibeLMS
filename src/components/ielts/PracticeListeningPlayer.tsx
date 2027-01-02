"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Headphones,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { SyncedTranscriptPanel } from "@/components/media/SyncedTranscriptPanel";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatTimestamp, type TranscriptSegment } from "@/lib/asr/segments";

export interface PracticeListeningAudioFile {
  id: string;
  originalName: string;
  hasSyncedTranscript?: boolean;
}

const SPEED_OPTIONS = [0.75, 1, 1.25] as const;

/**
 * Self-contained IELTS Practice Mode Listening player with smooth word-level
 * synced transcript highlighting. Isolates high-frequency playback time ticks
 * from ExamRunnerClient so typing answers never suffers re-render lag.
 */
export function PracticeListeningPlayer({
  title,
  audioFile,
  fallbackTranscript,
  fallbackTranscriptLabel,
  vocabEnabled = true,
  embedded = false,
  allowTranscript = true,
  collapsible,
}: {
  title: string;
  audioFile: PracticeListeningAudioFile | null;
  fallbackTranscript?: string | null;
  fallbackTranscriptLabel?: string | null;
  vocabEnabled?: boolean;
  embedded?: boolean;
  allowTranscript?: boolean;
  collapsible?: boolean;
}) {
  const { t } = useLocale();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef(0);

  const canFold = collapsible ?? !embedded;
  const [folded, setFolded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [hasSyncedTranscript, setHasSyncedTranscript] = useState(
    Boolean(audioFile?.hasSyncedTranscript),
  );
  const [loopSegment, setLoopSegment] = useState<TranscriptSegment | null>(null);
  const loopSegmentRef = useRef<TranscriptSegment | null>(null);

  useEffect(() => {
    loopSegmentRef.current = loopSegment;
  }, [loopSegment]);

  const audioId = audioFile?.id ?? null;

  // Reset playback state when switching Listening parts (PER_SECTION mode)
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setDurationSec(0);
    setLoopSegment(null);
    setHasSyncedTranscript(Boolean(audioFile?.hasSyncedTranscript));
    lastTickRef.current = 0;
  }, [audioId, audioFile?.hasSyncedTranscript]);

  // Apply playback rate & volume to audio element
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = speed;
  }, [speed, audioId]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
  }, [volume, muted, audioId]);

  const syncDurationFromElement = useCallback((el: HTMLAudioElement | null) => {
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDurationSec((prev) => (Math.abs(prev - el.duration) >= 0.2 ? el.duration : prev));
    }
  }, []);

  // High-resolution rAF time ticker while playing (~60ms cadence) so short words highlight accurately
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const el = audioRef.current;
      if (el && !el.paused) {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDurationSec((prev) => (Math.abs(prev - el.duration) >= 0.2 ? el.duration : prev));
        }
        const loop = loopSegmentRef.current;
        if (loop && el.currentTime >= loop.end + 0.12) {
          const targetStart = Math.max(0, loop.start - 0.1);
          el.currentTime = targetStart;
          setCurrentTimeSec(targetStart);
        } else {
          const now = performance.now();
          if (now - lastTickRef.current >= 60) {
            lastTickRef.current = now;
            const next = el.currentTime || 0;
            setCurrentTimeSec((prev) => (Math.abs(prev - next) >= 0.03 ? next : prev));
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying]);

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.playbackRate = speed;
      el.volume = muted ? 0 : volume;
      void el.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      el.pause();
    }
  }, [speed, muted, volume]);

  const seekBy = useCallback((deltaSec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const maxTime = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationSec;
    const next = Math.max(0, Math.min(maxTime || Infinity, (el.currentTime || 0) + deltaSec));
    el.currentTime = next;
    setCurrentTimeSec(next);
  }, [durationSec]);

  const handleSeekTo = useCallback((sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const clamped = Math.max(0, sec);
    el.currentTime = clamped;
    setCurrentTimeSec(clamped);
    if (el.paused) {
      el.playbackRate = speed;
      el.volume = muted ? 0 : volume;
      void el.play().catch(() => {});
    }
  }, [speed, muted, volume]);

  const handleTranscriptReadyChange = useCallback((ready: boolean) => {
    if (ready) {
      setHasSyncedTranscript(true);
    }
  }, []);

  const handleToggleLoopSegment = useCallback(
    (seg: TranscriptSegment | null) => {
      setLoopSegment(seg);
      if (seg) {
        handleSeekTo(Math.max(0, seg.start - 0.1));
      }
    },
    [handleSeekTo],
  );

  const canShowTranscript =
    allowTranscript &&
    Boolean(
      hasSyncedTranscript || audioFile?.hasSyncedTranscript || fallbackTranscript?.trim(),
    );
  const progressPct =
    durationSec > 0 ? Math.min(100, Math.max(0, (currentTimeSec / durationSec) * 100)) : 0;

  const isFolded = canFold && folded;

  const cardBody = (
    <div
      className={
        isFolded
          ? "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1.5 shadow-2xs"
          : "space-y-2 rounded-xl border border-vibe-border bg-vibe-surface px-3 py-2 shadow-xs"
      }
    >
          {/* Hidden HTML5 audio element — always mounted so folding never interrupts playback */}
          {audioFile && (
            <audio
              key={audioFile.id}
              ref={audioRef}
              src={`/api/files/${audioFile.id}`}
              preload="metadata"
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = speed;
                e.currentTarget.volume = muted ? 0 : volume;
                syncDurationFromElement(e.currentTarget);
              }}
              onDurationChange={(e) => {
                syncDurationFromElement(e.currentTarget);
              }}
              onCanPlay={(e) => {
                syncDurationFromElement(e.currentTarget);
              }}
              onTimeUpdate={(e) => {
                syncDurationFromElement(e.currentTarget);
                if (e.currentTarget.paused) {
                  setCurrentTimeSec(e.currentTarget.currentTime || 0);
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => {
                setIsPlaying(false);
                if (audioRef.current) {
                  setCurrentTimeSec(audioRef.current.currentTime || 0);
                }
              }}
              onEnded={() => {
                setIsPlaying(false);
                if (audioRef.current) {
                  syncDurationFromElement(audioRef.current);
                  setCurrentTimeSec(audioRef.current.duration || 0);
                }
              }}
              className="hidden"
            />
          )}

          {isFolded ? (
            <>
              {/* Folded Mini-Player Strip */}
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {audioFile && (
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? t.ielts.pauseAudio : t.ielts.playAudio}
                    title={isPlaying ? t.ielts.pauseAudio : t.ielts.playAudio}
                    className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-primary shrink-0"
                  >
                    {isPlaying ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5 translate-x-[1px]" />
                    )}
                  </button>
                )}
                <Headphones className="h-3.5 w-3.5 shrink-0 text-vibe-brand" />
                <span className="min-w-0 truncate text-xs font-bold text-vibe-ink">
                  {title}
                </span>
                {audioFile && (
                  <>
                    <span className="shrink-0 font-mono font-tabular text-xs font-semibold text-vibe-sub">
                      {formatTimestamp(currentTimeSec)}
                      {durationSec > 0 ? ` / ${formatTimestamp(durationSec)}` : ""}
                    </span>
                    <div className="hidden max-w-[200px] flex-1 items-center sm:flex">
                      <progress
                        aria-hidden="true"
                        value={progressPct}
                        max={100}
                        style={{ blockSize: "0.3rem" }}
                        className="vibe-progress w-full"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {canShowTranscript && (
                  <button
                    type="button"
                    aria-expanded={false}
                    onClick={() => {
                      setFolded(false);
                      setShowTranscript(true);
                    }}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t.ielts.showTranscript}</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={false}
                  aria-label={t.ielts.expandAudioPlayer}
                  title={t.ielts.expandAudioPlayer}
                  onClick={() => setFolded(false)}
                  className="vibe-icon-btn vibe-icon-btn-sm"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Header row: track identity + speed, transcript & fold controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))] text-vibe-brand">
                    <Headphones className="h-3.5 w-3.5" />
                  </span>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="truncate text-xs font-bold text-vibe-ink">
                      {title}
                    </span>
                    {loopSegment && (
                      <button
                        type="button"
                        onClick={() => setLoopSegment(null)}
                        className="vibe-btn-secondary vibe-btn-sm font-tabular text-vibe-brand"
                      >
                        <Repeat className="h-3.5 w-3.5" />
                        <span className="font-mono">
                          {formatTimestamp(loopSegment.start)}–{formatTimestamp(loopSegment.end)}
                        </span>
                        <span>{t.ielts.loopActiveClearBtn}</span>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {audioFile && (
                    <div
                      className="vibe-segmented shrink-0"
                      role="group"
                      aria-label={t.grading.speedLabel}
                    >
                      {SPEED_OPTIONS.map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          aria-pressed={speed === sp}
                          onClick={() => setSpeed(sp)}
                          className={`vibe-segmented-btn font-mono font-tabular ${
                            speed === sp ? "vibe-segmented-btn-active" : ""
                          }`}
                        >
                          {sp}×
                        </button>
                      ))}
                    </div>
                  )}

                  {canShowTranscript && (
                    <button
                      type="button"
                      aria-expanded={showTranscript}
                      onClick={() => setShowTranscript((v) => !v)}
                      className={
                        showTranscript
                          ? "vibe-btn-primary vibe-btn-sm"
                          : "vibe-btn-secondary vibe-btn-sm"
                      }
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {showTranscript ? t.ielts.hideTranscript : t.ielts.showTranscript}
                    </button>
                  )}

                  {canFold && (
                    <button
                      type="button"
                      aria-expanded
                      aria-label={t.ielts.foldAudioPlayer}
                      title={t.ielts.foldAudioPlayer}
                      onClick={() => {
                        setShowTranscript(false);
                        setFolded(true);
                      }}
                      className="vibe-icon-btn vibe-icon-btn-sm"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Transport row: Play/Pause, -5s/+5s, scrubber, time, volume */}
              {audioFile && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-vibe-border bg-vibe-canvas px-2 py-1.5 sm:flex-nowrap sm:gap-2.5">
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? t.ielts.pauseAudio : t.ielts.playAudio}
                      title={isPlaying ? t.ielts.pauseAudio : t.ielts.playAudio}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-primary"
                    >
                      {isPlaying ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 translate-x-[1px]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => seekBy(-5)}
                      aria-label={t.ielts.rewind5s}
                      title={t.ielts.rewind5s}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => seekBy(5)}
                      aria-label={t.ielts.forward5s}
                      title={t.ielts.forward5s}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Scrubber + time readout */}
                  <div className="flex min-w-[180px] flex-1 items-center gap-2">
                    <span className="w-10 shrink-0 text-right font-mono font-tabular text-xs font-semibold text-vibe-ink">
                      {formatTimestamp(currentTimeSec)}
                    </span>
                    <div className="group relative flex h-5 flex-1 items-center rounded-md has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--vibe-focus-ring)]">
                      <progress
                        aria-hidden="true"
                        value={progressPct}
                        max={100}
                        style={{ blockSize: "0.35rem" }}
                        className="vibe-progress pointer-events-none w-full"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full border-2 border-vibe-surface bg-vibe-primary shadow-sm transition-transform group-hover:scale-110 group-has-[:focus-visible]:scale-110 group-has-[:focus-visible]:ring-2 group-has-[:focus-visible]:ring-vibe-brand"
                        style={{ left: `${progressPct}%` }}
                      />
                      <input
                        type="range"
                        min={0}
                        max={durationSec > 0 ? durationSec : 100}
                        step={0.1}
                        value={Math.min(currentTimeSec, durationSec > 0 ? durationSec : 100)}
                        disabled={durationSec <= 0}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          if (audioRef.current) {
                            audioRef.current.currentTime = next;
                          }
                          setCurrentTimeSec(next);
                        }}
                        aria-label={t.ielts.seekAudioLabel}
                        aria-valuetext={`${formatTimestamp(currentTimeSec)} / ${formatTimestamp(durationSec)}`}
                        className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                      />
                    </div>
                    <span className="w-10 shrink-0 font-mono font-tabular text-xs text-vibe-dim">
                      {formatTimestamp(durationSec)}
                    </span>
                  </div>

                  {/* Volume control (mute button available on all screens, slider on md+) */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      aria-label={muted || volume === 0 ? t.ielts.unmuteAudio : t.ielts.muteAudio}
                      title={muted || volume === 0 ? t.ielts.unmuteAudio : t.ielts.muteAudio}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                    >
                      {muted || volume === 0 ? (
                        <VolumeX className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={muted ? 0 : volume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setVolume(v);
                        if (v > 0 && muted) setMuted(false);
                      }}
                      aria-label={t.ielts.audioVolumeLabel}
                      className="hidden h-4 w-16 cursor-pointer accent-[var(--vibe-primary,#1D4E89)] md:block"
                    />
                  </div>
                </div>
              )}

              {/* Collapsible word-level synced transcript (falls back to plain text if not yet synced) */}
              {showTranscript && canShowTranscript && (
                <div className="space-y-1.5">
                  {fallbackTranscriptLabel && !hasSyncedTranscript && fallbackTranscript?.trim() && (
                    <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                      {fallbackTranscriptLabel}
                    </div>
                  )}
                  {audioFile ? (
                    <SyncedTranscriptPanel
                      fileAssetId={audioFile.id}
                      canManage={false}
                      transcriptionEnabled={false}
                      vocabEnabled={vocabEnabled}
                      currentTimeSec={currentTimeSec}
                      onSeekTo={handleSeekTo}
                      onTranscriptReadyChange={handleTranscriptReadyChange}
                      fallbackText={fallbackTranscript}
                      loopSegment={loopSegment}
                      onToggleLoopSegment={handleToggleLoopSegment}
                      compact
                    />
                  ) : fallbackTranscript?.trim() ? (
                    <div className="max-h-52 overflow-y-auto whitespace-pre-wrap rounded-xl border border-vibe-border bg-vibe-canvas px-4 py-3 text-sm leading-relaxed text-vibe-ink">
                      {fallbackTranscript}
                    </div>
                  ) : null}
                </div>
              )}
            </>
          )}
        </div>
  );

  if (embedded) {
    return cardBody;
  }

  return (
    <div
      className={`border-b border-vibe-border bg-[var(--vibe-primary-soft,rgba(29,78,137,0.06))] px-3 sm:px-4 ${
        isFolded ? "py-1.5" : "py-2"
      }`}
    >
      <div className="w-full">{cardBody}</div>
    </div>
  );
}
