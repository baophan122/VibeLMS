"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@aws-amplify/ui-react";
import { Mic, Square, Upload, Clock, CheckCircle2, Pause, Play } from "lucide-react";
import { formatCountdown } from "@/lib/ielts/timer";
import { createSpeechMediaRecorder } from "@/lib/media/compress";
import { useLocale } from "@/components/providers/LocaleProvider";

// Module-level coordinator so starting one SpeakingRecorder stops any other active recorder.
const recorderStartListeners = new Set<(startingQuestionId: string) => void>();

export function SpeakingRecorder({
  questionId,
  prepSec,
  talkSec,
  existingFileId,
  existingFileName,
  onUploaded,
  onRecordingStateChange,
}: {
  questionId: string;
  prepSec: number;
  talkSec: number;
  existingFileId: string | null;
  existingFileName: string | null;
  onUploaded: (fileId: string, fileName: string) => void;
  onRecordingStateChange?: (active: boolean) => void;
}) {
  const { t } = useLocale();
  const [phase, setPhase] = useState<"idle" | "prep" | "recording" | "paused" | "uploading" | "done">(
    existingFileId ? "done" : "idle",
  );
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedFileId, setUploadedFileId] = useState<string | null>(existingFileId);
  const [uploadedName, setUploadedName] = useState<string | null>(existingFileName);
  const [speed, setSpeed] = useState(1);

  const mountedRef = useRef(true);
  const startingRef = useRef(false);
  const uploadedFileIdRef = useRef<string | null>(existingFileId);
  const onRecordingStateChangeRef = useRef(onRecordingStateChange);
  const countdownRef = useRef(0);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioPreviewRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    uploadedFileIdRef.current = uploadedFileId;
  }, [uploadedFileId]);

  useEffect(() => {
    onRecordingStateChangeRef.current = onRecordingStateChange;
  }, [onRecordingStateChange]);

  useEffect(() => {
    uploadedFileIdRef.current = existingFileId;
    setUploadedFileId(existingFileId);
    setUploadedName(existingFileName);
    setPhase((prev) =>
      prev === "idle" || prev === "done" ? (existingFileId ? "done" : "idle") : prev,
    );
  }, [existingFileId, existingFileName]);

  const stopVisualizer = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const cancelActiveRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopVisualizer();
    if (mediaRef.current) {
      // Detach onstop so cancellation / unmount never triggers an unintended upload
      mediaRef.current.onstop = null;
      if (mediaRef.current.state !== "inactive") {
        try {
          mediaRef.current.stop();
        } catch {
          // Ignore stop errors during cleanup
        }
      }
      mediaRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  }, [stopVisualizer]);

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopVisualizer();
    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      mediaRef.current.stop();
    }
  }, [stopVisualizer]);

  useEffect(() => {
    mountedRef.current = true;
    const onOtherStart = (otherQId: string) => {
      if (otherQId === questionId) return;
      if (mediaRef.current && mediaRef.current.state !== "inactive") {
        stopRecording();
      } else {
        cancelActiveRecording();
        setPhase((prev) =>
          prev === "prep" || prev === "recording" || prev === "paused"
            ? uploadedFileIdRef.current
              ? "done"
              : "idle"
            : prev,
        );
      }
    };
    recorderStartListeners.add(onOtherStart);
    return () => {
      mountedRef.current = false;
      recorderStartListeners.delete(onOtherStart);
      cancelActiveRecording();
      onRecordingStateChangeRef.current?.(false);
    };
  }, [questionId, cancelActiveRecording, stopRecording]);

  useEffect(() => {
    const isActive =
      phase === "prep" || phase === "recording" || phase === "paused" || phase === "uploading";
    onRecordingStateChange?.(isActive);
  }, [phase, onRecordingStateChange]);

  useEffect(() => {
    if (audioPreviewRef.current) {
      audioPreviewRef.current.playbackRate = speed;
    }
  }, [speed, uploadedFileId]);

  function startWaveform(stream: MediaStream) {
    try {
      const ctx = new (window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      let cachedTheme = document.documentElement.dataset.amplifyColorMode ?? "";
      let activeBarColor =
        getComputedStyle(document.documentElement)
          .getPropertyValue("--vibe-secondary-text")
          .trim() || "#0E7490";

      const draw = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const c2d = canvas.getContext("2d");
        if (!c2d) return;
        const currentTheme = document.documentElement.dataset.amplifyColorMode ?? "";
        if (currentTheme !== cachedTheme) {
          cachedTheme = currentTheme;
          activeBarColor =
            getComputedStyle(document.documentElement)
              .getPropertyValue("--vibe-secondary-text")
              .trim() || "#0E7490";
        }
        analyser.getByteFrequencyData(data);
        c2d.clearRect(0, 0, canvas.width, canvas.height);

        const bars = 32;
        const gap = 3;
        const barW = (canvas.width - gap * (bars - 1)) / bars;
        c2d.fillStyle = mediaRef.current?.state === "paused" ? "#94a3b8" : activeBarColor;
        for (let i = 0; i < bars; i++) {
          const v = data[i] ?? 0;
          const h = Math.max(4, (v / 255) * (canvas.height - 6));
          const y = (canvas.height - h) / 2;
          c2d.fillRect(i * (barW + gap), y, barW, h);
        }
        rafRef.current = requestAnimationFrame(draw);
      };
      draw();
    } catch {
      // Waveform optional
    }
  }

  async function uploadBlob(blob: Blob, filename: string) {
    if (!mountedRef.current) return;
    setPhase("uploading");
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", new File([blob], filename, { type: blob.type || "audio/webm" }));
      fd.append("category", "SPEAKING_RECORDING");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!mountedRef.current) return;
      if (!res.ok) {
        setError(data.error ?? t.ielts.recUploadFailed);
        setPhase(uploadedFileIdRef.current ? "done" : "idle");
        return;
      }
      uploadedFileIdRef.current = data.file.id;
      setUploadedFileId(data.file.id);
      setUploadedName(data.file.originalName);
      setPhase("done");
      onUploaded(data.file.id, data.file.originalName);
    } catch {
      if (!mountedRef.current) return;
      setError(t.ielts.recUploadFailed);
      setPhase(uploadedFileIdRef.current ? "done" : "idle");
    }
  }

  function startCountdown(seconds: number, onExpire: () => void) {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const initial = Math.max(0, Math.floor(seconds));
    countdownRef.current = initial;
    setCountdown(initial);
    if (initial <= 0) {
      onExpire();
      return;
    }
    timerRef.current = setInterval(() => {
      const next = countdownRef.current - 1;
      countdownRef.current = Math.max(0, next);
      setCountdown(countdownRef.current);
      if (next <= 0) {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        onExpire();
      }
    }, 1000);
  }

  function playCueChime() {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
      setTimeout(() => ctx.close().catch(() => {}), 600);
    } catch {
      // Audio chime optional
    }
  }

  function startPrep() {
    recorderStartListeners.forEach((fn) => fn(questionId));
    cancelActiveRecording();
    setError(null);
    setPhase("prep");
    startCountdown(prepSec, () => {
      playCueChime();
      void startRecording();
    });
  }

  async function startRecording() {
    if (startingRef.current) return;
    startingRef.current = true;
    recorderStartListeners.forEach((fn) => fn(questionId));
    setError(null);
    cancelActiveRecording();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      streamRef.current = stream;
      const recorder = createSpeechMediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopVisualizer();
        stream.getTracks().forEach((tr) => tr.stop());
        if (streamRef.current === stream) streamRef.current = null;
        if (mediaRef.current === recorder) mediaRef.current = null;
        if (!mountedRef.current) return;
        const type = recorder.mimeType || "audio/webm";
        const ext = type.includes("ogg") ? ".ogg" : type.includes("mp4") ? ".m4a" : ".webm";
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size === 0) {
          setError(t.ielts.recTooShort);
          setPhase(uploadedFileIdRef.current ? "done" : "idle");
          return;
        }
        void uploadBlob(blob, `speaking-${questionId}${ext}`);
      };

      mediaRef.current = recorder;
      recorder.start(250);
      setPhase("recording");
      startWaveform(stream);
      startCountdown(talkSec, () => {
        if (recorder.state !== "inactive") recorder.stop();
      });
    } catch {
      if (!mountedRef.current) return;
      setError(t.ielts.recMicDenied);
      setPhase(uploadedFileIdRef.current ? "done" : "idle");
    } finally {
      startingRef.current = false;
    }
  }

  function togglePause() {
    const rec = mediaRef.current;
    if (!rec) return;
    if (rec.state === "recording") {
      rec.pause();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setPhase("paused");
    } else if (rec.state === "paused") {
      rec.resume();
      setPhase("recording");
      startCountdown(Math.max(1, countdownRef.current), () => {
        if (rec.state !== "inactive") rec.stop();
      });
    }
  }

  async function handleFallbackFile(file: File | undefined) {
    if (!file) return;
    cancelActiveRecording();
    await uploadBlob(file, file.name);
  }

  const pctElapsed =
    phase === "recording" || phase === "paused"
      ? Math.min(100, Math.round(((talkSec - countdown) / Math.max(1, talkSec)) * 100))
      : phase === "prep"
        ? Math.min(100, Math.round(((prepSec - countdown) / Math.max(1, prepSec)) * 100))
        : 0;

  return (
    <div className="mt-3 rounded-xl border border-vibe-border bg-vibe-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {phase === "prep" && (
            <Badge variation="warning">
              <Clock className="mr-1 h-3 w-3" /> {t.ielts.recPrep} {formatCountdown(countdown)}
            </Badge>
          )}
          {phase === "recording" && (
            <Badge variation="error" className="animate-pulse-soft">
              <Mic className="mr-1 h-3 w-3" /> {t.ielts.recRecording} {formatCountdown(countdown)}
            </Badge>
          )}
          {phase === "paused" && (
            <Badge variation="warning">
              <Pause className="mr-1 h-3 w-3" /> {t.ielts.recPaused} {formatCountdown(countdown)}
            </Badge>
          )}
          {phase === "uploading" && <Badge variation="info">{t.ielts.recUploading}</Badge>}
          {phase === "done" && (
            <Badge variation="success">
              <CheckCircle2 className="mr-1 h-3 w-3" /> {t.ielts.recSaved}
            </Badge>
          )}
          {phase === "idle" && (
            <span className="text-xs font-semibold text-vibe-sub">
              {prepSec > 0 ? `${t.ielts.recPrepHint.replace("{sec}", String(prepSec))} · ` : ""}
              {t.ielts.recResponseLimit.replace("{sec}", String(talkSec))}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {phase === "idle" || phase === "done" ? (
            <>
              {prepSec > 0 && (
                <button type="button" onClick={startPrep} className="vibe-btn-secondary vibe-btn-sm">
                  {t.ielts.recStartCueCard.replace("{sec}", String(prepSec))}
                </button>
              )}
              <button type="button" onClick={startRecording} className="vibe-btn-primary vibe-btn-sm">
                <Mic className="h-3.5 w-3.5" />
                {phase === "done" ? t.ielts.recRerecord : t.ielts.recRecordNow}
              </button>
            </>
          ) : phase === "prep" ? (
            <button type="button" onClick={startRecording} className="vibe-btn-primary vibe-btn-sm">
              {t.ielts.recSkipPrep}
            </button>
          ) : phase === "recording" || phase === "paused" ? (
            <>
              <button type="button" onClick={togglePause} className="vibe-btn-secondary vibe-btn-sm">
                {phase === "paused" ? (
                  <>
                    <Play className="h-3.5 w-3.5" /> {t.ielts.recResume}
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5" /> {t.ielts.recPause}
                  </>
                )}
              </button>
              <button type="button" onClick={stopRecording} className="vibe-btn-danger vibe-btn-sm">
                <Square className="h-3.5 w-3.5" /> {t.ielts.recStopSave}
              </button>
            </>
          ) : null}

          <label
            className={`vibe-btn-secondary vibe-btn-sm ${
              phase === "uploading"
                ? "cursor-not-allowed opacity-50"
                : "cursor-pointer"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            {t.ielts.recUploadAudio}
            <input
              type="file"
              disabled={phase === "uploading"}
              accept="audio/*,.webm,.mp3,.wav,.m4a,.ogg"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                void handleFallbackFile(file);
              }}
            />
          </label>
        </div>
      </div>

      {(phase === "recording" || phase === "paused" || phase === "prep") && (
        <div className="mt-3 space-y-2">
          <progress
            className="vibe-progress w-full"
            value={pctElapsed}
            max={100}
            aria-label={
              phase === "prep"
                ? t.ielts.recPrep
                : phase === "paused"
                  ? t.ielts.recPaused
                  : t.ielts.recRecording
            }
            style={
              {
                "--progress-bar-fill":
                  phase === "prep"
                    ? "#f59e0b"
                    : phase === "paused"
                      ? "#94a3b8"
                      : "var(--vibe-secondary-text, #0E7490)",
              } as React.CSSProperties
            }
          />
          {(phase === "recording" || phase === "paused") && (
            <canvas
              ref={canvasRef}
              width={480}
              height={42}
              aria-hidden="true"
              className="w-full rounded-lg border border-vibe-border bg-vibe-canvas"
            />
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="mt-2 text-xs font-semibold text-red-600 dark:text-red-400">
          {error}
        </div>
      )}
      {uploadedFileId && (
        <div className="mt-3 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-vibe-sub">
            <span className="truncate">
              {t.ielts.recPreview}: {uploadedName ?? t.ielts.recRecordedFallback}
            </span>
            <div className="vibe-segmented" role="group" aria-label={t.grading.speedLabel}>
              {[0.75, 1, 1.25].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  aria-pressed={speed === sp}
                  onClick={() => {
                    setSpeed(sp);
                    if (audioPreviewRef.current) audioPreviewRef.current.playbackRate = sp;
                  }}
                  className={`vibe-segmented-btn font-mono font-tabular ${
                    speed === sp ? "vibe-segmented-btn-active" : ""
                  }`}
                >
                  {sp}×
                </button>
              ))}
            </div>
          </div>
          <audio
            ref={audioPreviewRef}
            controls
            preload="metadata"
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = speed;
            }}
            className="w-full"
            src={`/api/files/${uploadedFileId}`}
          />
        </div>
      )}
    </div>
  );
}
