"use client";

import { memo, useEffect, useRef, useState } from "react";
import { formatCountdown } from "@/lib/ielts/timer";
import { useLocale } from "@/components/providers/LocaleProvider";

interface WaveformMarker {
  id: string;
  timeSec: number;
  label: string;
}

interface DecodeJob {
  buf: ArrayBuffer;
  signal: AbortSignal;
  resolve: (result: { peaks: number[]; duration: number }) => void;
  reject: (err: unknown) => void;
}

const decodeQueue: DecodeJob[] = [];
let decodingActive = false;

function computeWaveformPeaks(decoded: AudioBuffer): { peaks: number[]; duration: number } {
  const channel = decoded.getChannelData(0);
  const buckets = 72;
  const blockSize = Math.max(1, Math.floor(channel.length / buckets));
  const nextPeaks: number[] = [];
  let max = 0.01;
  for (let i = 0; i < buckets; i++) {
    let peak = 0;
    const start = i * blockSize;
    for (let j = 0; j < blockSize && start + j < channel.length; j++) {
      const v = Math.abs(channel[start + j]);
      if (v > peak) peak = v;
    }
    if (peak > max) max = peak;
    nextPeaks.push(peak);
  }
  return {
    peaks: nextPeaks.map((p) => Math.max(0.1, p / max)),
    duration: decoded.duration,
  };
}

async function drainDecodeQueue(): Promise<void> {
  if (decodingActive) return;
  decodingActive = true;
  const AudioCtx =
    typeof window !== "undefined"
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  let ctx: AudioContext | null = null;
  try {
    while (decodeQueue.length > 0) {
      const job = decodeQueue.shift()!;
      if (job.signal.aborted) {
        job.reject(new DOMException("Aborted", "AbortError"));
        continue;
      }
      try {
        if (!AudioCtx) throw new Error("AudioContext unavailable");
        if (!ctx || ctx.state === "closed") {
          ctx = new AudioCtx();
        }
        const decoded = await ctx.decodeAudioData(job.buf);
        if (job.signal.aborted) {
          job.reject(new DOMException("Aborted", "AbortError"));
          continue;
        }
        job.resolve(computeWaveformPeaks(decoded));
      } catch (err) {
        job.reject(err);
      }
    }
  } finally {
    if (ctx && ctx.state !== "closed") {
      await ctx.close().catch(() => {});
    }
    decodingActive = false;
    if (decodeQueue.length > 0) {
      void drainDecodeQueue();
    }
  }
}

function enqueueWaveformDecode(
  buf: ArrayBuffer,
  signal: AbortSignal,
): Promise<{ peaks: number[]; duration: number }> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    decodeQueue.push({ buf, signal, resolve, reject });
    void drainDecodeQueue();
  });
}

/**
 * Decodes an authenticated Speaking recording into a clickable waveform scrubber
 * with pinned timestamp annotation markers.
 */
export const SpeakingWaveformPlayer = memo(function SpeakingWaveformPlayer({
  src,
  audioRef,
  markers = [],
  onSeek,
}: {
  src: string;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  markers?: WaveformMarker[];
  onSeek?: (sec: number) => void;
}) {
  const { t } = useLocale();
  const [peaks, setPeaks] = useState<number[]>([]);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [decodeFailed, setDecodeFailed] = useState(false);
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");
  const sentinelRef = useRef<HTMLDivElement>(null);
  const barContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (inView) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  useEffect(() => {
    if (!inView) return;
    const controller = new AbortController();
    setDecodeFailed(false);
    setPeaks([]);

    async function decode() {
      try {
        const res = await fetch(src, { signal: controller.signal });
        if (!res.ok) throw new Error("fetch failed");
        const buf = await res.arrayBuffer();
        if (controller.signal.aborted) return;
        const result = await enqueueWaveformDecode(buf, controller.signal);
        if (!controller.signal.aborted) {
          setPeaks(result.peaks);
          setDuration(result.duration);
        }
      } catch {
        if (!controller.signal.aborted) setDecodeFailed(true);
      }
    }
    void decode();
    return () => {
      controller.abort();
    };
  }, [src, inView]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setCurrentTime(el.currentTime);
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onMeta);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onMeta);
    };
  }, [audioRef]);

  function seekTo(sec: number) {
    if (duration <= 0 || !audioRef.current) return;
    const clamped = Math.max(0, Math.min(duration, sec));
    audioRef.current.currentTime = clamped;
    setCurrentTime(clamped);
    onSeek?.(clamped);
  }

  function handleScrub(e: React.MouseEvent<HTMLDivElement>) {
    const rect = barContainerRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0 || !audioRef.current) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(pct * duration);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (duration <= 0) return;
    switch (e.key) {
      case "ArrowLeft":
        e.preventDefault();
        seekTo(currentTime - 5);
        break;
      case "ArrowRight":
        e.preventDefault();
        seekTo(currentTime + 5);
        break;
      case "PageDown":
        e.preventDefault();
        seekTo(currentTime - 15);
        break;
      case "PageUp":
        e.preventDefault();
        seekTo(currentTime + 15);
        break;
      case "Home":
        e.preventDefault();
        seekTo(0);
        break;
      case "End":
        e.preventDefault();
        seekTo(duration);
        break;
      default:
        break;
    }
  }

  if (decodeFailed) return null;
  if (peaks.length === 0) {
    return <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />;
  }

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="mb-2 space-y-1">
      <div
        ref={barContainerRef}
        onClick={handleScrub}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="slider"
        aria-label={t.reports.waveformScrubberLabel}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        aria-valuetext={`${formatCountdown(currentTime)} / ${duration > 0 ? formatCountdown(duration) : "--:--"}`}
        className="relative flex h-12 cursor-pointer items-center gap-[2px] rounded-lg border border-vibe-border bg-vibe-canvas px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vibe-primary focus-visible:ring-offset-1"
      >
        {peaks.map((p, idx) => {
          const barPct = (idx / peaks.length) * 100;
          const played = barPct <= progressPct;
          return (
            <span
              key={idx}
              className="flex-1 rounded-xs transition-colors"
              style={{
                height: `${Math.round(p * 100)}%`,
                backgroundColor: played
                  ? "var(--vibe-primary, #1D4E89)"
                  : "rgba(148, 163, 184, 0.45)",
              }}
            />
          );
        })}

        {duration > 0 &&
          markers.map((m) => {
            const left = Math.max(1, Math.min(99, (m.timeSec / duration) * 100));
            return (
              <button
                key={m.id}
                type="button"
                aria-label={t.reports.jumpToNoteAt
                  .replace("{time}", formatCountdown(m.timeSec))
                  .replace("{label}", m.label)}
                title={`${formatCountdown(m.timeSec)} — ${m.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (audioRef.current) {
                    audioRef.current.currentTime = m.timeSec;
                    audioRef.current.play().catch(() => {});
                  }
                  setCurrentTime(m.timeSec);
                  onSeek?.(m.timeSec);
                }}
                style={{ left: `${left}%` }}
                className="group absolute top-0 flex h-full w-6 -translate-x-1/2 items-stretch justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <span
                  aria-hidden="true"
                  className="h-full w-1 rounded bg-amber-500 transition-colors group-hover:bg-amber-600"
                />
              </button>
            );
          })}
      </div>
      <div className="flex justify-between font-mono font-tabular text-[10px] font-semibold text-vibe-dim">
        <span>{formatCountdown(currentTime)}</span>
        <span>{duration > 0 ? formatCountdown(duration) : "--:--"}</span>
      </div>
    </div>
  );
});
