"use client";

import dynamic from "next/dynamic";
import { memo } from "react";
import type { VibeMediaPlayerProps } from "./VibeMediaPlayerInner";

export type { VibeMediaPlayerProps };

const VibeMediaPlayerAudio = dynamic(() => import("./VibeMediaPlayerInner"), {
  ssr: false,
  loading: () => <div className="vibe-skeleton h-16 w-full rounded-xl" aria-hidden="true" />,
});

const VibeMediaPlayerVideo = dynamic(() => import("./VibeMediaPlayerInner"), {
  ssr: false,
  loading: () => (
    <div
      className="vibe-skeleton aspect-video max-h-[65vh] w-full rounded-xl"
      aria-hidden="true"
    />
  ),
});

export const VibeMediaPlayer = memo(function VibeMediaPlayer(props: VibeMediaPlayerProps) {
  if (props.kind === "video") {
    return <VibeMediaPlayerVideo {...props} />;
  }
  return <VibeMediaPlayerAudio {...props} />;
});
