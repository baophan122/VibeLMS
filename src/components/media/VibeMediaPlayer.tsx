"use client";

import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/audio.css";
import "@vidstack/react/player/styles/default/layouts/video.css";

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

export function VibeMediaPlayer({
  src,
  kind,
  mimeType,
  title,
  captionsSrc,
  playerRef,
  onTimeUpdateSec,
  className = "",
}: {
  src: string;
  kind: "video" | "audio";
  mimeType?: string;
  title?: string;
  captionsSrc?: string | null;
  playerRef?: React.RefObject<MediaPlayerInstance | null>;
  onTimeUpdateSec?: (sec: number) => void;
  className?: string;
}) {
  const type = resolveVidstackMime(kind, mimeType);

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
        src={{ src, type }}
        viewType={kind}
        streamType="on-demand"
        playsInline
        crossOrigin="use-credentials"
        onTimeUpdate={(detail) => {
          onTimeUpdateSec?.(detail.currentTime);
        }}
        className={kind === "video" ? "max-h-[65vh] w-full" : "w-full"}
      >
        <MediaProvider>
          {captionsSrc ? (
            <Track
              key={captionsSrc}
              src={captionsSrc}
              kind="captions"
              label="English"
              lang="en-US"
              type="vtt"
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
}
