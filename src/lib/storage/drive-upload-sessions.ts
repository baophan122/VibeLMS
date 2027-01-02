import crypto from "node:crypto";
import { abortDriveResumableUpload } from "./gdrive";
import type { FileCategory } from "./types";

// 8 MiB — exact multiple of Google Drive's required 256 KiB chunk granularity,
// and comfortably below Cloudflare's 100 MB request cap.
export const DRIVE_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
export const DRIVE_UPLOAD_GRANULARITY_BYTES = 256 * 1024;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_ACTIVE_SESSIONS_PER_USER = 5;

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
  hash: crypto.Hash;
  materialMeta: DriveUploadMaterialMeta | null;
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

function pruneExpired(): void {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (session.expiresAt <= now) {
      sessions.delete(id);
      void abortDriveResumableUpload(session.uploadUri);
    }
  }
}

export function createDriveUploadSession(
  input: Omit<
    DriveUploadSession,
    "id" | "bytesUploaded" | "inFlight" | "hash" | "createdAt" | "lastActivityAt" | "expiresAt"
  >,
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
      void abortDriveResumableUpload(evictable.uploadUri);
    } else {
      throw new Error("Too many concurrent cloud uploads. Please wait for an active upload to finish.");
    }
  }
  const now = Date.now();
  const session: DriveUploadSession = {
    ...input,
    id: crypto.randomUUID(),
    bytesUploaded: 0,
    inFlight: false,
    hash: crypto.createHash("sha256"),
    createdAt: now,
    lastActivityAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(session.id, session);
  return session;
}

export function getDriveUploadSession(sessionId: string): DriveUploadSession | null {
  pruneExpired();
  return sessions.get(sessionId) ?? null;
}

export function deleteDriveUploadSession(sessionId: string): void {
  sessions.delete(sessionId);
}

/**
 * Clears all in-memory resumable upload sessions and aborts their active
 * Google Drive upload URIs (invoked on SIGTERM/SIGINT graceful shutdown).
 */
export function abortAllDriveUploadSessions(): number {
  const active = Array.from(sessions.values());
  sessions.clear();
  for (const session of active) {
    void abortDriveResumableUpload(session.uploadUri).catch(() => {});
  }
  return active.length;
}
