"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Badge } from "@aws-amplify/ui-react";
import { Mic, Square, Upload, Clock, CheckCircle2, Pause, Play } from "lucide-react";
import { formatCountdown } from "@/lib/ielts/timer";

export function SpeakingRecorder({
  questionId,
  prepSec,
  talkSec,
  existingFileId,
  existingFileName,
  onUploaded,
}: {
  questionId: string;
  prepSec: number;
  talkSec: number;
  existingFileId: string | null;
  existingFileName: string | null;
  onUploaded: (fileId: string, fileName: string) => void;
}) {
  const [phase, setPhase] = useState<"idle" | "prep" | "recording" | "paused" | "uploading" | "done">(
    existingFileId ? "done" : "idle",
  );
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedFileId, setUploadedFileId] = useState<string | null>(existingFileId);
  const [uploadedName, setUploadedName] = useState<string | null>(existingFileName);
  const [speed, setSpeed] = useState(1);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioPreviewRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const stopVisualizer = () => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      stopVisualizer();
      if (mediaRef.current && mediaRef.current.state !== "inactive") {
        mediaRef.current.stop();
      }
    };
  }, []);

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

      const draw = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const c2d = canvas.getContext("2d");
        if (!c2d) return;
        analyser.getByteFrequencyData(data);
        c2d.clearRect(0, 0, canvas.width, canvas.height);

        const bars = 32;
        const gap = 3;
        const barW = (canvas.width - gap * (bars - 1)) / bars;
        for (let i = 0; i < bars; i++) {
          const v = data[i] ?? 0;
          const h = Math.max(4, (v / 255) * (canvas.height - 6));
          const y = (canvas.height - h) / 2;
          c2d.fillStyle = mediaRef.current?.state === "paused" ? "#94a3b8" : "#0E7490";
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
    setPhase("uploading");
    setError(null);
    const fd = new FormData();
    fd.append("file", new File([blob], filename, { type: blob.type || "audio/webm" }));
    fd.append("category", "SPEAKING_RECORDING");
    const res = await fetch("/api/files/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Audio upload failed");
      setPhase("idle");
      return;
    }
    setUploadedFileId(data.file.id);
    setUploadedName(data.file.originalName);
    setPhase("done");
    onUploaded(data.file.id, data.file.originalName);
  }

  function startCountdown(seconds: number, onExpire: () => void) {
    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(seconds);
    timerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          onExpire();
          return 0;
        }
        return prev - 1;
      });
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
    setError(null);
    setPhase("prep");
    startCountdown(prepSec, () => {
      playCueChime();
      startRecording();
    });
  }

  async function startRecording() {
    setError(null);
    if (timerRef.current) clearInterval(timerRef.current);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopVisualizer();
        stream.getTracks().forEach((t) => t.stop());
        const type = recorder.mimeType || "audio/webm";
        const ext = type.includes("ogg") ? ".ogg" : type.includes("mp4") ? ".m4a" : ".webm";
        const blob = new Blob(chunksRef.current, { type });
        uploadBlob(blob, `speaking-${questionId}${ext}`);
      };

      mediaRef.current = recorder;
      recorder.start(250);
      setPhase("recording");
      startWaveform(stream);
      startCountdown(talkSec, () => {
        if (recorder.state !== "inactive") recorder.stop();
      });
    } catch {
      setError("Microphone access denied or unavailable. Use 'Upload Audio' below instead.");
      setPhase("idle");
    }
  }

  function togglePause() {
    const rec = mediaRef.current;
    if (!rec) return;
    if (rec.state === "recording") {
      rec.pause();
      if (timerRef.current) clearInterval(timerRef.current);
      setPhase("paused");
    } else if (rec.state === "paused") {
      rec.resume();
      setPhase("recording");
      startCountdown(countdown, () => {
        if (rec.state !== "inactive") rec.stop();
      });
    }
  }

  function stopRecording() {
    if (timerRef.current) clearInterval(timerRef.current);
    stopVisualizer();
    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      mediaRef.current.stop();
    }
  }

  async function handleFallbackFile(file: File | undefined) {
    if (!file) return;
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
              <Clock className="mr-1 h-3 w-3" /> Prep {formatCountdown(countdown)}
            </Badge>
          )}
          {phase === "recording" && (
            <Badge variation="error" className="animate-pulse-soft">
              <Mic className="mr-1 h-3 w-3" /> Recording {formatCountdown(countdown)}
            </Badge>
          )}
          {phase === "paused" && (
            <Badge variation="warning">
              <Pause className="mr-1 h-3 w-3" /> Paused {formatCountdown(countdown)}
            </Badge>
          )}
          {phase === "uploading" && <Badge variation="info">Uploading audio...</Badge>}
          {phase === "done" && (
            <Badge variation="success">
              <CheckCircle2 className="mr-1 h-3 w-3" /> Saved
            </Badge>
          )}
          {phase === "idle" && (
            <span className="text-xs font-semibold text-vibe-sub">
              {prepSec > 0 ? `${prepSec}s prep · ` : ""}Up to {talkSec}s response
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {phase === "idle" || phase === "done" ? (
            <>
              {prepSec > 0 && (
                <Button size="small" onClick={startPrep}>
                  Start Guided Cue Card ({prepSec}s prep)
                </Button>
              )}
              <Button size="small" variation="primary" onClick={startRecording}>
                <Mic className="mr-1 h-3.5 w-3.5" />
                {phase === "done" ? "Re-record" : "Record Now"}
              </Button>
            </>
          ) : phase === "prep" ? (
            <Button size="small" variation="primary" onClick={startRecording}>
              Skip Prep &amp; Speak
            </Button>
          ) : phase === "recording" || phase === "paused" ? (
            <>
              <Button size="small" onClick={togglePause}>
                {phase === "paused" ? (
                  <>
                    <Play className="mr-1 h-3.5 w-3.5" /> Resume
                  </>
                ) : (
                  <>
                    <Pause className="mr-1 h-3.5 w-3.5" /> Pause
                  </>
                )}
              </Button>
              <Button size="small" variation="warning" onClick={stopRecording}>
                <Square className="mr-1 h-3.5 w-3.5" /> Stop &amp; Save
              </Button>
            </>
          ) : null}

          <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-vibe-border px-2.5 py-1.5 text-xs font-semibold hover:bg-vibe-muted sm:min-h-0">
            <Upload className="h-3.5 w-3.5" />
            Upload Audio
            <input
              type="file"
              accept="audio/*,.webm,.mp3,.wav,.m4a,.ogg"
              className="hidden"
              onChange={(e) => handleFallbackFile(e.target.files?.[0])}
            />
          </label>
        </div>
      </div>

      {(phase === "recording" || phase === "paused" || phase === "prep") && (
        <div className="mt-3 space-y-2">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-vibe-muted">
            <div
              className={`h-full transition-all duration-300 ${
                phase === "prep" ? "bg-amber-500" : phase === "paused" ? "bg-slate-400" : "bg-[#0E7490]"
              }`}
              style={{ width: `${pctElapsed}%` }}
            />
          </div>
          {(phase === "recording" || phase === "paused") && (
            <canvas
              ref={canvasRef}
              width={480}
              height={42}
              className="w-full rounded-lg border border-vibe-border bg-vibe-canvas"
            />
          )}
        </div>
      )}

      {error && <div className="mt-2 text-xs font-semibold text-red-600">{error}</div>}
      {uploadedFileId && (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-vibe-sub">
            <span className="truncate">Preview: {uploadedName ?? "Recorded response"}</span>
            <div className="flex items-center gap-1">
              {[0.75, 1, 1.25].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    setSpeed(sp);
                    if (audioPreviewRef.current) audioPreviewRef.current.playbackRate = sp;
                  }}
                  className={`min-h-[36px] min-w-[36px] rounded px-2 py-1 font-mono text-[10px] sm:min-h-0 sm:min-w-0 sm:px-1.5 sm:py-0.5 ${
                    speed === sp ? "bg-[#1D4E89] text-white" : "border border-vibe-border"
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
            className="w-full"
            src={`/api/files/${uploadedFileId}`}
          />
        </div>
      )}
    </div>
  );
}
