import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockRequireUserApi = vi.fn();
const mockRequireRoleApi = vi.fn();
vi.mock("@/lib/auth/guards", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/guards")>("@/lib/auth/guards");
  return {
    ...actual,
    requireUserApi: (...args: unknown[]) => mockRequireUserApi(...args),
    requireRoleApi: (...args: unknown[]) => mockRequireRoleApi(...args),
  };
});

const mockGetSiteSettings = vi.fn();
vi.mock("@/lib/settings/site-settings", () => ({
  getSiteSettings: (...args: unknown[]) => mockGetSiteSettings(...args),
}));

const mockMaybeAutoEnqueue = vi.fn();
vi.mock("@/lib/asr/phonon-pool", () => ({
  maybeAutoEnqueueFileTranscription: (...args: unknown[]) => mockMaybeAutoEnqueue(...args),
}));

const mockTransaction = vi.fn();
const mockFileAssetCreate = vi.fn();
vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: (...args: unknown[]) => mockTransaction(...args),
    fileAsset: {
      create: (...args: unknown[]) => mockFileAssetCreate(...args),
    },
  },
}));

const mockResolveAudienceTarget = vi.fn();
vi.mock("@/lib/auth/audience", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/audience")>("@/lib/auth/audience");
  return {
    ...actual,
    resolveAudienceTarget: (...args: unknown[]) => mockResolveAudienceTarget(...args),
  };
});

const mockUploadDriveChunkWithRetry = vi.fn();
vi.mock("@/lib/storage/gdrive", async () => {
  const actual = await vi.importActual<typeof import("@/lib/storage/gdrive")>("@/lib/storage/gdrive");
  return {
    ...actual,
    uploadDriveChunkWithRetry: (...args: unknown[]) => mockUploadDriveChunkWithRetry(...args),
    abortDriveResumableUpload: vi.fn().mockResolvedValue(undefined),
    deleteDriveFile: vi.fn().mockResolvedValue(undefined),
  };
});

import { POST as materialsPost } from "@/app/api/materials/route";
import { POST as filesUploadPost } from "@/app/api/files/upload/route";
import { PUT as driveChunkPut } from "@/app/api/files/drive-upload/[sessionId]/route";
import {
  createDriveUploadSession,
  deleteDriveUploadSession,
  getDriveUploadSession,
} from "@/lib/storage/drive-upload-sessions";
import { resetRateLimitBuckets } from "@/lib/security/rate-limit";

function buildMultipartRequest(
  url: string,
  boundary: string,
  parts: Array<{ name: string; filename?: string; contentType?: string; data: Buffer | string }>,
): Request {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    let header = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`;
    if (part.filename !== undefined) {
      header += `; filename="${part.filename}"`;
    }
    header += "\r\n";
    if (part.contentType) {
      header += `Content-Type: ${part.contentType}\r\n`;
    }
    header += "\r\n";
    chunks.push(Buffer.from(header, "utf8"));
    chunks.push(typeof part.data === "string" ? Buffer.from(part.data, "utf8") : part.data);
    chunks.push(Buffer.from("\r\n", "utf8"));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, "utf8"));

  return new Request(url, {
    method: "POST",
    headers: {
      origin: "https://lms.school.edu",
      "sec-fetch-site": "same-origin",
      "content-type": `multipart/form-data; boundary=${boundary}`,
    },
    body: Buffer.concat(chunks),
  });
}

const FAKE_MP3 = Buffer.concat([Buffer.from("ID3\x03\x00"), Buffer.alloc(64, 0xaa)]);
const FAKE_MP4 = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]),
  Buffer.alloc(64, 0x11),
]);
const FAKE_WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64, 0x22)]);
const FAKE_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "utf8");

describe("Auto-transcribe on audio/video upload (default on with opt-out)", () => {
  let tmpRoot = "";
  const prevUploadDir = process.env.UPLOAD_DIR;

  beforeAll(async () => {
    tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-auto-asr-"));
    process.env.UPLOAD_DIR = tmpRoot;
  });

  afterAll(async () => {
    if (prevUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = prevUploadDir;
    await fsp.rm(tmpRoot, { recursive: true, force: true });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitBuckets();
    mockRequireUserApi.mockResolvedValue({
      id: "teacher-1",
      role: "TEACHER",
      name: "Teacher One",
    });
    mockRequireRoleApi.mockResolvedValue({
      id: "teacher-1",
      role: "TEACHER",
      name: "Teacher One",
    });
    mockGetSiteSettings.mockResolvedValue({
      maxUploadSizeMb: 30,
      enableAudioTranscription: true,
    });
    mockResolveAudienceTarget.mockResolvedValue({
      audienceScope: "ALL",
      classroomId: null,
      studentId: null,
    });
    mockMaybeAutoEnqueue.mockImplementation(
      async (_fileId: string, opts: { autoTranscribe: boolean; transcriptionEnabled: boolean }) =>
        Boolean(opts.autoTranscribe && opts.transcriptionEnabled),
    );
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        fileAsset: {
          create: vi.fn().mockResolvedValue({
            id: "asset-mat-1",
            originalName: "lecture.mp3",
            mimeType: "audio/mpeg",
            sizeBytes: FAKE_MP3.length,
          }),
        },
        learningMaterial: {
          create: vi.fn().mockResolvedValue({
            id: "mat-1",
            title: "Lecture 1",
            description: "",
            topicTag: "General",
            kind: "AUDIO",
            visibility: "ALL",
            classroomId: null,
            classroom: null,
            targetStudentId: null,
            targetStudent: null,
            uploader: { id: "teacher-1", name: "Teacher One" },
            createdAt: new Date("2027-01-02T00:00:00.000Z"),
          }),
        },
      }),
    );
    mockFileAssetCreate.mockImplementation(async ({ data }: { data: { category: string; originalName: string; mimeType: string; sizeBytes: number } }) => ({
      id: "asset-file-1",
      category: data.category,
      originalName: data.originalName,
      mimeType: data.mimeType,
      sizeBytes: data.sizeBytes,
      durationSec: null,
      createdAt: new Date("2027-01-02T00:00:00.000Z"),
    }));
  });

  describe("POST /api/materials", () => {
    it("auto-enqueues transcription by default when uploading audio or video", async () => {
      const req = buildMultipartRequest("https://lms.school.edu/api/materials", "----MatAudioDefault", [
        { name: "title", data: "Listening Unit 1" },
        { name: "file", filename: "lecture.mp3", contentType: "audio/mpeg", data: FAKE_MP3 },
      ]);

      const res = await materialsPost(req);
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.transcriptQueued).toBe(true);
      expect(mockMaybeAutoEnqueue).toHaveBeenCalledTimes(1);
      expect(mockMaybeAutoEnqueue).toHaveBeenCalledWith("asset-mat-1", {
        category: "AUDIO",
        autoTranscribe: true,
        transcriptionEnabled: true,
      });
    });

    it("respects explicit autoTranscribe=false opt-out on material upload", async () => {
      const req = buildMultipartRequest("https://lms.school.edu/api/materials", "----MatVideoOptOut", [
        { name: "title", data: "Silent Demo" },
        { name: "autoTranscribe", data: "false" },
        { name: "file", filename: "demo.mp4", contentType: "video/mp4", data: FAKE_MP4 },
      ]);

      const res = await materialsPost(req);
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.transcriptQueued).toBe(false);
      expect(mockMaybeAutoEnqueue).toHaveBeenCalledWith("asset-mat-1", {
        category: "VIDEO",
        autoTranscribe: false,
        transcriptionEnabled: true,
      });
    });

    it("does not enqueue transcription for non-media documents or when site transcription is disabled", async () => {
      const docReq = buildMultipartRequest("https://lms.school.edu/api/materials", "----MatDoc", [
        { name: "title", data: "Handout" },
        { name: "file", filename: "notes.pdf", contentType: "application/pdf", data: FAKE_PDF },
      ]);
      const docRes = await materialsPost(docReq);
      expect(docRes.status).toBe(201);
      expect((await docRes.json()).transcriptQueued).toBe(false);
      expect(mockMaybeAutoEnqueue).not.toHaveBeenCalled();

      mockGetSiteSettings.mockResolvedValueOnce({
        maxUploadSizeMb: 30,
        enableAudioTranscription: false,
      });
      const disabledReq = buildMultipartRequest("https://lms.school.edu/api/materials", "----MatDisabled", [
        { name: "title", data: "Podcast" },
        { name: "file", filename: "ep1.mp3", contentType: "audio/mpeg", data: FAKE_MP3 },
      ]);
      const disabledRes = await materialsPost(disabledReq);
      expect(disabledRes.status).toBe(201);
      expect((await disabledRes.json()).transcriptQueued).toBe(false);
      expect(mockMaybeAutoEnqueue).toHaveBeenCalledWith("asset-mat-1", {
        category: "AUDIO",
        autoTranscribe: true,
        transcriptionEnabled: false,
      });
    });
  });

  describe("POST /api/files/upload", () => {
    it("auto-enqueues teacher AUDIO uploads by default and honors autoTranscribe=false", async () => {
      const defaultReq = buildMultipartRequest("https://lms.school.edu/api/files/upload", "----FileAudioDefault", [
        { name: "category", data: "AUDIO" },
        { name: "file", filename: "part1.mp3", contentType: "audio/mpeg", data: FAKE_MP3 },
      ]);
      const res1 = await filesUploadPost(defaultReq);
      expect(res1.status).toBe(201);
      expect((await res1.json()).transcriptQueued).toBe(true);
      expect(mockMaybeAutoEnqueue).toHaveBeenCalledWith("asset-file-1", {
        category: "AUDIO",
        autoTranscribe: true,
        transcriptionEnabled: true,
      });

      mockMaybeAutoEnqueue.mockClear();
      const optOutReq = buildMultipartRequest("https://lms.school.edu/api/files/upload", "----FileAudioOptOut", [
        { name: "category", data: "AUDIO" },
        { name: "autoTranscribe", data: "false" },
        { name: "file", filename: "teacher-reply.webm", contentType: "audio/webm", data: FAKE_WEBM },
      ]);
      const res2 = await filesUploadPost(optOutReq);
      expect(res2.status).toBe(201);
      expect((await res2.json()).transcriptQueued).toBe(false);
      expect(mockMaybeAutoEnqueue).toHaveBeenCalledWith("asset-file-1", {
        category: "AUDIO",
        autoTranscribe: false,
        transcriptionEnabled: true,
      });
    });

    it("never auto-transcribes student SPEAKING_RECORDING uploads", async () => {
      mockRequireUserApi.mockResolvedValueOnce({
        id: "student-1",
        role: "STUDENT",
        name: "Student One",
      });
      const req = buildMultipartRequest("https://lms.school.edu/api/files/upload", "----StudentSpeaking", [
        { name: "category", data: "SPEAKING_RECORDING" },
        { name: "file", filename: "answer.webm", contentType: "audio/webm", data: FAKE_WEBM },
      ]);
      const res = await filesUploadPost(req);
      expect(res.status).toBe(201);
      expect((await res.json()).transcriptQueued).toBe(false);
      expect(mockMaybeAutoEnqueue).not.toHaveBeenCalled();
    });
  });

  describe("Google Drive chunked upload autoTranscribe persistence & finalization", () => {
    it("persists autoTranscribe=false across disk hydration and skips transcription on finalize", async () => {
      const session = createDriveUploadSession({
        userId: "teacher-1",
        category: "VIDEO",
        originalName: "silent-clip.mp4",
        safeExt: ".mp4",
        mimeType: "video/mp4",
        sizeBytes: FAKE_MP4.length,
        folderId: "vid-folder",
        uploadUri: "https://upload.invalid/optout-1",
        expectedHeaderBytes: FAKE_MP4,
        materialMeta: null,
        autoTranscribe: false,
      });

      const g = globalThis as unknown as { __vibeDriveUploadSessions?: Map<string, unknown> };
      g.__vibeDriveUploadSessions?.clear();

      const hydrated = getDriveUploadSession(session.id);
      expect(hydrated?.autoTranscribe).toBe(false);

      mockUploadDriveChunkWithRetry.mockResolvedValueOnce({
        done: true,
        file: { id: "gd-file-optout", sha256Checksum: "abc123" },
      });

      const res = await driveChunkPut(
        new Request(`https://lms.school.edu/api/files/drive-upload/${session.id}`, {
          method: "PUT",
          headers: {
            origin: "https://lms.school.edu",
            "sec-fetch-site": "same-origin",
            "x-chunk-start": "0",
            "x-chunk-end": String(FAKE_MP4.length - 1),
          },
          body: FAKE_MP4,
        }),
        { params: Promise.resolve({ sessionId: session.id }) },
      );

      expect(res.status).toBe(201);
      expect((await res.json()).transcriptQueued).toBe(false);
      expect(mockMaybeAutoEnqueue).not.toHaveBeenCalled();
      deleteDriveUploadSession(session.id);
    });

    it("defaults autoTranscribe to true and enqueues transcription when a Drive VIDEO finishes", async () => {
      const session = createDriveUploadSession({
        userId: "teacher-1",
        category: "VIDEO",
        originalName: "bbc-lesson.mp4",
        safeExt: ".mp4",
        mimeType: "video/mp4",
        sizeBytes: FAKE_MP4.length,
        folderId: "vid-folder",
        uploadUri: "https://upload.invalid/default-1",
        expectedHeaderBytes: FAKE_MP4,
        materialMeta: {
          title: "BBC Lesson",
          description: "",
          topicTag: "Listening",
          visibility: "ALL",
          classroomId: null,
          targetStudentId: null,
        },
      });
      expect(session.autoTranscribe).toBe(true);

      mockUploadDriveChunkWithRetry.mockResolvedValueOnce({
        done: true,
        file: { id: "gd-file-default", sha256Checksum: "def456" },
      });

      const res = await driveChunkPut(
        new Request(`https://lms.school.edu/api/files/drive-upload/${session.id}`, {
          method: "PUT",
          headers: {
            origin: "https://lms.school.edu",
            "sec-fetch-site": "same-origin",
            "x-chunk-start": "0",
            "x-chunk-end": String(FAKE_MP4.length - 1),
          },
          body: FAKE_MP4,
        }),
        { params: Promise.resolve({ sessionId: session.id }) },
      );

      expect(res.status).toBe(201);
      expect((await res.json()).transcriptQueued).toBe(true);
      expect(mockMaybeAutoEnqueue).toHaveBeenCalledWith("asset-mat-1", {
        category: "VIDEO",
        autoTranscribe: true,
        transcriptionEnabled: true,
      });
      deleteDriveUploadSession(session.id);
    });
  });
});
