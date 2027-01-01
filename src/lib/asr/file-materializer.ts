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

export interface MaterializedMediaFile {
  localPath: string;
  cleanup: () => Promise<void>;
}

/**
 * Resolves a FileAsset (LOCAL disk or Google Drive) to a local filesystem path
 * suitable for ffmpeg / speech transcription. Always call cleanup() in a finally block.
 */
export async function materializeFileAssetForAsr(asset: {
  storageProvider: string;
  storageKey: string;
  originalName: string;
}): Promise<MaterializedMediaFile> {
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
  const tmpDir = path.join(os.tmpdir(), "vibelms-asr-downloads");
  await fsp.mkdir(tmpDir, { recursive: true });
  const tmpPath = path.join(tmpDir, `${crypto.randomUUID()}${ext}`);

  const response = await fetchDriveFileStream({ driveFileId });
  if (!response.ok || !response.body) {
    throw new Error(`Unable to fetch media file from cloud storage (HTTP ${response.status}).`);
  }

  const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
  await pipeline(nodeStream, fs.createWriteStream(tmpPath));

  return {
    localPath: tmpPath,
    cleanup: async () => {
      await fsp.unlink(tmpPath).catch(() => {});
    },
  };
}
