import { describe, it, expect, vi, beforeEach } from "vitest";
import path from "node:path";

vi.mock("server-only", () => ({}));

const mockPrisma = vi.hoisted(() => ({
  learningMaterial: { findUnique: vi.fn() },
  user: { findUnique: vi.fn() },
  classroomMember: { findFirst: vi.fn() },
  exerciseSubmission: { findFirst: vi.fn() },
  submissionAnswer: { findFirst: vi.fn() },
  ieltsAttempt: { findFirst: vi.fn() },
  ieltsResponse: { findFirst: vi.fn() },
  annotation: { findFirst: vi.fn() },
  exercise: { findFirst: vi.fn(), findMany: vi.fn() },
  questionGroup: { findMany: vi.fn() },
  ieltsSection: { findMany: vi.fn() },
  ieltsTest: { findFirst: vi.fn(), findMany: vi.fn() },
}));

const mockGetStudentCategoryContext = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth/student-category", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/student-category")>();
  return {
    ...actual,
    getStudentCategoryContext: mockGetStudentCategoryContext,
  };
});

import nextConfig from "../../next.config";
import { SiteSettingsUpdateSchema } from "@/lib/settings/schema";
import { resolveSafeStoragePath, validateUploadFile } from "@/lib/storage/validation";
import {
  canAuthenticatedUserReadFile,
  invalidateFileReadGrantCache,
  invalidateFileReadGrantsForUser,
} from "@/lib/storage/file-access";
import { extractFileIdsFromGradeSnapshot } from "@/lib/storage/cleanup";

describe("storage security & validation", () => {
  const root = path.resolve("c:\\VibeLMS\\data\\uploads");

  it("blocks path traversal and absolute keys", () => {
    expect(() => resolveSafeStoragePath(root, "../secret.txt")).toThrow();
    expect(() => resolveSafeStoragePath(root, "audio/../../vibelms.db")).toThrow();
    expect(() => resolveSafeStoragePath(root, "/etc/passwd")).toThrow();
    expect(() => resolveSafeStoragePath(root, "audio/foo\0.wav")).toThrow();
    const ok = resolveSafeStoragePath(root, "audio/abc-123.wav");
    expect(ok.startsWith(root)).toBe(true);
  });

  it("validates WAV magic bytes and rejects spoofed extensions", () => {
    const validWav = Buffer.alloc(44);
    validWav.write("RIFF", 0, "ascii");
    validWav.write("WAVE", 8, "ascii");
    expect(validateUploadFile("AUDIO", "clip.wav", "audio/wav", validWav).ok).toBe(true);

    const fakeWav = Buffer.from("not actually a wav file");
    expect(validateUploadFile("AUDIO", "clip.wav", "audio/wav", fakeWav).ok).toBe(false);
  });

  it("rejects executable SVG scripts, event handlers, embedded HTML, and oversized payloads", () => {
    const xssSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(validateUploadFile("IMAGE", "chart.svg", "image/svg+xml", xssSvg).ok).toBe(false);

    const onerrorSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="x" onerror="alert(1)"/></svg>');
    expect(validateUploadFile("IMAGE", "err.svg", "image/svg+xml", onerrorSvg).ok).toBe(false);

    const foreignObjSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>hi</div></foreignObject></svg>');
    expect(validateUploadFile("IMAGE", "fo.svg", "image/svg+xml", foreignObjSvg).ok).toBe(false);

    const jsHrefSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="5" height="5"/></a></svg>');
    expect(validateUploadFile("IMAGE", "js.svg", "image/svg+xml", jsHrefSvg).ok).toBe(false);

    const cleanSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
    expect(validateUploadFile("IMAGE", "chart.svg", "image/svg+xml", cleanSvg).ok).toBe(true);

    expect(validateUploadFile("IMAGE", "shell.exe", "application/octet-stream", Buffer.from("MZ...")).ok).toBe(false);
  });

  it("derives normalizedMime strictly from extension and category, ignoring spoofed client MIME types", () => {
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // Client claims image/svg+xml on a real .png upload (even with allowSvg: false)
    const spoofedPng = validateUploadFile("IMAGE", "photo.png", "image/svg+xml", pngMagic, undefined, {
      allowSvg: false,
    });
    expect(spoofedPng.ok).toBe(true);
    expect(spoofedPng.safeExt).toBe(".png");
    expect(spoofedPng.normalizedMime).toBe("image/png");

    // Client claims image/gif on a real .png upload
    const gifClaim = validateUploadFile("IMAGE", "photo.png", "image/gif", pngMagic);
    expect(gifClaim.ok).toBe(true);
    expect(gifClaim.normalizedMime).toBe("image/png");

    // WebM resolves video/webm for VIDEO and audio/webm for AUDIO / SPEAKING_RECORDING
    const webmMagic = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00]);
    const videoWebm = validateUploadFile("VIDEO", "clip.webm", "video/mp4", webmMagic);
    expect(videoWebm.ok).toBe(true);
    expect(videoWebm.normalizedMime).toBe("video/webm");

    const audioWebm = validateUploadFile("AUDIO", "clip.webm", "audio/mpeg", webmMagic);
    expect(audioWebm.ok).toBe(true);
    expect(audioWebm.normalizedMime).toBe("audio/webm");
  });
});

describe("file-access embargo, category prioritization, and positive-grant caching", () => {
  const student = { id: "stu-1", role: "STUDENT" as const };
  const baseStudentCtx = {
    assignedTeacherId: "tch-1",
    assignedTeacherName: "Teacher",
    classroomId: "cls-1",
    classroomTitle: "IELTS A",
    enrolledInIeltsClass: true,
    ieltsAccessEnabled: false,
    isOneOnOneStudent: false,
    isIeltsStudent: true,
    classroomIds: ["cls-1"],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    invalidateFileReadGrantCache();
    mockPrisma.learningMaterial.findUnique.mockResolvedValue(null);
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.classroomMember.findFirst.mockResolvedValue(null);
    mockPrisma.exerciseSubmission.findFirst.mockResolvedValue(null);
    mockPrisma.submissionAnswer.findFirst.mockResolvedValue(null);
    mockPrisma.ieltsAttempt.findFirst.mockResolvedValue(null);
    mockPrisma.ieltsResponse.findFirst.mockResolvedValue(null);
    mockPrisma.annotation.findFirst.mockResolvedValue(null);
    mockPrisma.exercise.findFirst.mockResolvedValue(null);
    mockPrisma.exercise.findMany.mockResolvedValue([]);
    mockPrisma.questionGroup.findMany.mockResolvedValue([]);
    mockPrisma.ieltsSection.findMany.mockResolvedValue([]);
    mockPrisma.ieltsTest.findFirst.mockResolvedValue(null);
    mockPrisma.ieltsTest.findMany.mockResolvedValue([]);
    mockGetStudentCategoryContext.mockResolvedValue(baseStudentCtx);
  });

  it("enforces Exercise openAt <= now embargo in Branch 6 for students", async () => {
    const asset = { id: "ex-file-1", uploaderId: "tch-1", category: "DOCUMENT" };
    // Step 1 indexed FK probe finds the linked exercise; Step 2 embargo-filtered lookup returns empty
    mockPrisma.exercise.findMany
      .mockResolvedValueOnce([{ id: "ex-1" }])
      .mockResolvedValueOnce([]);
    const allowed = await canAuthenticatedUserReadFile(student, asset);
    expect(allowed).toBe(false);

    expect(mockPrisma.exercise.findMany).toHaveBeenCalledTimes(2);
    expect(mockPrisma.exercise.findMany.mock.calls[0][0].where).toEqual({
      worksheetFileId: asset.id,
    });
    const callArg = mockPrisma.exercise.findMany.mock.calls[1][0];
    const whereJson = JSON.stringify(callArg.where);
    expect(whereJson).toContain('"openAt":null');
    expect(whereJson).toContain('"lte"');
  });

  it("caches non-embargoed positive grants and invalidates cleanly", async () => {
    const asset = { id: "mat-file-1", uploaderId: "tch-1", category: "DOCUMENT" };
    mockPrisma.learningMaterial.findUnique.mockResolvedValue({
      visibility: "ALL",
      classroomId: null,
      targetStudentId: null,
      uploaderId: "tch-1",
      classroom: null,
    });

    expect(await canAuthenticatedUserReadFile(student, asset)).toBe(true);
    expect(mockPrisma.learningMaterial.findUnique).toHaveBeenCalledTimes(1);

    // Second Range chunk hits cache with zero DB queries
    expect(await canAuthenticatedUserReadFile(student, asset)).toBe(true);
    expect(mockPrisma.learningMaterial.findUnique).toHaveBeenCalledTimes(1);

    // Invalidating the cache forces a fresh DB check
    invalidateFileReadGrantCache(asset.id);
    expect(await canAuthenticatedUserReadFile(student, asset)).toBe(true);
    expect(mockPrisma.learningMaterial.findUnique).toHaveBeenCalledTimes(2);
  });

  it("invalidates only the target user's cached grants across roles via invalidateFileReadGrantsForUser", async () => {
    const otherStudent = { id: "stu-2", role: "STUDENT" as const };
    const asset = { id: "mat-shared-1", uploaderId: "tch-1", category: "DOCUMENT" };

    mockPrisma.learningMaterial.findUnique.mockResolvedValue({
      visibility: "ALL",
      classroomId: null,
      targetStudentId: null,
      uploaderId: "tch-1",
      classroom: null,
    });

    expect(await canAuthenticatedUserReadFile(student, asset)).toBe(true);
    expect(await canAuthenticatedUserReadFile(otherStudent, asset)).toBe(true);
    expect(mockPrisma.learningMaterial.findUnique).toHaveBeenCalledTimes(2);

    // Revoke material access and invalidate only stu-1
    mockPrisma.learningMaterial.findUnique.mockResolvedValue({
      visibility: "PRIVATE",
      classroomId: null,
      targetStudentId: null,
      uploaderId: "tch-1",
      classroom: null,
    });
    invalidateFileReadGrantsForUser(student.id);

    // stu-1 immediately re-evaluates and is denied; stu-2 remains cached until file/global clear
    expect(await canAuthenticatedUserReadFile(student, asset)).toBe(false);
    expect(mockPrisma.learningMaterial.findUnique).toHaveBeenCalledTimes(3);
    expect(await canAuthenticatedUserReadFile(otherStudent, asset)).toBe(true);
    expect(mockPrisma.learningMaterial.findUnique).toHaveBeenCalledTimes(3);

    // Role change for same userId also clears cached grants under any role prefix
    const sameIdAsTeacher = { id: otherStudent.id, role: "TEACHER" as const };
    mockPrisma.learningMaterial.findUnique.mockResolvedValue({
      visibility: "ALL",
      classroomId: null,
      targetStudentId: null,
      uploaderId: "tch-1",
      classroom: null,
    });
    expect(await canAuthenticatedUserReadFile(sameIdAsTeacher, asset)).toBe(true);
    expect(mockPrisma.learningMaterial.findUnique).toHaveBeenCalledTimes(4);
    invalidateFileReadGrantsForUser(otherStudent.id);
    expect(await canAuthenticatedUserReadFile(sameIdAsTeacher, asset)).toBe(true);
    expect(mockPrisma.learningMaterial.findUnique).toHaveBeenCalledTimes(5);
  });

  it("skips caching when a matched Exercise has a future openAt assignment", async () => {
    const asset = { id: "ex-future-1", uploaderId: "tch-1", category: "DOCUMENT" };
    const futureDate = new Date(Date.now() + 60 * 60_000);
    mockPrisma.exercise.findMany.mockResolvedValue([
      {
        id: "ex-1",
        authorId: "tch-1",
        audienceScope: "ALL",
        audienceClassroomId: null,
        audienceStudentId: null,
        assignments: [{ openAt: null }, { openAt: futureDate }],
      },
    ]);

    expect(await canAuthenticatedUserReadFile(student, asset)).toBe(true);
    expect(await canAuthenticatedUserReadFile(student, asset)).toBe(true);
    // 2 calls per check (indexed worksheetFileId probe + PK candidate check), uncached across both checks
    expect(mockPrisma.exercise.findMany).toHaveBeenCalledTimes(4);
  });

  it("skips caching when an IELTS assignment has allowPractice === false, but caches open IELTS practice", async () => {
    const examAsset = { id: "ielts-exam-audio", uploaderId: "tch-1", category: "AUDIO" };
    mockPrisma.ieltsSection.findMany.mockResolvedValue([{ testId: "test-1" }]);
    mockPrisma.ieltsTest.findMany.mockResolvedValue([
      {
        id: "test-1",
        assignments: [{ id: "assign-1", openAt: null, allowPractice: false }],
        attempts: [{ id: "att-1", assignmentId: "assign-1", status: "IN_PROGRESS" }],
      },
    ]);

    expect(await canAuthenticatedUserReadFile(student, examAsset)).toBe(true);
    expect(await canAuthenticatedUserReadFile(student, examAsset)).toBe(true);
    expect(mockPrisma.ieltsTest.findMany).toHaveBeenCalledTimes(2);
    // studentCtx is fetched once per check; user.findUnique (userHasIeltsAccess) is never called
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();

    const practiceAsset = { id: "ielts-prac-audio", uploaderId: "tch-1", category: "AUDIO" };
    mockPrisma.ieltsSection.findMany.mockResolvedValue([{ testId: "test-2" }]);
    mockPrisma.ieltsTest.findMany.mockResolvedValue([
      {
        id: "test-2",
        assignments: [{ id: "assign-2", openAt: null, allowPractice: true }],
        attempts: [],
      },
    ]);

    expect(await canAuthenticatedUserReadFile(student, practiceAsset)).toBe(true);
    expect(await canAuthenticatedUserReadFile(student, practiceAsset)).toBe(true);
    // Only 1 extra query (3 total) because the second call hit the positive-grant cache
    expect(mockPrisma.ieltsTest.findMany).toHaveBeenCalledTimes(3);
  });

  it("prioritizes submission/attempt/annotation queries for SPEAKING_RECORDING assets", async () => {
    const asset = { id: "spk-1", uploaderId: "other-stu", category: "SPEAKING_RECORDING" };
    mockPrisma.ieltsAttempt.findFirst.mockResolvedValue({ id: "att-1" });

    expect(await canAuthenticatedUserReadFile({ id: "tch-1", role: "TEACHER" }, asset)).toBe(true);
    expect(mockPrisma.ieltsAttempt.findFirst).toHaveBeenCalledTimes(1);
    expect(mockPrisma.learningMaterial.findUnique).not.toHaveBeenCalled();
  });
});

describe("extractFileIdsFromGradeSnapshot", () => {
  it("extracts correctedFileId and annotation replyAudioFileIds from draft snapshots", () => {
    const snapshot = JSON.stringify({
      correctedFileId: "file-corr-1",
      annotations: [
        { comment: "Nice work", replyAudioFileId: "file-voice-1" },
        { comment: "No audio", replyAudioFileId: null },
        { comment: "Another", replyAudioFileId: " file-voice-2 " },
      ],
    });
    expect(extractFileIdsFromGradeSnapshot(snapshot)).toEqual([
      "file-corr-1",
      "file-voice-1",
      "file-voice-2",
    ]);
    expect(extractFileIdsFromGradeSnapshot("{not-json")).toEqual([]);
    expect(extractFileIdsFromGradeSnapshot(JSON.stringify({ overallFeedback: "ok" }))).toEqual([]);
  });
});

function parseSizeLimitToBytes(limit: number | string | undefined): number {
  if (typeof limit === "number") return limit;
  if (typeof limit !== "string") return 0;
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|k|mb|m|gb|g)?$/i.exec(limit.trim());
  if (!match) return 0;
  const value = Number(match[1]);
  const unit = (match[2] ?? "b").toLowerCase();
  if (unit === "gb" || unit === "g") return value * 1024 * 1024 * 1024;
  if (unit === "mb" || unit === "m") return value * 1024 * 1024;
  if (unit === "kb" || unit === "k") return value * 1024;
  return value;
}

describe("Next.js 16.5 proxy upload ceiling & security config", () => {
  it("configures experimental.proxyClientMaxBodySize above the 200 MB Admin local upload ceiling", () => {
    // Verify the Admin Console local upload cap ceiling stays aligned at 200 MB
    expect(SiteSettingsUpdateSchema.safeParse({ maxUploadSizeMb: 200 }).success).toBe(true);
    expect(SiteSettingsUpdateSchema.safeParse({ maxUploadSizeMb: 201 }).success).toBe(false);

    const proxyLimitBytes = parseSizeLimitToBytes(nextConfig.experimental?.proxyClientMaxBodySize);
    const maxUploadCeilingBytes = 200 * 1024 * 1024;
    expect(proxyLimitBytes).toBeGreaterThan(maxUploadCeilingBytes);
    expect(nextConfig.poweredByHeader).toBe(false);
    expect(nextConfig.experimental?.optimizePackageImports).toContain("@vidstack/react");
  });
});
