"use client";

import { useEffect, useRef, useState } from "react";
import { Alert } from "@aws-amplify/ui-react";
import { Camera, Upload } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export function extractJoinCodeFromQr(raw: string): string {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    const codeParam = parsed.searchParams.get("code");
    if (codeParam) return codeParam.trim().toUpperCase();
  } catch {
    // Not a URL — treat as raw join code
  }
  return trimmed.toUpperCase();
}

export function QrScannerPanel({
  onDetected,
}: {
  onDetected: (joinCode: string) => void;
}) {
  const { t } = useLocale();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);
  const startingRef = useRef(false);
  const startTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraGenRef = useRef(0);

  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopCamera = () => {
    cameraGenRef.current += 1;
    if (startTimerRef.current != null) {
      clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    startingRef.current = false;
    setScanning(false);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, []);

  async function startCamera() {
    if (startingRef.current || streamRef.current) return;
    startingRef.current = true;
    const gen = ++cameraGenRef.current;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      if (!mountedRef.current || cameraGenRef.current !== gen) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const { default: jsQR } = await import("jsqr");
      if (!mountedRef.current || cameraGenRef.current !== gen) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setScanning(true);

      // Wait briefly for video element ref to attach
      startTimerRef.current = setTimeout(() => {
        startTimerRef.current = null;
        if (!mountedRef.current || cameraGenRef.current !== gen) return;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute("playsinline", "true");
        video.play().catch(() => {});

        let lastDecodeAt = 0;
        const tick = (now: number) => {
          const v = videoRef.current;
          const c = canvasRef.current;
          if (!v || !c || !streamRef.current) return;
          if (v.readyState === v.HAVE_ENOUGH_DATA && now - lastDecodeAt >= 180) {
            lastDecodeAt = now;
            const maxDim = 640;
            const scale = Math.min(1, maxDim / Math.max(v.videoWidth || 1, v.videoHeight || 1));
            c.width = Math.max(1, Math.round(v.videoWidth * scale));
            c.height = Math.max(1, Math.round(v.videoHeight * scale));
            const ctx = c.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const found = jsQR(imgData.data, imgData.width, imgData.height);
              if (found?.data) {
                const code = extractJoinCodeFromQr(found.data);
                stopCamera();
                onDetected(code);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }, 80);
    } catch {
      if (mountedRef.current && cameraGenRef.current === gen) {
        setError(t.classrooms.qrCameraDenied);
        setScanning(false);
      }
    } finally {
      startingRef.current = false;
    }
  }

  function decodeImageFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const { default: jsQR } = await import("jsqr");
          if (!mountedRef.current) return;
          const found = jsQR(imgData.data, imgData.width, imgData.height);
          if (found?.data) {
            onDetected(extractJoinCodeFromQr(found.data));
          } else {
            setError(t.classrooms.qrNoCodeFound);
          }
        }
      } catch {
        if (mountedRef.current) {
          setError(t.classrooms.qrImageReadError);
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      if (mountedRef.current) {
        setError(t.classrooms.qrImageReadError);
      }
    };
    img.src = url;
  }

  return (
    <div className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3">
      {error && <Alert variation="warning">{error}</Alert>}

      {scanning ? (
        <div className="space-y-2">
          <div className="relative overflow-hidden rounded-lg border border-vibe-border bg-black">
            <video ref={videoRef} className="max-h-60 w-full object-cover" muted />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-36 w-36 rounded-xl border-2 border-cyan-300 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          </div>
          <canvas ref={canvasRef} className="hidden" />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-vibe-sub">
            <span>{t.classrooms.qrPointCamera}</span>
            <button type="button" className="vibe-btn-ghost vibe-btn-sm" onClick={stopCamera}>
              {t.classrooms.qrStopCamera}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-2 py-2">
          <button type="button" className="vibe-btn-primary vibe-btn-sm" onClick={startCamera}>
            <Camera className="h-3.5 w-3.5" /> {t.classrooms.qrStartCamera}
          </button>
          <label className="vibe-btn-secondary vibe-btn-sm cursor-pointer">
            <Upload className="h-3.5 w-3.5" /> {t.classrooms.qrUploadImage}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                decodeImageFile(file);
              }}
            />
          </label>
        </div>
      )}
    </div>
  );
}
