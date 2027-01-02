"use client";

export interface CompressionResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
  fallbackReason?: string;
}

const IMAGE_SKIP_EXT = /\.(svg|gif)$/i;
const MIN_IMAGE_BYTES = 150 * 1024; // 150 KB
const MIN_VIDEO_BYTES = 2 * 1024 * 1024; // 2 MB

function replaceFileExt(name: string, nextExt: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}${nextExt}`;
}

export function canCompressVideoInBrowser(): boolean {
  if (typeof window === "undefined") return false;
  return (
    Boolean(window.isSecureContext) &&
    "VideoEncoder" in window &&
    "VideoDecoder" in window
  );
}

async function loadImageDimensionsAndDraw(
  file: File,
  maxDim: number,
): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height, 1));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable");
      ctx.drawImage(bitmap, 0, 0, width, height);
      return canvas;
    } finally {
      bitmap.close();
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

/**
 * Compresses raster images (PNG/JPG/WebP) client-side to WebP (max 1920px, quality 0.82).
 * Skips SVGs, GIFs, tiny files, and falls back to the original if the result isn't smaller.
 */
export async function compressImageFile(
  file: File,
  opts: { maxDim?: number; quality?: number } = {},
): Promise<CompressionResult> {
  const originalBytes = file.size;
  if (
    typeof window === "undefined" ||
    originalBytes < MIN_IMAGE_BYTES ||
    IMAGE_SKIP_EXT.test(file.name) ||
    file.type === "image/svg+xml" ||
    file.type === "image/gif"
  ) {
    return { file, compressed: false, originalBytes, finalBytes: originalBytes };
  }

  try {
    const maxDim = opts.maxDim ?? 1920;
    const quality = opts.quality ?? 0.82;
    const canvas = await loadImageDimensionsAndDraw(file, maxDim);

    let blob = await canvasToBlob(canvas, "image/webp", quality);
    let ext = ".webp";
    let mime = "image/webp";

    // Older browsers that don't support WebP encoding return image/png from toBlob
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
      ext = ".jpg";
      mime = "image/jpeg";
    }

    if (!blob || blob.size >= originalBytes * 0.92) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }

    const nextFile = new File([blob], replaceFileExt(file.name, ext), {
      type: mime,
      lastModified: file.lastModified,
    });
    return {
      file: nextFile,
      compressed: true,
      originalBytes,
      finalBytes: nextFile.size,
    };
  } catch {
    return { file, compressed: false, originalBytes, finalBytes: originalBytes };
  }
}

/**
 * Hardware-accelerated client-side video compression (720p max, H.264/MP4 with Fast Start)
 * using the browser's WebCodecs API via Mediabunny. Falls back cleanly to the original file
 * if WebCodecs is unavailable or the compressed output isn't smaller.
 */
export async function compressVideoFile(
  file: File,
  opts: {
    maxHeight?: number;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<CompressionResult> {
  const originalBytes = file.size;
  if (!canCompressVideoInBrowser() || originalBytes < MIN_VIDEO_BYTES) {
    return {
      file,
      compressed: false,
      originalBytes,
      finalBytes: originalBytes,
      fallbackReason: !canCompressVideoInBrowser() ? "unsupported" : "too_small",
    };
  }

  const maxHeight = opts.maxHeight ?? 720;
  let input: { dispose: () => void } | null = null;
  let activeConversion: { cancel: () => Promise<void> } | null = null;

  const onAbort = () => {
    void activeConversion?.cancel().catch(() => {});
  };
  if (opts.signal) {
    if (opts.signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    opts.signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    const mb = await import("mediabunny");
    if (opts.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const blobInput = new mb.Input({
      source: new mb.BlobSource(file),
      formats: mb.ALL_FORMATS,
    });
    input = blobInput;

    const target = new mb.BufferTarget();
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }),
      target,
    });

    const supportsAac = await mb.canEncodeAudio("aac").catch(() => false);
    if (opts.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const conversion = await mb.Conversion.init({
      input: blobInput,
      output,
      tracks: "primary",
      showWarnings: false,
      video: (track) => {
        const shouldScale = track.displayHeight > maxHeight;
        return {
          ...(shouldScale ? { height: maxHeight } : {}),
          codec: "avc",
          quality: mb.QUALITY_MEDIUM,
          forceTranscode: true,
        };
      },
      audio: supportsAac
        ? { codec: "aac", quality: mb.QUALITY_MEDIUM }
        : { quality: mb.QUALITY_MEDIUM },
    });

    if (opts.signal?.aborted) {
      void conversion.cancel().catch(() => {});
      throw new DOMException("Aborted", "AbortError");
    }

    if (!conversion.isValid) {
      return {
        file,
        compressed: false,
        originalBytes,
        finalBytes: originalBytes,
        fallbackReason: "incompatible_tracks",
      };
    }

    activeConversion = conversion;
    conversion.onProgress = (progress) => {
      opts.onProgress?.(Math.min(99, Math.max(0, Math.round(progress * 100))));
    };

    await conversion.execute();
    opts.onProgress?.(100);

    const outBuf = target.buffer;
    if (!outBuf || outBuf.byteLength === 0 || outBuf.byteLength >= originalBytes * 0.95) {
      return {
        file,
        compressed: false,
        originalBytes,
        finalBytes: originalBytes,
        fallbackReason: "not_smaller",
      };
    }

    const nextFile = new File([outBuf], replaceFileExt(file.name, ".mp4"), {
      type: "video/mp4",
      lastModified: file.lastModified,
    });
    return {
      file: nextFile,
      compressed: true,
      originalBytes,
      finalBytes: nextFile.size,
    };
  } catch (err) {
    if (
      opts.signal?.aborted ||
      (err instanceof Error &&
        (err.name === "AbortError" || err.name === "ConversionCanceledError"))
    ) {
      throw err;
    }
    return {
      file,
      compressed: false,
      originalBytes,
      finalBytes: originalBytes,
      fallbackReason: "encode_error",
    };
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
    activeConversion = null;
    try {
      input?.dispose();
    } catch {
      // Ignore dispose errors
    }
  }
}

/**
 * Helper to create a lightweight speech-optimized MediaRecorder (48 kbps)
 * with graceful fallback if the browser rejects custom bitrate options.
 */
export function createSpeechMediaRecorder(
  stream: MediaStream,
  preferredMimeTypes: string[] = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ],
): MediaRecorder {
  const mimeType =
    typeof MediaRecorder !== "undefined"
      ? preferredMimeTypes.find((mt) => MediaRecorder.isTypeSupported?.(mt)) ?? ""
      : "";

  const options: MediaRecorderOptions = {
    ...(mimeType ? { mimeType } : {}),
    audioBitsPerSecond: 48_000,
  };

  try {
    return new MediaRecorder(stream, options);
  } catch {
    return mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  }
}
