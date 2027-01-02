import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { fileStorage } from "@/lib/storage/local";
import { fetchDriveFileStream, parseDriveStorageKey } from "@/lib/storage/gdrive";

export const ASR_DOWNLOAD_TMP_DIR = path.join(os.tmpdir(), "vibelms-asr-downloads");
const ASR_DRIVE_FETCH_TIMEOUT_MS = 300_000;

export interface MaterializedMediaFile {
  localPath: string;
  cleanup: () => Promise<void>;
}

/**
 * Sweeps orphaned temporary media downloads in `/tmp/vibelms-asr-downloads`
 * older than `maxAgeMs` (e.g. left behind by a killed worker or crashed download).
 */
export async function sweepStaleAsrTempFiles(maxAgeMs = 30 * 60_000): Promise<number> {
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  try {
    const entries = await fsp.readdir(ASR_DOWNLOAD_TMP_DIR).catch(() => []);
    for (const name of entries) {
      const full = path.join(ASR_DOWNLOAD_TMP_DIR, name);
      const st = await fsp.stat(full).catch(() => null);
      if (st && st.isFile() && st.mtimeMs <= cutoff) {
        await fsp.unlink(full).catch(() => {});
        removed++;
      }
    }
  } catch {
    // Non-fatal cleanup
  }
  return removed;
}

/**
 * Resolves a FileAsset (LOCAL disk or Google Drive) to a local filesystem path
 * suitable for ffmpeg / speech transcription. Always call cleanup() in a finally block.
 */
export async function materializeFileAssetForAsr(
  asset: {
    storageProvider: string;
    storageKey: string;
    originalName: string;
  },
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<MaterializedMediaFile> {
  if (options?.signal?.aborted) {
    throw new Error("Transcription download was cancelled.");
  }

  const driveFileId =
    asset.storageProvider === "GDRIVE" ? parseDriveStorageKey(asset.storageKey) : null;

  if (!driveFileId) {
    if (!fileStorage.getAbsolutePath) {
      throw new Error("Local file storage path resolver is unavailable.");
    }
    const localPath = fileStorage.getAbsolutePath(asset.storageKey);
    const exists = await fsp
      .stat(localPath)
      .then((s) => s.isFile())
      .catch(() => false);
    if (!exists) {
      throw new Error("Media file is missing on server storage.");
    }
    return {
      localPath,
      cleanup: async () => {},
    };
  }

  const ext = path.extname(asset.originalName || "").replace(/[^a-zA-Z0-9.]/g, "") || ".bin";
  await fsp.mkdir(ASR_DOWNLOAD_TMP_DIR, { recursive: true });
  const tmpPath = path.join(ASR_DOWNLOAD_TMP_DIR, `${crypto.randomUUID()}${ext}`);

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? ASR_DRIVE_FETCH_TIMEOUT_MS;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("Cloud media download timed out."));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(options?.signal?.reason ?? new Error("Transcription download was cancelled."));
  };
  options?.signal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    const response = await fetchDriveFileStream({ driveFileId, signal: controller.signal });
    if (!response.ok || !response.body) {
      throw new Error(`Unable to fetch media file from cloud storage (HTTP ${response.status}).`);
    }

    const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
    await pipeline(nodeStream, fs.createWriteStream(tmpPath), { signal: controller.signal });
  } catch (err) {
    await fsp.unlink(tmpPath).catch(() => {});
    if (timedOut) {
      throw new Error("Cloud media download timed out.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener("abort", onExternalAbort);
  }

  return {
    localPath: tmpPath,
    cleanup: async () => {
      await fsp.unlink(tmpPath).catch(() => {});
    },
  };
}
