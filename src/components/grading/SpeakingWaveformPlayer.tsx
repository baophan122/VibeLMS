"use client";

import { useEffect, useRef, useState } from "react";
import { formatCountdown } from "@/lib/ielts/timer";
import { useLocale } from "@/components/providers/LocaleProvider";

interface WaveformMarker {
  id: string;
  timeSec: number;
  label: string;
}

/**
 * Decodes an authenticated Speaking recording into a clickable waveform scrubber
 * with pinned timestamp annotation markers.
 */
export function SpeakingWaveformPlayer({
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
  const barContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setDecodeFailed(false);
    setPeaks([]);

    async function decode() {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error("fetch failed");
        const buf = await res.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(buf);
        const channel = decoded.getChannelData(0);
        const buckets = 72;
        const blockSize = Math.max(1, Math.floor(channel.length / buckets));
        const nextPeaks: number[] = [];
        let max = 0.01;
        for (let i = 0; i < buckets; i++) {
          let sum = 0;
          const start = i * blockSize;
          for (let j = 0; j < blockSize && start + j < channel.length; j++) {
            const v = Math.abs(channel[start + j]);
            if (v > sum) sum = v;
          }
          if (sum > max) max = sum;
          nextPeaks.push(sum);
        }
        await ctx.close().catch(() => {});
        if (!cancelled) {
          setPeaks(nextPeaks.map((p) => Math.max(0.1, p / max)));
          setDuration(decoded.duration);
        }
      } catch {
        if (!cancelled) setDecodeFailed(true);
      }
    }
    void decode();
    return () => {
      cancelled = true;
    };
  }, [src]);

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

  function handleScrub(e: React.MouseEvent<HTMLDivElement>) {
    const rect = barContainerRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0 || !audioRef.current) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const sec = pct * duration;
    audioRef.current.currentTime = sec;
    setCurrentTime(sec);
    onSeek?.(sec);
  }

  if (decodeFailed || peaks.length === 0) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="mb-2 space-y-1">
      <div
        ref={barContainerRef}
        onClick={handleScrub}
        role="slider"
        aria-label={t.reports.waveformScrubberLabel}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        className="relative flex h-12 cursor-pointer items-center gap-[2px] rounded-lg border border-vibe-border bg-vibe-canvas px-2 py-1"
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
                  onSeek?.(m.timeSec);
                }}
                style={{ left: `${left}%` }}
                className="absolute top-0 h-full w-1 -translate-x-1/2 rounded bg-amber-500 hover:bg-amber-600"
              />
            );
          })}
      </div>
      <div className="flex justify-between font-mono font-tabular text-[10px] font-semibold text-vibe-dim">
        <span>{formatCountdown(currentTime)}</span>
        <span>{duration > 0 ? formatCountdown(duration) : "--:--"}</span>
      </div>
    </div>
  );
}
