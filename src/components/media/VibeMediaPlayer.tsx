"use client";

import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/audio.css";
import "@vidstack/react/player/styles/default/layouts/video.css";

import {
  MediaPlayer,
  MediaProvider,
  type AudioMimeType,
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
  className = "",
}: {
  src: string;
  kind: "video" | "audio";
  mimeType?: string;
  title?: string;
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
        title={title}
        src={{ src, type }}
        viewType={kind}
        streamType="on-demand"
        playsInline
        crossOrigin="use-credentials"
        className={kind === "video" ? "max-h-[65vh] w-full" : "w-full"}
      >
        <MediaProvider />
        {kind === "video" ? (
          <DefaultVideoLayout icons={defaultLayoutIcons} />
        ) : (
          <DefaultAudioLayout icons={defaultLayoutIcons} />
        )}
      </MediaPlayer>
    </div>
  );
}
