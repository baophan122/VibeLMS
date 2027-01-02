"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Badge } from "@aws-amplify/ui-react";
import { Mic, Square, Upload, Clock, CheckCircle2, Pause, Play, Lock } from "lucide-react";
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
  mode = "PRACTICE",
  isRevision = false,
  previewMode = false,
  showPart2Scratchpad = false,
  scratchpadValue = "",
  onScratchpadChange,
  onUploaded,
  onRecordingStateChange,
}: {
  questionId: string;
  prepSec: number;
  talkSec: number;
  existingFileId: string | null;
  existingFileName: string | null;
  mode?: "EXAM" | "PRACTICE";
  isRevision?: boolean;
  previewMode?: boolean;
  showPart2Scratchpad?: boolean;
  scratchpadValue?: string;
  onScratchpadChange?: (val: string) => void;
  onUploaded: (fileId: string, fileName: string) => void;
  onRecordingStateChange?: (active: boolean) => void;
}) {
  const { t } = useLocale();
  const scratchpadId = useId();
  const isExamLocked = mode === "EXAM" && !isRevision;
  const [phase, setPhase] = useState<"idle" | "prep" | "recording" | "paused" | "uploading" | "done">(
    existingFileId ? "done" : "idle",
  );
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [uploadedFileId, setUploadedFileId] = useState<string | null>(existingFileId);
  const [uploadedName, setUploadedName] = useState<string | null>(existingFileName);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null);
  const [speed, setSpeed] = useState(1);

  const mountedRef = useRef(true);
  const startingRef = useRef(false);
  const uploadedFileIdRef = useRef<string | null>(existingFileId);
  const previewUrlRef = useRef<string | null>(null);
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
    setActiveStream(null);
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
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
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

  // Mount-safe live audio waveform visualizer: runs after React commits <canvas ref={canvasRef}>.
  useEffect(() => {
    if ((phase !== "recording" && phase !== "paused") || !activeStream) {
      stopVisualizer();
      return;
    }
    let cancelled = false;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(activeStream);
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
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) {
          rafRef.current = requestAnimationFrame(draw);
          return;
        }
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
      rafRef.current = requestAnimationFrame(draw);
    } catch {
      // Waveform optional
    }
    return () => {
      cancelled = true;
      stopVisualizer();
    };
  }, [phase, activeStream, stopVisualizer]);

  async function uploadBlob(blob: Blob, filename: string) {
    if (!mountedRef.current) return;
    if (previewMode) {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(blob);
      previewUrlRef.current = objectUrl;
      const previewId = `preview-${questionId}-${Date.now()}`;
      uploadedFileIdRef.current = previewId;
      setPreviewAudioUrl(objectUrl);
      setUploadedFileId(previewId);
      setUploadedName(filename);
      setPhase("done");
      onUploaded(previewId, filename);
      return;
    }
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
      setPreviewAudioUrl(null);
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

  async function startPrep() {
    if (isExamLocked && uploadedFileIdRef.current) return;
    recorderStartListeners.forEach((fn) => fn(questionId));
    cancelActiveRecording();
    setError(null);
    // Request mic permission upfront so the transition from Prep -> Recording never blocks on a permission popup.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      streamRef.current = stream;
      setMicDenied(false);
    } catch {
      if (!mountedRef.current) return;
      setMicDenied(true);
      setError(t.ielts.recMicDenied);
      return;
    }
    setPhase("prep");
    startCountdown(prepSec, () => {
      playCueChime();
      void startRecording();
    });
  }

  async function startRecording() {
    if (startingRef.current) return;
    if (isExamLocked && uploadedFileIdRef.current) return;
    startingRef.current = true;
    recorderStartListeners.forEach((fn) => fn(questionId));
    setError(null);
    const existingLiveStream =
      streamRef.current &&
      streamRef.current.getAudioTracks().some((tr) => tr.readyState === "live")
        ? streamRef.current
        : null;
    if (!existingLiveStream) {
      cancelActiveRecording();
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      const stream =
        existingLiveStream ?? (await navigator.mediaDevices.getUserMedia({ audio: true }));
      if (!mountedRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      streamRef.current = stream;
      setMicDenied(false);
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
        setActiveStream(null);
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
      setActiveStream(stream);
      setPhase("recording");
      startCountdown(talkSec, () => {
        if (recorder.state !== "inactive") recorder.stop();
      });
    } catch {
      if (!mountedRef.current) return;
      setMicDenied(true);
      setError(t.ielts.recMicDenied);
      setPhase(uploadedFileIdRef.current ? "done" : "idle");
    } finally {
      startingRef.current = false;
    }
  }

  function togglePause() {
    if (isExamLocked) return;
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
    if (isExamLocked && (!micDenied || uploadedFileIdRef.current)) return;
    cancelActiveRecording();
    await uploadBlob(file, file.name);
  }

  const pctElapsed =
    phase === "recording" || phase === "paused"
      ? Math.min(100, Math.round(((talkSec - countdown) / Math.max(1, talkSec)) * 100))
      : phase === "prep"
        ? Math.min(100, Math.round(((prepSec - countdown) / Math.max(1, prepSec)) * 100))
        : 0;
  const isLockedDone = isExamLocked && phase === "done" && Boolean(uploadedFileId);
  const canUploadFallback = !isExamLocked || (micDenied && !uploadedFileId);
  const audioSrc = previewAudioUrl ?? (uploadedFileId ? `/api/files/${uploadedFileId}` : null);

  return (
    <div className="mt-3 rounded-xl border border-vibe-border bg-vibe-surface p-4">
      {isExamLocked && (
        <div className="mb-3 flex items-center gap-1.5 rounded-lg border border-amber-300/70 bg-amber-50/80 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>{t.ielts.speakingExamLockedHint}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {phase === "prep" && (
            <Badge variation="warning" className="font-tabular">
              <Clock className="mr-1 h-3 w-3" /> {t.ielts.recPrep}{" "}
              <span className="font-mono">{formatCountdown(countdown)}</span>
            </Badge>
          )}
          {phase === "recording" && (
            <Badge variation="error" className="animate-pulse-soft font-tabular">
              <Mic className="mr-1 h-3 w-3" /> {t.ielts.recRecording}{" "}
              <span className="font-mono">{formatCountdown(countdown)}</span>
            </Badge>
          )}
          {phase === "paused" && (
            <Badge variation="warning" className="font-tabular">
              <Pause className="mr-1 h-3 w-3" /> {t.ielts.recPaused}{" "}
              <span className="font-mono">{formatCountdown(countdown)}</span>
            </Badge>
          )}
          {phase === "uploading" && <Badge variation="info">{t.ielts.recUploading}</Badge>}
          {phase === "done" && (
            <Badge variation="success">
              <CheckCircle2 className="mr-1 h-3 w-3" /> {t.ielts.recSaved}
            </Badge>
          )}
          {phase === "idle" && (
            <span className="font-tabular text-xs font-semibold text-vibe-sub">
              {prepSec > 0 ? `${t.ielts.recPrepHint.replace("{sec}", String(prepSec))} · ` : ""}
              {t.ielts.recResponseLimit.replace("{sec}", String(talkSec))}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {phase === "idle" || (phase === "done" && !isLockedDone) ? (
            <>
              {prepSec > 0 && (
                <button
                  type="button"
                  onClick={() => void startPrep()}
                  className={
                    isExamLocked && phase === "idle"
                      ? "vibe-btn-primary vibe-btn-sm"
                      : "vibe-btn-secondary vibe-btn-sm"
                  }
                >
                  <Clock className="h-3.5 w-3.5" />
                  {t.ielts.recStartCueCard.replace("{sec}", String(prepSec))}
                </button>
              )}
              {(!isExamLocked || prepSec <= 0) && (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  className="vibe-btn-primary vibe-btn-sm"
                >
                  <Mic className="h-3.5 w-3.5" />
                  {phase === "done" ? t.ielts.recRerecord : t.ielts.recRecordNow}
                </button>
              )}
            </>
          ) : phase === "prep" ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              className="vibe-btn-primary vibe-btn-sm"
            >
              {t.ielts.recSkipPrep}
            </button>
          ) : phase === "recording" || phase === "paused" ? (
            <>
              {!isExamLocked && (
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
              )}
              <button type="button" onClick={stopRecording} className="vibe-btn-danger vibe-btn-sm">
                <Square className="h-3.5 w-3.5" /> {t.ielts.recStopSave}
              </button>
            </>
          ) : null}

          {canUploadFallback && (
            <label
              className={`vibe-btn-secondary vibe-btn-sm focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--vibe-focus-ring)] ${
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
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  void handleFallbackFile(file);
                }}
              />
            </label>
          )}
        </div>
      </div>

      {(showPart2Scratchpad || prepSec > 0) && (
        <div className="mt-3 space-y-1.5 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
          <label
            htmlFor={scratchpadId}
            className="block text-[11px] font-bold uppercase tracking-wider text-vibe-sub"
          >
            {t.ielts.speakingPart2ScratchpadLabel}
          </label>
          <textarea
            id={scratchpadId}
            rows={4}
            spellCheck={!isExamLocked}
            autoCorrect={isExamLocked ? "off" : undefined}
            autoCapitalize={isExamLocked ? "off" : undefined}
            autoComplete="off"
            value={scratchpadValue}
            onChange={(e) => onScratchpadChange?.(e.target.value)}
            placeholder={t.ielts.speakingPart2ScratchpadPh}
            className="vibe-textarea text-xs leading-relaxed"
          />
        </div>
      )}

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
      {uploadedFileId && audioSrc && !isExamLocked && (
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
            src={audioSrc}
          />
        </div>
      )}
    </div>
  );
}
