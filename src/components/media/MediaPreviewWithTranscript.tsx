"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaPlayerInstance } from "@vidstack/react";
import { VibeMediaPlayer } from "./VibeMediaPlayer";
import { SyncedTranscriptPanel } from "./SyncedTranscriptPanel";

/**
 * Self-contained media player + synced transcript panel.
 * Isolates high-frequency playback time updates here so parent lists/modals
 * never re-render while audio or video is playing.
 */
export function MediaPreviewWithTranscript({
  kind,
  fileAssetId,
  mimeType,
  title,
  dictationHref,
  initialHasTranscript = false,
  canManage,
  transcriptionEnabled,
  vocabEnabled = true,
  onTranscriptReady,
}: {
  kind: "audio" | "video";
  fileAssetId: string;
  mimeType?: string;
  title?: string;
  dictationHref?: string | null;
  initialHasTranscript?: boolean;
  canManage: boolean;
  transcriptionEnabled: boolean;
  vocabEnabled?: boolean;
  onTranscriptReady?: () => void;
}) {
  const playerRef = useRef<MediaPlayerInstance | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [hasTranscript, setHasTranscript] = useState(initialHasTranscript);
  const [captionsVersion, setCaptionsVersion] = useState(0);
  const lastUpdateMsRef = useRef(0);
  const onTranscriptReadyRef = useRef(onTranscriptReady);

  useEffect(() => {
    onTranscriptReadyRef.current = onTranscriptReady;
  }, [onTranscriptReady]);

  const initialHasTranscriptRef = useRef(initialHasTranscript);
  initialHasTranscriptRef.current = initialHasTranscript;

  useEffect(() => {
    setCurrentTimeSec(0);
    setHasTranscript(initialHasTranscriptRef.current);
    setCaptionsVersion(0);
    lastUpdateMsRef.current = 0;
  }, [fileAssetId]);

  // Throttle playback time updates to ~100ms for smooth word highlights without render thrash
  const handleTimeUpdateSec = useCallback((sec: number) => {
    const now = performance.now();
    if (now - lastUpdateMsRef.current < 100) return;
    lastUpdateMsRef.current = now;
    setCurrentTimeSec((prev) => (Math.abs(prev - sec) >= 0.05 ? sec : prev));
  }, []);

  const handleSeekTo = useCallback((sec: number) => {
    const player = playerRef.current;
    if (!player) return;
    player.currentTime = Math.max(0, sec);
    setCurrentTimeSec(Math.max(0, sec));
    if (player.paused) {
      void player.play().catch(() => {});
    }
  }, []);

  const handleTranscriptReadyChange = useCallback((ready: boolean) => {
    setHasTranscript(ready);
    if (ready) {
      onTranscriptReadyRef.current?.();
    }
  }, []);

  const handleCaptionsUpdated = useCallback(() => {
    setCaptionsVersion((v) => v + 1);
  }, []);

  const captionsSrc = hasTranscript
    ? `/api/files/${fileAssetId}/captions.vtt?v=${captionsVersion}`
    : null;

  return (
    <div className="space-y-4">
      {kind === "audio" ? (
        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-4">
          <VibeMediaPlayer
            kind="audio"
            src={`/api/files/${fileAssetId}`}
            mimeType={mimeType}
            title={title}
            captionsSrc={captionsSrc}
            playerRef={playerRef}
            onTimeUpdateSec={handleTimeUpdateSec}
          />
        </div>
      ) : (
        <VibeMediaPlayer
          kind="video"
          src={`/api/files/${fileAssetId}`}
          mimeType={mimeType}
          title={title}
          captionsSrc={captionsSrc}
          defaultCaptions
          playerRef={playerRef}
          onTimeUpdateSec={handleTimeUpdateSec}
        />
      )}
      <SyncedTranscriptPanel
        fileAssetId={fileAssetId}
        dictationHref={dictationHref}
        canManage={canManage}
        transcriptionEnabled={transcriptionEnabled}
        vocabEnabled={vocabEnabled}
        currentTimeSec={currentTimeSec}
        onSeekTo={handleSeekTo}
        onTranscriptReadyChange={handleTranscriptReadyChange}
        onCaptionsUpdated={handleCaptionsUpdated}
      />
    </div>
  );
}
