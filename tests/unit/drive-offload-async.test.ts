import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import * as guards from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/security/secret-box";
import { invalidateDriveTokenCache } from "@/lib/storage/gdrive";
import { invalidateDriveSecretConfigCache } from "@/lib/storage/gdrive-config";
import {
  getActiveOffloadPromise,
  getAdminStorageSnapshot,
  getDriveOffloadJobStatus,
  invalidateAdminDiskUsageCache,
  measureDirectoryUsage,
  offloadLargeLocalFilesToDrive,
} from "@/lib/admin/storage-ops";
import { GET as getAdminStorage } from "@/app/api/admin/storage/route";
import { POST as postAdminStorageAction } from "@/app/api/admin/storage/actions/route";

describe("Async Drive offload background job & monitoring (#25)", () => {
  const originalUploadDir = process.env.UPLOAD_DIR;
  const originalFetch = globalThis.fetch;
  let tmpUploadDir = "";

  beforeEach(async () => {
    tmpUploadDir = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-offload-"));
    process.env.UPLOAD_DIR = tmpUploadDir;
    invalidateAdminDiskUsageCache();
    invalidateDriveTokenCache();
    invalidateDriveSecretConfigCache();
  });

  afterEach(async () => {
    const active = getActiveOffloadPromise();
    if (active) {
      await active.catch(() => {});
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
    globalThis.fetch = originalFetch;
    invalidateAdminDiskUsageCache();
    invalidateDriveTokenCache();
    invalidateDriveSecretConfigCache();
    if (originalUploadDir === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = originalUploadDir;
    }
    await fsp.rm(tmpUploadDir, { recursive: true, force: true });
  });

  it("excludes .drive-sessions metadata files from uploads directory usage", async () => {
    await fsp.mkdir(path.join(tmpUploadDir, "videos"), { recursive: true });
    await fsp.mkdir(path.join(tmpUploadDir, ".drive-sessions"), { recursive: true });
    await fsp.writeFile(path.join(tmpUploadDir, "videos", "lesson.mp4"), Buffer.alloc(4096, 1));
    await fsp.writeFile(
      path.join(tmpUploadDir, ".drive-sessions", "sess-1.json"),
      Buffer.alloc(1024, 2),
    );

    const excluded = await measureDirectoryUsage(
      tmpUploadDir,
      new Set(["previews", ".previews", "tts", "tts-cache", ".drive-sessions"]),
    );
    expect(excluded).toEqual({ bytes: 4096, files: 1 });
  });

  it("starts offloadLargeLocalFilesToDrive immediately with running status and finishes asynchronously with chunk retry & offset reconciliation", async () => {
    vi.spyOn(prisma.siteSetting, "findUnique").mockResolvedValue({
      driveEnabled: true,
      driveClientId: "client-offload",
      driveClientSecretEnc: encryptSecret("secret-offload"),
      driveRefreshTokenEnc: encryptSecret("refresh-offload"),
      driveAccountEmail: "admin@example.com",
      driveVideosFolderId: "vid_folder_1234567890",
      driveDocumentsFolderId: "doc_folder_1234567890",
      driveThresholdMb: 1,
      driveMaxUploadSizeMb: 300,
    } as never);

    const relKey = "videos/large-lesson.mp4";
    const absFile = path.join(tmpUploadDir, "videos", "large-lesson.mp4");
    await fsp.mkdir(path.dirname(absFile), { recursive: true });
    const fileSize = 2 * 1024 * 1024;
    await fsp.writeFile(absFile, Buffer.alloc(fileSize, 0x55));

    vi.spyOn(prisma.fileAsset, "findMany").mockResolvedValue([
      {
        id: "asset-local-1",
        originalName: "large-lesson.mp4",
        category: "VIDEO",
        storageKey: relKey,
        mimeType: "video/mp4",
        sizeBytes: fileSize,
      },
    ] as never);

    const updateSpy = vi.spyOn(prisma.fileAsset, "update").mockResolvedValue({} as never);
    const countSpy = vi.spyOn(prisma.fileAsset, "count").mockResolvedValue(0);

    let chunkPutAttempts = 0;
    const sentContentRanges: string[] = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "tok-offload", expires_in: 3600 }), {
          status: 200,
        });
      }
      if (url.includes("uploadType=resumable")) {
        return new Response(null, {
          status: 200,
          headers: { Location: "https://upload.invalid/offload-1" },
        });
      }
      if (url === "https://upload.invalid/offload-1") {
        const headers = new Headers(init?.headers);
        const contentRange = headers.get("content-range") ?? "";
        if (contentRange === `bytes */${fileSize}`) {
          return new Response(null, {
            status: 308,
            headers: { Range: "bytes=0-524287" },
          });
        }
        sentContentRanges.push(contentRange);
        chunkPutAttempts += 1;
        if (chunkPutAttempts === 1) {
          return new Response("gateway timeout", { status: 504 });
        }
        return new Response(
          JSON.stringify({
            id: "gdrive-offloaded-99",
            size: String(fileSize),
            mimeType: "video/mp4",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const launch = await offloadLargeLocalFilesToDrive(5);
    expect(launch.started).toBe(true);
    expect(launch.job.status).toBe("running");
    expect(launch.job.totalFiles).toBe(1);
    expect(launch.job.currentFileName).toBe("large-lesson.mp4");

    const promise = getActiveOffloadPromise();
    expect(promise).not.toBeNull();
    await promise;

    const finalJob = getDriveOffloadJobStatus();
    expect(finalJob.status).toBe("completed");
    expect(finalJob.processedFiles).toBe(1);
    expect(finalJob.migrated).toBe(1);
    expect(finalJob.failed).toBe(0);
    expect(finalJob.freedBytes).toBe(fileSize);
    expect(finalJob.remaining).toBe(0);
    expect(sentContentRanges).toEqual([
      `bytes 0-${fileSize - 1}/${fileSize}`,
      `bytes 524288-${fileSize - 1}/${fileSize}`,
    ]);
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: "asset-local-1" },
      data: {
        storageProvider: "GDRIVE",
        storageKey: "gdrive:gdrive-offloaded-99",
        sizeBytes: fileSize,
      },
    });
    expect(countSpy).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(absFile)).toBe(false);
  });

  it("returns 202 from POST /api/admin/storage/actions when started and exposes offloadJob in GET ?jobsOnly=1", async () => {
    vi.spyOn(guards, "requireRoleApi").mockResolvedValue({
      id: "admin-1",
      role: "ADMIN",
      email: "admin@example.com",
      name: "Admin",
    } as never);
    vi.spyOn(prisma.auditLog, "create").mockResolvedValue({} as never);
    vi.spyOn(prisma.siteSetting, "findUnique").mockResolvedValue({
      driveEnabled: true,
      driveClientId: "client-offload",
      driveClientSecretEnc: encryptSecret("secret-offload"),
      driveRefreshTokenEnc: encryptSecret("refresh-offload"),
      driveAccountEmail: "admin@example.com",
      driveVideosFolderId: "vid_folder_1234567890",
      driveDocumentsFolderId: "doc_folder_1234567890",
      driveThresholdMb: 1,
      driveMaxUploadSizeMb: 300,
    } as never);

    vi.spyOn(prisma.fileAsset, "groupBy").mockResolvedValue([] as never);
    vi.spyOn(prisma.fileAsset, "aggregate").mockResolvedValue({
      _count: { _all: 0 },
      _sum: { sizeBytes: 0 },
    } as never);
    vi.spyOn(prisma.audioTranscript, "groupBy").mockResolvedValue([] as never);
    vi.spyOn(prisma.audioTranscript, "findMany").mockResolvedValue([] as never);

    // 0 eligible files -> 200 started: false
    vi.spyOn(prisma.fileAsset, "findMany").mockResolvedValueOnce([] as never);
    const emptyRes = await postAdminStorageAction(
      new Request("http://localhost:3000/api/admin/storage/actions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "offload_to_drive", maxFiles: 5 }),
      }),
    );
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toMatchObject({ ok: true, started: false });

    // 1 eligible file -> 202 started: true
    const absFile = path.join(tmpUploadDir, "documents", "pack.pdf");
    await fsp.mkdir(path.dirname(absFile), { recursive: true });
    await fsp.writeFile(absFile, Buffer.alloc(1024 * 1024 + 512, 0x25));

    vi.spyOn(prisma.fileAsset, "findMany").mockResolvedValueOnce([
      {
        id: "asset-doc-1",
        originalName: "pack.pdf",
        category: "DOCUMENT",
        storageKey: "documents/pack.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024 * 1024 + 512,
      },
    ] as never);
    vi.spyOn(prisma.fileAsset, "update").mockResolvedValue({} as never);
    vi.spyOn(prisma.fileAsset, "count").mockResolvedValue(0);

    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "tok-2", expires_in: 3600 }), {
          status: 200,
        });
      }
      if (url.includes("uploadType=resumable")) {
        return new Response(null, {
          status: 200,
          headers: { Location: "https://upload.invalid/offload-2" },
        });
      }
      return new Response(
        JSON.stringify({
          id: "gdrive-doc-2",
          size: String(1024 * 1024 + 512),
          mimeType: "application/pdf",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const actionRes = await postAdminStorageAction(
      new Request("http://localhost:3000/api/admin/storage/actions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "offload_to_drive", maxFiles: 5 }),
      }),
    );
    expect(actionRes.status).toBe(202);
    const actionBody = await actionRes.json();
    expect(actionBody).toMatchObject({
      ok: true,
      started: true,
      job: { status: "running", totalFiles: 1 },
    });

    await getActiveOffloadPromise();

    const jobsRes = await getAdminStorage(
      new Request("http://localhost:3000/api/admin/storage?jobsOnly=1"),
    );
    expect(jobsRes.status).toBe(200);
    const jobsBody = await jobsRes.json();
    expect(jobsBody.offloadJob).toMatchObject({
      status: "completed",
      migrated: 1,
      failed: 0,
    });

    const fullSnap = await getAdminStorageSnapshot();
    expect(fullSnap.offloadJob.status).toBe("completed");
  });

  it("prevents concurrent double-trigger TOCTOU race and rejects the second call with 409", async () => {
    vi.spyOn(prisma.siteSetting, "findUnique").mockImplementation(
      (async () => {
        await new Promise((r) => setTimeout(r, 10));
        return {
          driveEnabled: true,
          driveClientId: "client-race",
          driveClientSecretEnc: encryptSecret("secret-race"),
          driveRefreshTokenEnc: encryptSecret("refresh-race"),
          driveAccountEmail: "admin@example.com",
          driveVideosFolderId: "vid_folder_1234567890",
          driveDocumentsFolderId: "doc_folder_1234567890",
          driveThresholdMb: 1,
          driveMaxUploadSizeMb: 300,
        };
      }) as never,
    );

    const absFile = path.join(tmpUploadDir, "videos", "race.mp4");
    await fsp.mkdir(path.dirname(absFile), { recursive: true });
    await fsp.writeFile(absFile, Buffer.alloc(1024 * 1024 + 256, 0x11));

    vi.spyOn(prisma.fileAsset, "findMany").mockResolvedValue([
      {
        id: "asset-race-1",
        originalName: "race.mp4",
        category: "VIDEO",
        storageKey: "videos/race.mp4",
        mimeType: "video/mp4",
        sizeBytes: 1024 * 1024 + 256,
      },
    ] as never);
    vi.spyOn(prisma.fileAsset, "update").mockResolvedValue({} as never);
    vi.spyOn(prisma.fileAsset, "count").mockResolvedValue(0);

    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "tok-race", expires_in: 3600 }), {
          status: 200,
        });
      }
      if (url.includes("uploadType=resumable")) {
        return new Response(null, {
          status: 200,
          headers: { Location: "https://upload.invalid/offload-race" },
        });
      }
      return new Response(
        JSON.stringify({
          id: "gdrive-race-1",
          size: String(1024 * 1024 + 256),
          mimeType: "video/mp4",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const [r1, r2] = await Promise.allSettled([
      offloadLargeLocalFilesToDrive(5),
      offloadLargeLocalFilesToDrive(5),
    ]);

    expect(r1.status).toBe("fulfilled");
    if (r1.status === "fulfilled") {
      expect(r1.value.started).toBe(true);
    }
    expect(r2.status).toBe("rejected");
    if (r2.status === "rejected") {
      expect(r2.reason).toBeInstanceOf(guards.AuthError);
      expect((r2.reason as guards.AuthError).status).toBe(409);
    }

    await getActiveOffloadPromise();
    expect(getDriveOffloadJobStatus().status).toBe("completed");
  });

  it("advances nextOffset cleanly when Drive 308 reports committedBytes past attemptedEnd", async () => {
    vi.spyOn(prisma.siteSetting, "findUnique").mockResolvedValue({
      driveEnabled: true,
      driveClientId: "client-jump",
      driveClientSecretEnc: encryptSecret("secret-jump"),
      driveRefreshTokenEnc: encryptSecret("refresh-jump"),
      driveAccountEmail: "admin@example.com",
      driveVideosFolderId: "vid_folder_1234567890",
      driveDocumentsFolderId: "doc_folder_1234567890",
      driveThresholdMb: 1,
      driveMaxUploadSizeMb: 300,
    } as never);

    const fileSize = 9 * 1024 * 1024; // 9 MiB (> 8 MiB chunk size)
    const absFile = path.join(tmpUploadDir, "videos", "jump.mp4");
    await fsp.mkdir(path.dirname(absFile), { recursive: true });
    await fsp.writeFile(absFile, Buffer.alloc(fileSize, 0x33));

    vi.spyOn(prisma.fileAsset, "findMany").mockResolvedValue([
      {
        id: "asset-jump-1",
        originalName: "jump.mp4",
        category: "VIDEO",
        storageKey: "videos/jump.mp4",
        mimeType: "video/mp4",
        sizeBytes: fileSize,
      },
    ] as never);
    vi.spyOn(prisma.fileAsset, "update").mockResolvedValue({} as never);
    vi.spyOn(prisma.fileAsset, "count").mockResolvedValue(0);

    const sentRanges: string[] = [];
    const committedJumpEnd = 8 * 1024 * 1024 + 512 * 1024 - 1; // 8.5 MiB - 1 (> 8 MiB - 1 attemptedEnd)

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "tok-jump", expires_in: 3600 }), {
          status: 200,
        });
      }
      if (url.includes("uploadType=resumable")) {
        return new Response(null, {
          status: 200,
          headers: { Location: "https://upload.invalid/offload-jump" },
        });
      }
      if (url === "https://upload.invalid/offload-jump") {
        const headers = new Headers(init?.headers);
        const contentRange = headers.get("content-range") ?? "";
        if (contentRange === `bytes */${fileSize}`) {
          return new Response(null, {
            status: 308,
            headers: { Range: `bytes=0-${committedJumpEnd}` },
          });
        }
        sentRanges.push(contentRange);
        if (sentRanges.length === 1) {
          return new Response("transient error", { status: 503 });
        }
        return new Response(
          JSON.stringify({
            id: "gdrive-jump-1",
            size: String(fileSize),
            mimeType: "video/mp4",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const launch = await offloadLargeLocalFilesToDrive(5);
    expect(launch.started).toBe(true);
    await getActiveOffloadPromise();

    const finalJob = getDriveOffloadJobStatus();
    expect(finalJob.status).toBe("completed");
    expect(finalJob.migrated).toBe(1);
    expect(sentRanges).toEqual([
      `bytes 0-${8 * 1024 * 1024 - 1}/${fileSize}`,
      `bytes ${committedJumpEnd + 1}-${fileSize - 1}/${fileSize}`,
    ]);
  });
});
