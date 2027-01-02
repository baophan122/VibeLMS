import path from "node:path";

export const AVATAR_MAX_MB = 2;
export const AVATAR_MAX_BYTES = AVATAR_MAX_MB * 1024 * 1024;
export const BIO_MAX_LENGTH = 300;
export const STUDENT_NOTE_MAX_LENGTH = 2000;
export const AVATAR_ACCEPT_ATTR = "image/png,image/jpeg,image/webp,image/gif";

const ALLOWED_AVATAR_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const ALLOWED_AVATAR_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export interface ProfileAccessContext {
  viewerId: string;
  viewerRole: "ADMIN" | "TEACHER" | "STUDENT";
  targetUserId: string;
  teachesTargetStudent: boolean;
}

/**
 * Pure access matrix for user profiles and avatars:
 * - Profile owner: read + edit
 * - Admin: read (supervision)
 * - Teacher: read ONLY if they teach a classroom containing the student
 * - Other students / unrelated teachers: denied
 */
export function canViewUserProfile(ctx: ProfileAccessContext): boolean {
  if (ctx.viewerId === ctx.targetUserId) return true;
  if (ctx.viewerRole === "ADMIN") return true;
  if (ctx.viewerRole === "TEACHER" && ctx.teachesTargetStudent) return true;
  return false;
}

export function canEditUserProfile(viewerId: string, targetUserId: string): boolean {
  return viewerId === targetUserId;
}

export interface StudentNoteAccessContext {
  viewerRole: "ADMIN" | "TEACHER" | "STUDENT";
  targetRole: string;
  teachesTargetStudent: boolean;
}

/**
 * Private teacher notes about a student:
 * - Visible & writable ONLY for ADMIN or a TEACHER who teaches the student
 * - NEVER accessible to students (including the student themselves)
 * - Only applies to STUDENT profiles
 */
export function canManageStudentNotes(ctx: StudentNoteAccessContext): boolean {
  if (ctx.targetRole !== "STUDENT") return false;
  if (ctx.viewerRole === "ADMIN") return true;
  if (ctx.viewerRole === "TEACHER" && ctx.teachesTargetStudent) return true;
  return false;
}

export function canModifyStudentNote(ctx: {
  viewerId: string;
  viewerRole: "ADMIN" | "TEACHER" | "STUDENT";
  noteAuthorId: string | null;
  teachesTargetStudent: boolean;
}): boolean {
  if (ctx.viewerRole === "ADMIN") return true;
  if (
    ctx.viewerRole === "TEACHER" &&
    ctx.teachesTargetStudent &&
    Boolean(ctx.noteAuthorId) &&
    ctx.viewerId === ctx.noteAuthorId
  ) {
    return true;
  }
  return false;
}

export function isAllowedAvatarFile(fileName: string, mimeType?: string): boolean {
  const ext = path.extname(fileName || "").toLowerCase();
  if (!ALLOWED_AVATAR_EXTS.has(ext)) return false;
  const baseMime = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (baseMime && baseMime !== "application/octet-stream" && !ALLOWED_AVATAR_MIMES.has(baseMime)) {
    return false;
  }
  return true;
}
