"use client";

import type { FileCategory } from "@/lib/storage/types";
import { compressImageFile, compressVideoFile, type CompressionResult } from "./compress";

const MB = 1024 * 1024;
const TRANSIENT_CHUNK_STATUSES = new Set([502, 503, 504]);
const MAX_TRANSIENT_RETRIES = 3;

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return err instanceof DOMException
    ? err.name === "AbortError"
    : err instanceof Error && err.name === "AbortError";
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onDelayAbort = () => {
      clearTimeout(delayTimer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const delayTimer = setTimeout(() => {
      signal?.removeEventListener("abort", onDelayAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onDelayAbort, { once: true });
  });
}

async function readHeaderBase64(file: File): Promise<string> {
  const slice = file.slice(0, Math.min(512, file.size));
  const buf = await slice.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export interface MaterialUploadMetadata {
  title: string;
  description: string;
  topicTag: string;
  visibility: string;
  classroomId?: string | null;
  targetStudentId?: string | null;
}

export interface ChunkedDriveUploadOptions {
  file: File;
  category: "VIDEO" | "DOCUMENT";
  material?: MaterialUploadMetadata;
  autoTranscribe?: boolean;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export async function uploadFileToDriveChunked(
  opts: ChunkedDriveUploadOptions,
): Promise<{
  file: { id: string; originalName: string; mimeType: string; sizeBytes: number };
  url: string;
  material?: unknown;
  transcriptQueued?: boolean;
}> {
  const totalBytes = opts.file.size;
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    throw new Error("Cannot upload an empty file.");
  }

  const headerBase64 = await readHeaderBase64(opts.file);
  const initRes = await fetch("/api/files/drive-upload/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: opts.signal,
    body: JSON.stringify({
      category: opts.category,
      fileName: opts.file.name,
      mimeType: opts.file.type || "",
      sizeBytes: totalBytes,
      headerBase64,
      ...(opts.autoTranscribe !== undefined ? { autoTranscribe: opts.autoTranscribe } : {}),
      ...(opts.material ? { material: opts.material } : {}),
    }),
  });
  const initData = await initRes.json().catch(() => ({}));
  if (!initRes.ok || !initData.sessionId) {
    throw new Error(initData.error ?? "Failed to start cloud upload.");
  }

  const sessionId: string = initData.sessionId;
  const chunkSize: number = initData.chunkSizeBytes || 8 * MB;
  let offset = 0;
  let stalledRetries = 0;
  let transientRetries = 0;
  const MAX_STALLED_RETRIES = 3;

  const cleanupOnUnload = () => {
    void fetch(`/api/files/drive-upload/${sessionId}`, {
      method: "DELETE",
      keepalive: true,
    }).catch(() => {});
  };
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", cleanupOnUnload);
  }

  try {
    while (offset < totalBytes) {
      if (opts.signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const end = Math.min(offset + chunkSize - 1, totalBytes - 1);
      const chunkBlob = opts.file.slice(offset, end + 1);

      let putRes: Response;
      try {
        putRes = await fetch(`/api/files/drive-upload/${sessionId}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Chunk-Start": String(offset),
            "X-Chunk-End": String(end),
          },
          body: chunkBlob,
          signal: opts.signal,
        });
      } catch (networkErr) {
        if (isAbortError(networkErr, opts.signal)) {
          throw networkErr;
        }
        transientRetries += 1;
        if (transientRetries > MAX_TRANSIENT_RETRIES) {
          throw networkErr;
        }
        await sleepWithSignal(300 * 2 ** (transientRetries - 1), opts.signal);
        continue;
      }

      const putData = await putRes.json().catch(() => ({}));
      if (!putRes.ok) {
        if (
          putRes.status === 409 &&
          typeof putData?.expectedOffset === "number" &&
          Number.isInteger(putData.expectedOffset) &&
          putData.expectedOffset >= 0 &&
          putData.expectedOffset < totalBytes
        ) {
          if (putData.expectedOffset === offset) {
            stalledRetries += 1;
            if (stalledRetries > MAX_STALLED_RETRIES) {
              throw new Error(putData.error ?? "Cloud upload stalled. Please try again.");
            }
          } else {
            stalledRetries = 0;
            offset = putData.expectedOffset;
            opts.onProgress?.(Math.min(100, Math.round((offset / totalBytes) * 100)));
          }
          transientRetries = 0;
          continue;
        }
        if (TRANSIENT_CHUNK_STATUSES.has(putRes.status)) {
          transientRetries += 1;
          if (transientRetries <= MAX_TRANSIENT_RETRIES) {
            await sleepWithSignal(300 * 2 ** (transientRetries - 1), opts.signal);
            continue;
          }
        }
        throw new Error(putData.error ?? "Cloud upload failed.");
      }

      transientRetries = 0;

      if (putData.done) {
        opts.onProgress?.(100);
        return {
          file: putData.file,
          url: putData.url,
          material: putData.material,
          transcriptQueued: Boolean(putData.transcriptQueued),
        };
      }

      const nextOffset =
        typeof putData.uploadedBytes === "number" && Number.isInteger(putData.uploadedBytes)
          ? putData.uploadedBytes
          : end + 1;

      if (nextOffset < offset || nextOffset > end + 1) {
        throw new Error("Cloud upload returned an invalid progress offset.");
      }

      if (nextOffset === offset) {
        stalledRetries += 1;
        if (stalledRetries > MAX_STALLED_RETRIES) {
          throw new Error("Cloud upload stalled. Please try again.");
        }
        await sleepWithSignal(300 * stalledRetries, opts.signal);
        continue;
      }

      stalledRetries = 0;
      offset = nextOffset;
      opts.onProgress?.(Math.min(100, Math.round((offset / totalBytes) * 100)));
    }
    throw new Error("Cloud upload ended unexpectedly.");
  } catch (err) {
    // Release remote resumable session on abort or failure
    void fetch(`/api/files/drive-upload/${sessionId}`, { method: "DELETE" }).catch(() => {});
    throw err;
  } finally {
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", cleanupOnUnload);
    }
  }
}

export interface SmartFileUploadOptions {
  file: File;
  category: FileCategory;
  optimizeMedia?: boolean;
  autoTranscribe?: boolean;
  driveConfig?: {
    enabled: boolean;
    thresholdMb: number;
    maxUploadSizeMb: number;
  };
  onPhaseChange?: (phase: "compressing" | "uploading") => void;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export async function uploadFileSmart(
  opts: SmartFileUploadOptions,
): Promise<{
  file: { id: string; originalName: string; mimeType: string; sizeBytes: number };
  url: string;
  compression?: CompressionResult;
  transcriptQueued?: boolean;
}> {
  let targetFile = opts.file;
  let compression: CompressionResult | undefined;

  if (opts.optimizeMedia !== false) {
    if (opts.category === "IMAGE") {
      opts.onPhaseChange?.("compressing");
      compression = await compressImageFile(targetFile);
      targetFile = compression.file;
    } else if (opts.category === "VIDEO") {
      opts.onPhaseChange?.("compressing");
      compression = await compressVideoFile(targetFile, {
        onProgress: opts.onProgress,
        signal: opts.signal,
      });
      targetFile = compression.file;
    }
  }

  opts.onPhaseChange?.("uploading");
  opts.onProgress?.(0);

  const drive = opts.driveConfig;
  const shouldUseDrive =
    Boolean(drive?.enabled) &&
    (opts.category === "VIDEO" || opts.category === "DOCUMENT") &&
    targetFile.size > (drive?.thresholdMb ?? 30) * MB;

  if (shouldUseDrive && (opts.category === "VIDEO" || opts.category === "DOCUMENT")) {
    const maxDriveMb = Math.max(drive?.thresholdMb ?? 30, drive?.maxUploadSizeMb ?? 300);
    if (targetFile.size > maxDriveMb * MB) {
      throw new Error(`File exceeds the maximum cloud upload size of ${maxDriveMb} MB.`);
    }
    const res = await uploadFileToDriveChunked({
      file: targetFile,
      category: opts.category,
      autoTranscribe: opts.autoTranscribe,
      onProgress: opts.onProgress,
      signal: opts.signal,
    });
    return {
      file: res.file,
      url: res.url,
      compression,
      transcriptQueued: res.transcriptQueued,
    };
  }

  const fd = new FormData();
  fd.append("file", targetFile);
  fd.append("category", opts.category);
  if (opts.autoTranscribe !== undefined) {
    fd.append("autoTranscribe", String(opts.autoTranscribe));
  }
  const res = await fetch("/api/files/upload", {
    method: "POST",
    body: fd,
    signal: opts.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.file) {
    throw new Error(data.error ?? "Upload failed.");
  }
  opts.onProgress?.(100);
  return {
    file: data.file,
    url: data.url,
    compression,
    transcriptQueued: Boolean(data.transcriptQueued),
  };
}
