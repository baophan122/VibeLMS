"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TranscriptSegment } from "@/lib/asr/segments";
import { VibeMediaPlayer, type VibeMediaPlayerHandle } from "./VibeMediaPlayer";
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
  const playerRef = useRef<VibeMediaPlayerHandle | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [hasTranscript, setHasTranscript] = useState(initialHasTranscript);
  const [captionsVersion, setCaptionsVersion] = useState(0);
  const [loopSegment, setLoopSegment] = useState<TranscriptSegment | null>(null);
  const loopSegmentRef = useRef<TranscriptSegment | null>(null);
  const lastUpdateMsRef = useRef(0);
  const onTranscriptReadyRef = useRef(onTranscriptReady);

  useEffect(() => {
    loopSegmentRef.current = loopSegment;
  }, [loopSegment]);

  useEffect(() => {
    onTranscriptReadyRef.current = onTranscriptReady;
  }, [onTranscriptReady]);

  const initialHasTranscriptRef = useRef(initialHasTranscript);
  initialHasTranscriptRef.current = initialHasTranscript;

  useEffect(() => {
    setCurrentTimeSec(0);
    setHasTranscript(initialHasTranscriptRef.current);
    setCaptionsVersion(0);
    setLoopSegment(null);
    lastUpdateMsRef.current = 0;
  }, [fileAssetId]);

  // Throttle playback time updates to ~100ms for smooth word highlights without render thrash
  const handleTimeUpdateSec = useCallback((sec: number) => {
    const loop = loopSegmentRef.current;
    const player = playerRef.current;
    if (loop && player && !player.paused) {
      const targetStart = Math.max(0, loop.start - 0.1);
      const rawEndAt = loop.end + 0.12;
      const duration = player.duration;
      const endAt =
        Number.isFinite(duration) && duration > 0
          ? Math.min(rawEndAt, Math.max(targetStart + 0.05, duration - 0.05))
          : rawEndAt;
      if (sec >= endAt) {
        player.seekTo(targetStart);
        setCurrentTimeSec(targetStart);
        return;
      }
    }
    const now = performance.now();
    if (now - lastUpdateMsRef.current < 100) return;
    lastUpdateMsRef.current = now;
    setCurrentTimeSec((prev) => (Math.abs(prev - sec) >= 0.05 ? sec : prev));
  }, []);

  const handleEnded = useCallback(() => {
    const loop = loopSegmentRef.current;
    const player = playerRef.current;
    if (!loop || !player) return;
    const targetStart = Math.max(0, loop.start - 0.1);
    player.seekTo(targetStart);
    setCurrentTimeSec(targetStart);
    void Promise.resolve(player.play()).catch(() => {});
  }, []);

  const handleSeekTo = useCallback((sec: number) => {
    const player = playerRef.current;
    if (!player) return;
    const target = Math.max(0, sec);
    player.seekTo(target);
    setCurrentTimeSec(target);
    if (player.paused) {
      void Promise.resolve(player.play()).catch(() => {});
    }
  }, []);

  const handleToggleLoopSegment = useCallback(
    (seg: TranscriptSegment | null) => {
      setLoopSegment(seg);
      if (seg) {
        handleSeekTo(Math.max(0, seg.start - 0.1));
      }
    },
    [handleSeekTo],
  );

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
            onEnded={handleEnded}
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
          onEnded={handleEnded}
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
        loopSegment={loopSegment}
        onToggleLoopSegment={handleToggleLoopSegment}
      />
    </div>
  );
}
