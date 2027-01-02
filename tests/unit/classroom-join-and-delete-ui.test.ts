import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

describe("Classroom Join, Teacher QR Modal & Delete Choice UI (#19 & #5)", () => {
  it("supports manual join code entry and lazy-loaded QR scanner on QrJoinLandingClient when !joinCode", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src/components/classrooms/QrJoinLandingClient.tsx"),
      "utf8",
    );
    expect(src).toContain('dynamic(');
    expect(src).toContain('import("./QrScannerModal")');
    expect(src).toContain("t.classrooms.joinWithCode");
    expect(src).toContain("t.classrooms.joinCodeInputLabel");
    expect(src).toContain("t.classrooms.joinCodePlaceholder");
    expect(src).toContain("t.classrooms.joinCodeSubmitBtn");
    expect(src).toContain("t.classrooms.joinScanQrBtn");
    expect(src).toContain("t.classrooms.joinHideScannerBtn");
    expect(src).toContain('enterKeyHint="go"');
    expect(src).toContain('className="vibe-input font-mono uppercase"');
    expect(src).toContain("/api/classrooms/join");
  });

  it("extends ClassroomQrModal with teacher 1-on-1 mode and adds sm QR Code button in ClassroomsClient", () => {
    const modalSrc = fs.readFileSync(
      path.join(ROOT, "src/components/classrooms/ClassroomQrModal.tsx"),
      "utf8",
    );
    expect(modalSrc).toContain('mode?: "classroom" | "teacher"');
    expect(modalSrc).toContain("entityName?: string");
    expect(modalSrc).toContain("t.classrooms.teacherQrModalTitle");
    expect(modalSrc).toContain("t.classrooms.teacherQrModalSub");
    expect(modalSrc).toContain("t.classrooms.teacherQrDownloadBtn");
    expect(modalSrc).toContain("teacher-${joinCode}-qr.png");
    expect(modalSrc).toContain('decoding="async"');

    const clientSrc = fs.readFileSync(
      path.join(ROOT, "src/components/classrooms/ClassroomsClient.tsx"),
      "utf8",
    );
    expect(clientSrc).toContain("t.classrooms.teacherQrBtn");
    expect(clientSrc).toContain('className="vibe-btn-primary vibe-btn-sm"');
    expect(clientSrc).toContain('mode="teacher"');
  });

  it("provides ClassroomDeleteModal with keep_private/delete choices and wires it in SettingsClient", () => {
    const modalSrc = fs.readFileSync(
      path.join(ROOT, "src/components/classrooms/ClassroomDeleteModal.tsx"),
      "utf8",
    );
    expect(modalSrc).toContain("export interface ClassroomResourceCounts");
    expect(modalSrc).toContain("export function ClassroomDeleteModal");
    expect(modalSrc).toContain("ModalDialog");
    expect(modalSrc).toContain('"keep_private"');
    expect(modalSrc).toContain('"delete"');
    expect(modalSrc).toContain("t.classrooms.deleteModalTitle");
    expect(modalSrc).toContain("t.classrooms.deleteKeepPrivateTitle");
    expect(modalSrc).toContain("t.classrooms.deletePurgeTitle");
    expect(modalSrc).toContain("t.classrooms.deleteResourceSummary");
    expect(modalSrc).toContain("t.classrooms.deleteModalLoadingCounts");
    expect(modalSrc).toContain("t.classrooms.deleteConfirmBtn");

    const settingsSrc = fs.readFileSync(
      path.join(ROOT, "src/components/classrooms/SettingsClient.tsx"),
      "utf8",
    );
    expect(settingsSrc).toContain("ClassroomDeleteModal");
    expect(settingsSrc).toContain("resourcePolicy");
    expect(settingsSrc).toContain("audienceExercises");
    expect(settingsSrc).toContain("audienceIeltsTests");
    expect(settingsSrc).not.toContain("ConfirmDialog");
  });
});
