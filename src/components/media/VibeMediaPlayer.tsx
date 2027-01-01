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

function resolveVidstackMime(
  kind: "video" | "audio",
  mimeType?: string,
): AudioMimeType | VideoMimeType {
  const base = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (kind === "video") {
    if (base === "video/webm") return "video/webm";
    if (base === "video/ogg") return "video/ogg";
    return "video/mp4";
  }
  if (base === "audio/ogg") return "audio/ogg";
  if (base === "audio/webm" || base === "video/webm") return "audio/webm";
  if (base === "audio/flac") return "audio/flac";
  return "audio/mpeg";
}

export const VibeMediaPlayer = memo(function VibeMediaPlayer({
  src,
  kind,
  mimeType,
  title,
  captionsSrc,
  defaultCaptions,
  playerRef,
  onTimeUpdateSec,
  className = "",
}: {
  src: string;
  kind: "video" | "audio";
  mimeType?: string;
  title?: string;
  captionsSrc?: string | null;
  defaultCaptions?: boolean;
  playerRef?: React.RefObject<MediaPlayerInstance | null>;
  onTimeUpdateSec?: (sec: number) => void;
  className?: string;
}) {
  const type = resolveVidstackMime(kind, mimeType);
  const showCaptionsByDefault = defaultCaptions ?? kind === "video";

  // Keep src object identity strictly stable across parent re-renders so Vidstack never reloads mid-playback
  const mediaSrc = useMemo(() => ({ src, type }), [src, type]);

  // Keep time-update callback in a ref so parent callback changes never cause MediaPlayer re-renders
  const onTimeUpdateRef = useRef(onTimeUpdateSec);
  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdateSec;
  }, [onTimeUpdateSec]);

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
        className={kind === "video" ? "max-h-[65vh] w-full" : "w-full"}
      >
        <MediaProvider>
          {captionsSrc ? (
            <Track
              key={captionsSrc}
              src={captionsSrc}
              kind="subtitles"
              label="English"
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
