import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getUploadDir } from "@/lib/env";
import { abortDriveResumableUpload } from "./gdrive";
import type { FileCategory } from "./types";

// 8 MiB — exact multiple of Google Drive's required 256 KiB chunk granularity,
// and comfortably below Cloudflare's 100 MB request cap.
export const DRIVE_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
export const DRIVE_UPLOAD_GRANULARITY_BYTES = 256 * 1024;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_ACTIVE_SESSIONS_PER_USER = 5;
const DRIVE_SESSIONS_SUBDIR = ".drive-sessions";
const SAFE_SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export interface DriveUploadMaterialMeta {
  title: string;
  description: string;
  topicTag: string;
  visibility: string;
  classroomId: string | null;
  targetStudentId: string | null;
}

export interface DriveUploadSession {
  id: string;
  userId: string;
  category: FileCategory;
  originalName: string;
  safeExt: string;
  mimeType: string;
  sizeBytes: number;
  folderId: string;
  uploadUri: string;
  expectedHeaderBytes: Buffer;
  bytesUploaded: number;
  inFlight: boolean;
  hash: crypto.Hash | null;
  materialMeta: DriveUploadMaterialMeta | null;
  autoTranscribe: boolean;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

interface PersistedDriveUploadSession {
  id: string;
  userId: string;
  category: FileCategory;
  originalName: string;
  safeExt: string;
  mimeType: string;
  sizeBytes: number;
  folderId: string;
  uploadUri: string;
  expectedHeaderBase64: string;
  bytesUploaded: number;
  materialMeta: DriveUploadMaterialMeta | null;
  autoTranscribe?: boolean;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

const globalForSessions = globalThis as unknown as {
  __vibeDriveUploadSessions?: Map<string, DriveUploadSession>;
};

const sessions =
  globalForSessions.__vibeDriveUploadSessions ?? new Map<string, DriveUploadSession>();
globalForSessions.__vibeDriveUploadSessions = sessions;

function getSessionFilePath(sessionId: string): string | null {
  if (!SAFE_SESSION_ID_RE.test(sessionId)) return null;
  return path.join(getUploadDir(), DRIVE_SESSIONS_SUBDIR, `${sessionId}.json`);
}

export function persistDriveUploadSession(session: DriveUploadSession): void {
  const filePath = getSessionFilePath(session.id);
  if (!filePath) return;
  try {
    fs.mkdirSync(/* turbopackIgnore: true */ path.dirname(filePath), { recursive: true });
    const payload: PersistedDriveUploadSession = {
      id: session.id,
      userId: session.userId,
      category: session.category,
      originalName: session.originalName,
      safeExt: session.safeExt,
      mimeType: session.mimeType,
      sizeBytes: session.sizeBytes,
      folderId: session.folderId,
      uploadUri: session.uploadUri,
      expectedHeaderBase64: session.expectedHeaderBytes.toString("base64"),
      bytesUploaded: session.bytesUploaded,
      materialMeta: session.materialMeta,
      autoTranscribe: session.autoTranscribe,
      createdAt: session.createdAt,
      lastActivityAt: session.lastActivityAt,
      expiresAt: session.expiresAt,
    };
    fs.writeFileSync(/* turbopackIgnore: true */ filePath, JSON.stringify(payload), {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.chmodSync(/* turbopackIgnore: true */ filePath, 0o600);
  } catch {
    // Tolerate missing or read-only directories (e.g. unit tests without UPLOAD_DIR)
  }
}

function removePersistedSessionFile(sessionId: string): void {
  const filePath = getSessionFilePath(sessionId);
  if (!filePath) return;
  try {
    fs.unlinkSync(/* turbopackIgnore: true */ filePath);
  } catch {
    // Ignore missing file or read-only FS
  }
}

function hydrateDriveUploadSession(sessionId: string): DriveUploadSession | null {
  const filePath = getSessionFilePath(sessionId);
  if (!filePath) return null;
  try {
    const raw = fs.readFileSync(/* turbopackIgnore: true */ filePath, "utf8");
    const data = JSON.parse(raw) as PersistedDriveUploadSession;
    if (
      !data ||
      data.id !== sessionId ||
      typeof data.uploadUri !== "string" ||
      typeof data.expiresAt !== "number"
    ) {
      return null;
    }
    if (data.expiresAt <= Date.now()) {
      removePersistedSessionFile(sessionId);
      void abortDriveResumableUpload(data.uploadUri);
      return null;
    }
    const hydrated: DriveUploadSession = {
      id: data.id,
      userId: data.userId,
      category: data.category,
      originalName: data.originalName,
      safeExt: data.safeExt,
      mimeType: data.mimeType,
      sizeBytes: data.sizeBytes,
      folderId: data.folderId,
      uploadUri: data.uploadUri,
      expectedHeaderBytes: Buffer.from(data.expectedHeaderBase64 || "", "base64"),
      bytesUploaded: typeof data.bytesUploaded === "number" ? data.bytesUploaded : 0,
      inFlight: false,
      // On process restart, incremental in-memory SHA-256 cannot be resumed;
      // route finalization falls back to Drive's sha256Checksum or null.
      hash: null,
      materialMeta: data.materialMeta ?? null,
      autoTranscribe: data.autoTranscribe !== false,
      createdAt: data.createdAt,
      lastActivityAt: data.lastActivityAt,
      expiresAt: data.expiresAt,
    };
    sessions.set(hydrated.id, hydrated);
    return hydrated;
  } catch {
    return null;
  }
}

function pruneExpired(): void {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (session.expiresAt <= now) {
      sessions.delete(id);
      removePersistedSessionFile(id);
      void abortDriveResumableUpload(session.uploadUri);
    }
  }
}

export function createDriveUploadSession(
  input: Omit<
    DriveUploadSession,
    | "id"
    | "bytesUploaded"
    | "inFlight"
    | "hash"
    | "autoTranscribe"
    | "createdAt"
    | "lastActivityAt"
    | "expiresAt"
  > & { autoTranscribe?: boolean },
): DriveUploadSession {
  pruneExpired();
  const userSessions = Array.from(sessions.values())
    .filter((s) => s.userId === input.userId)
    .sort((a, b) => a.lastActivityAt - b.lastActivityAt);

  if (userSessions.length >= MAX_ACTIVE_SESSIONS_PER_USER) {
    // Evict the oldest idle (non-inFlight) session so abandoned browser tabs don't lock out uploads.
    const evictable = userSessions.find((s) => !s.inFlight);
    if (evictable) {
      sessions.delete(evictable.id);
      removePersistedSessionFile(evictable.id);
      void abortDriveResumableUpload(evictable.uploadUri);
    } else {
      throw new Error("Too many concurrent cloud uploads. Please wait for an active upload to finish.");
    }
  }
  const now = Date.now();
  const session: DriveUploadSession = {
    ...input,
    autoTranscribe: input.autoTranscribe !== false,
    id: crypto.randomUUID(),
    bytesUploaded: 0,
    inFlight: false,
    hash: crypto.createHash("sha256"),
    createdAt: now,
    lastActivityAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(session.id, session);
  persistDriveUploadSession(session);
  return session;
}

export function getDriveUploadSession(sessionId: string): DriveUploadSession | null {
  pruneExpired();
  const cached = sessions.get(sessionId);
  if (cached) return cached;
  return hydrateDriveUploadSession(sessionId);
}

export function deleteDriveUploadSession(sessionId: string): void {
  sessions.delete(sessionId);
  removePersistedSessionFile(sessionId);
}

/**
 * Clears all in-memory resumable upload sessions and aborts their active
 * Google Drive upload URIs (invoked on SIGTERM/SIGINT graceful shutdown).
 */
export function abortAllDriveUploadSessions(): number {
  const active = Array.from(sessions.values());
  sessions.clear();
  for (const session of active) {
    removePersistedSessionFile(session.id);
    void abortDriveResumableUpload(session.uploadUri).catch(() => {});
  }
  return active.length;
}
