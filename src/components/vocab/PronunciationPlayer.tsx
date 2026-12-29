"use client";

import { AudioLines, Loader2, Turtle, Volume2 } from "lucide-react";
import type { AudioPlaybackState, PiperVoice } from "@/lib/vocab/tts-client";

export interface PronunciationPlayerLabels {
  listen: string;
  slow: string;
  loading: string;
  playing: string;
  listenSlowAria: string;
}

export function PronunciationPlayer({
  voice,
  state,
  activeSpeed,
  onPlayNormal,
  onPlaySlow,
  labels,
  variant = "default",
  compact = false,
  stopPropagation = false,
}: {
  voice: PiperVoice;
  state: AudioPlaybackState;
  activeSpeed: "normal" | "slow" | null;
  onPlayNormal: () => void;
  onPlaySlow: () => void;
  labels: PronunciationPlayerLabels;
  variant?: "default" | "banner";
  compact?: boolean;
  stopPropagation?: boolean;
}) {
  const normalBuffering = state === "buffering" && activeSpeed === "normal";
  const normalPlaying = state === "playing" && activeSpeed === "normal";
  const slowBuffering = state === "buffering" && activeSpeed === "slow";
  const slowPlaying = state === "playing" && activeSpeed === "slow";
  const accentLabel = voice === "gb" ? "UK" : "US";

  const containerCls =
    variant === "banner"
      ? "inline-flex items-center overflow-hidden rounded-full border border-black/10 bg-white/85 shadow-2xs backdrop-blur-xs dark:border-white/15 dark:bg-slate-900/75"
      : "inline-flex items-center overflow-hidden rounded-full border border-[var(--vibe-secondary,#0E7490)]/30 bg-[var(--vibe-secondary,#0E7490)]/10";

  const dividerCls =
    variant === "banner"
      ? "h-4 w-px bg-black/10 dark:bg-white/15"
      : "h-4 w-px bg-[var(--vibe-secondary,#0E7490)]/25";

  const baseBtnCls = compact
    ? "inline-flex min-h-[30px] items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold transition"
    : "inline-flex min-h-[34px] items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold transition";

  const normalActive = normalBuffering || normalPlaying;
  const slowActive = slowBuffering || slowPlaying;

  const normalBtnCls =
    variant === "banner"
      ? normalActive
        ? "bg-[var(--vibe-secondary,#0E7490)] text-white"
        : "text-vibe-ink hover:bg-black/5 dark:hover:bg-white/10"
      : normalActive
        ? "bg-[var(--vibe-secondary,#0E7490)] text-white"
        : "text-[var(--vibe-secondary,#0E7490)] hover:bg-[var(--vibe-secondary,#0E7490)]/15";

  const slowBtnCls =
    variant === "banner"
      ? slowActive
        ? "bg-[var(--vibe-secondary,#0E7490)] text-white"
        : "text-vibe-sub hover:bg-black/5 hover:text-vibe-ink dark:hover:bg-white/10"
      : slowActive
        ? "bg-[var(--vibe-secondary,#0E7490)] text-white"
        : "text-[var(--vibe-secondary,#0E7490)] hover:bg-[var(--vibe-secondary,#0E7490)]/15";

  return (
    <div className={containerCls} role="group" aria-label={labels.listen}>
      <button
        type="button"
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
          onPlayNormal();
        }}
        aria-label={`${labels.listen} (${accentLabel})`}
        aria-busy={normalBuffering}
        className={`${baseBtnCls} ${normalBtnCls}`}
      >
        {normalBuffering ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
        ) : normalPlaying ? (
          <AudioLines className="h-3.5 w-3.5 shrink-0 animate-pulse" />
        ) : (
          <Volume2 className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="whitespace-nowrap">
          {normalBuffering
            ? labels.loading
            : normalPlaying
              ? labels.playing
              : compact
                ? accentLabel
                : `${labels.listen} (${accentLabel})`}
        </span>
      </button>

      <span className={dividerCls} aria-hidden="true" />

      <button
        type="button"
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
          onPlaySlow();
        }}
        aria-label={labels.listenSlowAria}
        aria-busy={slowBuffering}
        title={labels.listenSlowAria}
        className={`${baseBtnCls} ${slowBtnCls}`}
      >
        {slowBuffering ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
        ) : slowPlaying ? (
          <AudioLines className="h-3.5 w-3.5 shrink-0 animate-pulse" />
        ) : (
          <Turtle className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="whitespace-nowrap">
          {slowBuffering ? labels.loading : labels.slow}
        </span>
      </button>
    </div>
  );
}
