"use client";

import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/audio.css";
import "@vidstack/react/player/styles/default/layouts/video.css";

import { memo, useEffect, useMemo, useRef } from "react";
import {
  MediaPlayer,
  MediaProvider,
  Track,
  type AudioMimeType,
  type MediaPlayerInstance,
  type VideoMimeType,
} from "@vidstack/react";
import {
  DefaultAudioLayout,
  DefaultVideoLayout,
  defaultLayoutIcons,
} from "@vidstack/react/player/layouts/default";
import { useLocale } from "@/components/providers/LocaleProvider";

export interface VibeMediaPlayerProps {
  src: string;
  kind: "video" | "audio";
  mimeType?: string;
  title?: string;
  captionsSrc?: string | null;
  defaultCaptions?: boolean;
  playerRef?: React.RefObject<MediaPlayerInstance | null>;
  onTimeUpdateSec?: (sec: number) => void;
  onEnded?: () => void;
  className?: string;
}

type ResolvedMediaMime =
  | AudioMimeType
  | VideoMimeType
  | "audio/wav"
  | "audio/mp4"
  | "audio/aac"
  | "video/quicktime";

function inferExtensionFromString(value?: string): string {
  if (!value) return "";
  const clean = value.split(/[?#]/)[0].trim().toLowerCase();
  const dotIdx = clean.lastIndexOf(".");
  return dotIdx >= 0 ? clean.slice(dotIdx) : "";
}

function resolveVidstackMime(
  kind: "video" | "audio",
  mimeType?: string,
  hintName?: string,
): ResolvedMediaMime {
  const base = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  const ext = inferExtensionFromString(hintName);
  if (kind === "video") {
    if (base === "video/webm" || ext === ".webm") return "video/webm";
    if (base === "video/ogg" || ext === ".ogv" || ext === ".ogg") return "video/ogg";
    if (base === "video/quicktime" || ext === ".mov") return "video/quicktime";
    return "video/mp4";
  }
  if (base === "audio/wav" || base === "audio/x-wav" || base === "audio/wave" || ext === ".wav") {
    return "audio/wav";
  }
  if (base === "audio/mp4" || base === "audio/x-m4a" || base === "audio/m4a" || ext === ".m4a") {
    return "audio/mp4";
  }
  if (base === "audio/aac" || base === "audio/x-aac" || ext === ".aac") {
    return "audio/aac";
  }
  if (base === "audio/ogg" || ext === ".ogg" || ext === ".oga" || ext === ".opus") {
    return "audio/ogg";
  }
  if (base === "audio/webm" || base === "video/webm" || ext === ".weba" || ext === ".webm") {
    return "audio/webm";
  }
  if (base === "audio/flac" || base === "audio/x-flac" || ext === ".flac") {
    return "audio/flac";
  }
  return "audio/mpeg";
}

function appendVidstackExtensionHint(src: string, mime: ResolvedMediaMime): string {
  // Vidstack's internal AUDIO_TYPES/VIDEO_TYPES sets omit wav/aac/quicktime, so URLs without
  // file extensions (e.g. /api/files/:id) need a benign extension hint for provider matching.
  const extByMime: Partial<Record<ResolvedMediaMime, string>> = {
    "audio/wav": ".wav",
    "audio/aac": ".aac",
    "video/quicktime": ".mov",
  };
  const neededExt = extByMime[mime];
  if (!neededExt || src.startsWith("blob:") || src.startsWith("data:")) return src;
  if (src.toLowerCase().endsWith(neededExt)) return src;
  return `${src}${src.includes("?") ? "&" : "?"}ext=${neededExt}`;
}

export const VibeMediaPlayerInner = memo(function VibeMediaPlayerInner({
  src,
  kind,
  mimeType,
  title,
  captionsSrc,
  defaultCaptions,
  playerRef,
  onTimeUpdateSec,
  onEnded,
  className = "",
}: VibeMediaPlayerProps) {
  const { t } = useLocale();
  const type = resolveVidstackMime(kind, mimeType, title || src);
  const resolvedSrc = appendVidstackExtensionHint(src, type);
  const showCaptionsByDefault = defaultCaptions ?? kind === "video";

  // Keep src object identity strictly stable across parent re-renders so Vidstack never reloads mid-playback
  const mediaSrc = useMemo(
    () => ({ src: resolvedSrc, type: type as AudioMimeType | VideoMimeType }),
    [resolvedSrc, type],
  );

  // Keep playback callbacks in refs so parent callback changes never cause MediaPlayer re-renders
  const onTimeUpdateRef = useRef(onTimeUpdateSec);
  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdateSec;
  }, [onTimeUpdateSec]);

  const onEndedRef = useRef(onEnded);
  useEffect(() => {
    onEndedRef.current = onEnded;
  }, [onEnded]);

  return (
    <div
      className={`vibe-vidstack-wrap w-full overflow-hidden rounded-xl ${
        kind === "video" ? "bg-black" : ""
      } ${className}`}
      style={
        {
          "--media-brand": "var(--vibe-primary, #1D4E89)",
          "--video-brand": "var(--vibe-primary, #1D4E89)",
          "--audio-brand": "var(--vibe-primary, #1D4E89)",
        } as React.CSSProperties
      }
    >
      <MediaPlayer
        ref={playerRef}
        title={title}
        src={mediaSrc}
        viewType={kind}
        streamType="on-demand"
        playsInline
        crossOrigin="use-credentials"
        onTimeUpdate={(detail) => {
          onTimeUpdateRef.current?.(detail.currentTime);
        }}
        onEnded={() => {
          onEndedRef.current?.();
        }}
        className={kind === "video" ? "max-h-[65vh] w-full" : "w-full"}
      >
        <MediaProvider>
          {captionsSrc ? (
            <Track
              key={captionsSrc}
              src={captionsSrc}
              kind="subtitles"
              label={t.transcript.captionsTrackLabel}
              lang="en-US"
              type="vtt"
              default={showCaptionsByDefault}
            />
          ) : null}
        </MediaProvider>
        {kind === "video" ? (
          <DefaultVideoLayout icons={defaultLayoutIcons} />
        ) : (
          <DefaultAudioLayout icons={defaultLayoutIcons} />
        )}
      </MediaPlayer>
    </div>
  );
});

export default VibeMediaPlayerInner;
