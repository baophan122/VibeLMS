"use client";

import "@videojs/react/video/neutral-skin.css";
import "@videojs/react/audio/neutral-skin.css";
import "@videojs/react/i18n/locales/vi/register";

import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type SyntheticEvent,
} from "react";
import { createI18n } from "@videojs/react/i18n";
import { NeutralVideoSkin, Video, VideoPlayer } from "@videojs/react/video";
import { Audio, AudioPlayer, NeutralAudioSkin } from "@videojs/react/audio";
import { useLocale } from "@/components/providers/LocaleProvider";

/**
 * Library-agnostic imperative handle exposed via `playerRef` for transcript
 * click-to-seek, A/B sentence looping, and playback inspection.
 */
export interface VibeMediaPlayerHandle {
  readonly currentTime: number;
  readonly paused: boolean;
  readonly duration: number;
  play: () => Promise<void> | void;
  pause: () => void;
  seekTo: (sec: number) => void;
}

export interface VibeMediaPlayerProps {
  src: string;
  kind: "video" | "audio";
  mimeType?: string;
  title?: string;
  captionsSrc?: string | null;
  defaultCaptions?: boolean;
  playerRef?: React.RefObject<VibeMediaPlayerHandle | null>;
  onTimeUpdateSec?: (sec: number) => void;
  onEnded?: () => void;
  className?: string;
}

// Scoped i18n provider with no lazy loader so Turbopack bundles ONLY the registered
// Vietnamese pack (plus built-in English defaults) instead of 50+ unused locale chunks.
const { I18nProvider } = createI18n();

export const VibeMediaPlayerInner = memo(function VibeMediaPlayerInner({
  src,
  kind,
  title,
  captionsSrc,
  defaultCaptions,
  playerRef,
  onTimeUpdateSec,
  onEnded,
  className = "",
}: VibeMediaPlayerProps) {
  const { locale, t } = useLocale();
  const showCaptionsByDefault = defaultCaptions ?? kind === "video";

  const mediaElRef = useRef<HTMLMediaElement | null>(null);
  const trackElRef = useRef<HTMLTrackElement | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pendingSeekCleanupRef = useRef<(() => void) | null>(null);

  // Stable callback ref so Video.js never detaches/reattaches the media element on re-renders
  const setMediaEl = useCallback((el: HTMLMediaElement | null) => {
    mediaElRef.current = el;
  }, []);

  // Keep playback callbacks in refs so parent callback changes never cause media reloads
  const onTimeUpdateRef = useRef(onTimeUpdateSec);
  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdateSec;
  }, [onTimeUpdateSec]);

  const onEndedRef = useRef(onEnded);
  useEffect(() => {
    onEndedRef.current = onEnded;
  }, [onEnded]);

  // Clear any pending pre-metadata seek listener when src changes or on unmount
  useEffect(() => {
    return () => {
      pendingSeekCleanupRef.current?.();
      pendingSeekCleanupRef.current = null;
    };
  }, [src]);

  // While playing with an active transcript consumer, poll currentTime at ~80ms so
  // karaoke word highlights and A/B sentence looping stay tighter than native 250ms timeupdate.
  const hasTimeUpdateCallback = Boolean(onTimeUpdateSec);

  const stopTimeTicker = useCallback(() => {
    if (tickTimerRef.current !== null) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  }, []);

  const startTimeTicker = useCallback(() => {
    if (!hasTimeUpdateCallback || tickTimerRef.current !== null) return;
    tickTimerRef.current = setInterval(() => {
      const el = mediaElRef.current;
      if (!el || el.paused || el.ended) {
        stopTimeTicker();
        return;
      }
      onTimeUpdateRef.current?.(el.currentTime);
    }, 60);
  }, [hasTimeUpdateCallback, stopTimeTicker]);

  useEffect(() => {
    if (!hasTimeUpdateCallback) {
      stopTimeTicker();
      return;
    }
    const el = mediaElRef.current;
    if (el && !el.paused && !el.ended) {
      startTimeTicker();
    }
    return stopTimeTicker;
  }, [hasTimeUpdateCallback, startTimeTicker, stopTimeTicker]);

  // Ensure dynamically mounted/refreshed video subtitle tracks activate when defaultCaptions is enabled
  useEffect(() => {
    if (kind !== "video" || !captionsSrc || !showCaptionsByDefault) return;
    const trackEl = trackElRef.current;
    if (!trackEl) return;
    const enableTrack = () => {
      if (trackEl.track && trackEl.track.mode !== "showing") {
        trackEl.track.mode = "showing";
      }
    };
    enableTrack();
    trackEl.addEventListener("load", enableTrack, { once: true });
    return () => {
      trackEl.removeEventListener("load", enableTrack);
    };
  }, [kind, captionsSrc, showCaptionsByDefault]);

  useImperativeHandle(
    playerRef,
    () => ({
      get currentTime() {
        return mediaElRef.current?.currentTime ?? 0;
      },
      get paused() {
        return mediaElRef.current?.paused ?? true;
      },
      get duration() {
        const d = mediaElRef.current?.duration;
        return typeof d === "number" && Number.isFinite(d) ? d : 0;
      },
      play() {
        return mediaElRef.current?.play();
      },
      pause() {
        mediaElRef.current?.pause();
      },
      seekTo(sec: number) {
        const el = mediaElRef.current;
        if (!el) return;
        const clamped = Math.max(0, Number.isFinite(sec) ? sec : 0);
        pendingSeekCleanupRef.current?.();
        pendingSeekCleanupRef.current = null;
        if (el.readyState >= 1) {
          el.currentTime = clamped;
        } else {
          const applySeek = () => {
            pendingSeekCleanupRef.current = null;
            el.currentTime = clamped;
          };
          el.addEventListener("loadedmetadata", applySeek, { once: true });
          pendingSeekCleanupRef.current = () => {
            el.removeEventListener("loadedmetadata", applySeek);
          };
        }
      },
    }),
    [],
  );

  const handleMediaTimeUpdate = useCallback((e: SyntheticEvent<HTMLMediaElement>) => {
    onTimeUpdateRef.current?.(e.currentTarget.currentTime);
  }, []);

  const handleMediaPlay = useCallback(() => {
    startTimeTicker();
  }, [startTimeTicker]);

  const handleMediaPause = useCallback(() => {
    stopTimeTicker();
  }, [stopTimeTicker]);

  const handleMediaEnded = useCallback(() => {
    stopTimeTicker();
    onEndedRef.current?.();
  }, [stopTimeTicker]);

  return (
    <div
      className={`vibe-media-player-wrap w-full rounded-xl ${
        kind === "video" ? "overflow-hidden bg-black" : ""
      } ${className}`}
    >
      <I18nProvider locale={locale}>
        {kind === "video" ? (
          <VideoPlayer title={title}>
            <NeutralVideoSkin className="vibe-media-player-video w-full">
              <Video
                ref={setMediaEl}
                src={src}
                playsInline
                crossOrigin="use-credentials"
                preload="metadata"
                onTimeUpdate={handleMediaTimeUpdate}
                onSeeked={handleMediaTimeUpdate}
                onPlay={handleMediaPlay}
                onPlaying={handleMediaPlay}
                onPause={handleMediaPause}
                onEnded={handleMediaEnded}
              >
                {captionsSrc ? (
                  <track
                    ref={trackElRef}
                    key={captionsSrc}
                    src={captionsSrc}
                    kind="subtitles"
                    label={t.transcript.captionsTrackLabel}
                    srcLang="en"
                    default={showCaptionsByDefault}
                  />
                ) : null}
              </Video>
            </NeutralVideoSkin>
          </VideoPlayer>
        ) : (
          <AudioPlayer title={title}>
            <NeutralAudioSkin className="w-full">
              <Audio
                ref={setMediaEl}
                src={src}
                crossOrigin="use-credentials"
                preload="metadata"
                onTimeUpdate={handleMediaTimeUpdate}
                onSeeked={handleMediaTimeUpdate}
                onPlay={handleMediaPlay}
                onPlaying={handleMediaPlay}
                onPause={handleMediaPause}
                onEnded={handleMediaEnded}
              />
            </NeutralAudioSkin>
          </AudioPlayer>
        )}
      </I18nProvider>
    </div>
  );
});

export default VibeMediaPlayerInner;
