import { describe, expect, it } from "vitest";
import {
  AVATAR_MAX_BYTES,
  canEditUserProfile,
  canManageStudentNotes,
  canModifyStudentNote,
  canViewUserProfile,
  isAllowedAvatarFile,
} from "../../src/lib/auth/profile-access";

describe("profile access control", () => {
  it("allows owner, admin, and the student's teacher to view", () => {
    expect(
      canViewUserProfile({
        viewerId: "s1",
        viewerRole: "STUDENT",
        targetUserId: "s1",
        teachesTargetStudent: false,
      }),
    ).toBe(true);

    expect(
      canViewUserProfile({
        viewerId: "a1",
        viewerRole: "ADMIN",
        targetUserId: "s1",
        teachesTargetStudent: false,
      }),
    ).toBe(true);

    expect(
      canViewUserProfile({
        viewerId: "t1",
        viewerRole: "TEACHER",
        targetUserId: "s1",
        teachesTargetStudent: true,
      }),
    ).toBe(true);
  });

  it("blocks other students and unrelated teachers", () => {
    expect(
      canViewUserProfile({
        viewerId: "s2",
        viewerRole: "STUDENT",
        targetUserId: "s1",
        teachesTargetStudent: false,
      }),
    ).toBe(false);

    expect(
      canViewUserProfile({
        viewerId: "t2",
        viewerRole: "TEACHER",
        targetUserId: "s1",
        teachesTargetStudent: false,
      }),
    ).toBe(false);
  });

  it("allows only the owner to edit their profile", () => {
    expect(canEditUserProfile("s1", "s1")).toBe(true);
    expect(canEditUserProfile("t1", "s1")).toBe(false);
    expect(canEditUserProfile("a1", "s1")).toBe(false);
  });
});

describe("avatar validation helpers", () => {
  it("caps avatar size at 2 MB and blocks SVG or non-image files", () => {
    expect(AVATAR_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(isAllowedAvatarFile("photo.png", "image/png")).toBe(true);
    expect(isAllowedAvatarFile("portrait.jpg", "image/jpeg")).toBe(true);
    expect(isAllowedAvatarFile("pic.webp", "image/webp")).toBe(true);
    expect(isAllowedAvatarFile("anim.gif", "image/gif")).toBe(true);
    expect(isAllowedAvatarFile("vector.svg", "image/svg+xml")).toBe(false);
    expect(isAllowedAvatarFile("doc.pdf", "application/pdf")).toBe(false);
  });
});

describe("teacher notes access control", () => {
  it("allows only admins and the student's teachers to view/create student notes", () => {
    expect(
      canManageStudentNotes({
        viewerRole: "ADMIN",
        targetRole: "STUDENT",
        teachesTargetStudent: false,
      }),
    ).toBe(true);

    expect(
      canManageStudentNotes({
        viewerRole: "TEACHER",
        targetRole: "STUDENT",
        teachesTargetStudent: true,
      }),
    ).toBe(true);

    expect(
      canManageStudentNotes({
        viewerRole: "TEACHER",
        targetRole: "STUDENT",
        teachesTargetStudent: false,
      }),
    ).toBe(false);

    expect(
      canManageStudentNotes({
        viewerRole: "STUDENT",
        targetRole: "STUDENT",
        teachesTargetStudent: false,
      }),
    ).toBe(false);

    expect(
      canManageStudentNotes({
        viewerRole: "ADMIN",
        targetRole: "TEACHER",
        teachesTargetStudent: false,
      }),
    ).toBe(false);
  });

  it("allows note modification only by the authoring teacher or an admin", () => {
    expect(
      canModifyStudentNote({
        viewerId: "t1",
        viewerRole: "TEACHER",
        noteAuthorId: "t1",
        teachesTargetStudent: true,
      }),
    ).toBe(true);

    expect(
      canModifyStudentNote({
        viewerId: "t2",
        viewerRole: "TEACHER",
        noteAuthorId: "t1",
        teachesTargetStudent: true,
      }),
    ).toBe(false);

    expect(
      canModifyStudentNote({
        viewerId: "t1",
        viewerRole: "TEACHER",
        noteAuthorId: "t1",
        teachesTargetStudent: false,
      }),
    ).toBe(false);

    expect(
      canModifyStudentNote({
        viewerId: "a1",
        viewerRole: "ADMIN",
        noteAuthorId: "t1",
        teachesTargetStudent: false,
      }),
    ).toBe(true);

    expect(
      canModifyStudentNote({
        viewerId: "s1",
        viewerRole: "STUDENT",
        noteAuthorId: "s1",
        teachesTargetStudent: false,
      }),
    ).toBe(false);

    // Preserved notes whose author was deleted (noteAuthorId === null)
    expect(
      canModifyStudentNote({
        viewerId: "a1",
        viewerRole: "ADMIN",
        noteAuthorId: null,
        teachesTargetStudent: false,
      }),
    ).toBe(true);

    expect(
      canModifyStudentNote({
        viewerId: "t1",
        viewerRole: "TEACHER",
        noteAuthorId: null,
        teachesTargetStudent: true,
      }),
    ).toBe(false);

    expect(
      canModifyStudentNote({
        viewerId: "s1",
        viewerRole: "STUDENT",
        noteAuthorId: null,
        teachesTargetStudent: false,
      }),
    ).toBe(false);
  });
});
