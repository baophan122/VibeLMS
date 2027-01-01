import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { getUploadDir } from "@/lib/env";
import { deleteDriveFile, parseDriveStorageKey } from "./gdrive";
import type { FileCategory, FileStorageProvider, StoredFileInfo } from "./types";
import { FILE_CATEGORY_RULES, resolveSafeStoragePath } from "./validation";

export class LocalDiskStorage implements FileStorageProvider {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    this.rootDir = path.resolve(rootDir ?? getUploadDir());
  }

  async put(category: FileCategory, ext: string, buffer: Buffer): Promise<StoredFileInfo> {
    const subdir = FILE_CATEGORY_RULES[category].subdir;
    const safeExt = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
    const storageKey = `${subdir}/${crypto.randomUUID()}${safeExt}`;
    const absPath = resolveSafeStoragePath(this.rootDir, storageKey);
    await fsp.mkdir(path.dirname(absPath), { recursive: true });
    await fsp.writeFile(absPath, buffer);
    return { storageKey, sizeBytes: buffer.length };
  }

  getAbsolutePath(storageKey: string): string {
    return resolveSafeStoragePath(this.rootDir, storageKey);
  }

  readStream(storageKey: string, start?: number, end?: number): NodeJS.ReadableStream {
    const absPath = this.getAbsolutePath(storageKey);
    if (start != null && end != null) {
      return fs.createReadStream(absPath, { start, end });
    }
    return fs.createReadStream(absPath);
  }

  async stat(storageKey: string): Promise<{ sizeBytes: number } | null> {
    try {
      const absPath = this.getAbsolutePath(storageKey);
      const info = await fsp.stat(absPath);
      return { sizeBytes: info.size };
    } catch {
      return null;
    }
  }

  async delete(storageKey: string): Promise<void> {
    const driveFileId = parseDriveStorageKey(storageKey);
    if (driveFileId) {
      await deleteDriveFile(driveFileId);
      return;
    }
    try {
      const absPath = this.getAbsolutePath(storageKey);
      await fsp.unlink(absPath);
    } catch {
      // Ignore missing file on cleanup
    }
  }
}

export const fileStorage: FileStorageProvider = new LocalDiskStorage();
