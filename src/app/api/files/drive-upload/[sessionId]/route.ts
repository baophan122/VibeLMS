import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import {
  abortDriveResumableUpload,
  deleteDriveFile,
  makeDriveStorageKey,
  uploadDriveChunk,
} from "@/lib/storage/gdrive";
import {
  deleteDriveUploadSession,
  DRIVE_UPLOAD_CHUNK_BYTES,
  DRIVE_UPLOAD_GRANULARITY_BYTES,
  getDriveUploadSession,
} from "@/lib/storage/drive-upload-sessions";
import { prewarmDocumentPreview } from "@/lib/storage/document-preview";

type AbortableDriveUploadSession = NonNullable<ReturnType<typeof getDriveUploadSession>> & {
  aborted?: boolean;
};

async function readBoundedChunkBody(request: Request, maxBytes: number): Promise<Buffer> {
  if (!request.body) {
    return Buffer.alloc(0);
  }
  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new AuthError(400, "Chunk body length exceeds declared range.");
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
    return Buffer.concat(chunks, total);
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  let driveFileIdToCleanup: string | null = null;
  let acquiredLock = false;
  let finalizing = false;
  let session: AbortableDriveUploadSession | null = null;
  const { sessionId } = await context.params;

  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const activeSession = getDriveUploadSession(sessionId) as AbortableDriveUploadSession | null;
    if (!activeSession) {
      throw new AuthError(404, "Upload session expired or not found. Please start again.");
    }
    session = activeSession;
    if (activeSession.userId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }
    if (activeSession.aborted) {
      throw new AuthError(409, "Upload session was cancelled.");
    }
    if (activeSession.inFlight) {
      throw new AuthError(409, "Another chunk for this upload is still in progress.");
    }

    const startRaw = Number(request.headers.get("x-chunk-start"));
    const endRaw = Number(request.headers.get("x-chunk-end"));
    if (!Number.isInteger(startRaw) || !Number.isInteger(endRaw) || startRaw < 0 || endRaw < startRaw) {
      throw new AuthError(400, "Invalid chunk range headers.");
    }
    if (startRaw !== activeSession.bytesUploaded) {
      throw new AuthError(
        409,
        `Out-of-order upload chunk: expected byte ${activeSession.bytesUploaded}, received ${startRaw}.`,
      );
    }
    if (endRaw >= activeSession.sizeBytes) {
      throw new AuthError(400, "Chunk exceeds declared file size.");
    }

    const expectedLen = endRaw - startRaw + 1;
    if (expectedLen > DRIVE_UPLOAD_CHUNK_BYTES) {
      throw new AuthError(400, "Chunk exceeds maximum chunk size.");
    }
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const declaredLen = Number(contentLengthHeader);
      if (
        !Number.isInteger(declaredLen) ||
        declaredLen > DRIVE_UPLOAD_CHUNK_BYTES ||
        declaredLen !== expectedLen
      ) {
        throw new AuthError(400, "Chunk Content-Length does not match range headers.");
      }
    }
    const isFinalChunk = endRaw === activeSession.sizeBytes - 1;
    if (!isFinalChunk && expectedLen % DRIVE_UPLOAD_GRANULARITY_BYTES !== 0) {
      throw new AuthError(400, "Intermediate chunks must align to 256 KiB boundaries.");
    }

    activeSession.inFlight = true;
    acquiredLock = true;
    activeSession.lastActivityAt = Date.now();

    const rawBuf = await readBoundedChunkBody(request, expectedLen);
    if (rawBuf.length !== expectedLen) {
      throw new AuthError(400, "Chunk body length does not match range headers.");
    }

    if (activeSession.aborted) {
      activeSession.inFlight = false;
      acquiredLock = false;
      deleteDriveUploadSession(sessionId);
      await abortDriveResumableUpload(activeSession.uploadUri).catch(() => {});
      throw new AuthError(409, "Upload session was cancelled.");
    }

    // Verify chunk 0 matches the validated header bytes declared during init.
    if (startRaw === 0 && activeSession.expectedHeaderBytes.length > 0) {
      const prefixLen = Math.min(activeSession.expectedHeaderBytes.length, rawBuf.length);
      if (
        prefixLen < Math.min(activeSession.expectedHeaderBytes.length, activeSession.sizeBytes) ||
        !rawBuf
          .subarray(0, prefixLen)
          .equals(activeSession.expectedHeaderBytes.subarray(0, prefixLen))
      ) {
        throw new AuthError(400, "Uploaded file content does not match the validated file header.");
      }
    }

    let result: Awaited<ReturnType<typeof uploadDriveChunk>>;
    try {
      result = await uploadDriveChunk({
        uploadUri: activeSession.uploadUri,
        chunk: rawBuf,
        start: startRaw,
        end: endRaw,
        totalBytes: activeSession.sizeBytes,
        mimeType: activeSession.mimeType,
      });
    } catch (driveErr) {
      console.error("[Drive Upload Chunk]", driveErr);
      activeSession.inFlight = false;
      acquiredLock = false;
      if (activeSession.aborted) {
        deleteDriveUploadSession(sessionId);
        await abortDriveResumableUpload(activeSession.uploadUri).catch(() => {});
        return NextResponse.json(
          { error: "Upload session was cancelled." },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { error: "Cloud chunk upload failed. Please try again." },
        { status: 502 },
      );
    }

    if (!result.done) {
      if (activeSession.aborted) {
        activeSession.inFlight = false;
        acquiredLock = false;
        deleteDriveUploadSession(sessionId);
        await abortDriveResumableUpload(activeSession.uploadUri).catch(() => {});
        return NextResponse.json(
          { error: "Upload session was cancelled." },
          { status: 409 },
        );
      }
      const committedEnd =
        Number.isInteger(result.rangeEnd) &&
        result.rangeEnd >= startRaw - 1 &&
        result.rangeEnd <= endRaw
          ? result.rangeEnd
          : endRaw;
      const committedBytes = Math.max(0, committedEnd - startRaw + 1);
      if (committedBytes > 0) {
        activeSession.hash.update(
          committedBytes === rawBuf.length ? rawBuf : rawBuf.subarray(0, committedBytes),
        );
      }
      activeSession.bytesUploaded = startRaw + committedBytes;
      activeSession.inFlight = false;
      acquiredLock = false;
      return NextResponse.json({
        done: false,
        uploadedBytes: activeSession.bytesUploaded,
        totalBytes: activeSession.sizeBytes,
      });
    }

    activeSession.hash.update(rawBuf);
    activeSession.bytesUploaded = endRaw + 1;

    finalizing = true;
    driveFileIdToCleanup = result.driveFileId;
    if (activeSession.aborted || getDriveUploadSession(sessionId) !== activeSession) {
      throw new AuthError(409, "Upload session was cancelled before finalization.");
    }
    const checksum = activeSession.hash.digest("hex").slice(0, 32);
    const storageKey = makeDriveStorageKey(result.driveFileId);

    if (activeSession.materialMeta) {
      const meta = activeSession.materialMeta;
      const created = await prisma.$transaction(async (tx) => {
        const asset = await tx.fileAsset.create({
          data: {
            uploaderId: user.id,
            category: activeSession.category,
            originalName: activeSession.originalName,
            storageProvider: "GDRIVE",
            storageKey,
            mimeType: activeSession.mimeType,
            sizeBytes: activeSession.sizeBytes,
            checksum,
          },
          select: {
            id: true,
            category: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
          },
        });

        const material = await tx.learningMaterial.create({
          data: {
            title: meta.title,
            description: meta.description,
            topicTag: meta.topicTag,
            kind: activeSession.category,
            visibility: meta.visibility,
            classroomId: meta.classroomId,
            targetStudentId: meta.targetStudentId,
            uploaderId: user.id,
            fileAssetId: asset.id,
          },
          include: {
            uploader: { select: { id: true, name: true } },
            classroom: { select: { id: true, title: true } },
            targetStudent: { select: { id: true, name: true } },
          },
        });
        return { asset, material };
      });

      driveFileIdToCleanup = null;
      activeSession.inFlight = false;
      acquiredLock = false;
      deleteDriveUploadSession(sessionId);

      if (activeSession.category === "DOCUMENT") {
        prewarmDocumentPreview({
          id: created.asset.id,
          originalName: created.asset.originalName,
          mimeType: created.asset.mimeType,
          sizeBytes: created.asset.sizeBytes,
          checksum,
          storageProvider: "GDRIVE",
          storageKey,
        });
      }

      return NextResponse.json(
        {
          done: true,
          file: created.asset,
          url: `/api/files/${created.asset.id}`,
          material: {
            id: created.material.id,
            title: created.material.title,
            description: created.material.description,
            topicTag: created.material.topicTag,
            kind: created.material.kind,
            visibility: created.material.visibility,
            classroomId: created.material.classroomId,
            classroomTitle: created.material.classroom?.title ?? null,
            targetStudentId: created.material.targetStudentId,
            targetStudentName: created.material.targetStudent?.name ?? null,
            uploaderId: created.material.uploader.id,
            uploaderName: created.material.uploader.name,
            fileAssetId: created.asset.id,
            fileName: created.asset.originalName,
            mimeType: created.asset.mimeType,
            sizeBytes: created.asset.sizeBytes,
            createdAt: created.material.createdAt.toISOString(),
            canDelete: true,
          },
        },
        { status: 201 },
      );
    }

    const asset = await prisma.fileAsset.create({
      data: {
        uploaderId: user.id,
        category: activeSession.category,
        originalName: activeSession.originalName,
        storageProvider: "GDRIVE",
        storageKey,
        mimeType: activeSession.mimeType,
        sizeBytes: activeSession.sizeBytes,
        checksum,
      },
      select: {
        id: true,
        category: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        durationSec: true,
        createdAt: true,
      },
    });

    driveFileIdToCleanup = null;
    activeSession.inFlight = false;
    acquiredLock = false;
    deleteDriveUploadSession(sessionId);

    if (activeSession.category === "DOCUMENT") {
      prewarmDocumentPreview({
        id: asset.id,
        originalName: asset.originalName,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        checksum,
        storageProvider: "GDRIVE",
        storageKey,
      });
    }

    return NextResponse.json(
      {
        done: true,
        file: asset,
        url: `/api/files/${asset.id}`,
      },
      { status: 201 },
    );
  } catch (error) {
    if (session && acquiredLock) {
      session.inFlight = false;
    }
    if (session?.aborted && (acquiredLock || !session.inFlight)) {
      deleteDriveUploadSession(sessionId);
      await abortDriveResumableUpload(session.uploadUri).catch(() => {});
    } else if (finalizing) {
      deleteDriveUploadSession(sessionId);
    }
    if (driveFileIdToCleanup) {
      await deleteDriveFile(driveFileIdToCleanup).catch(() => {});
    }
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { sessionId } = await context.params;
    const session = getDriveUploadSession(sessionId) as AbortableDriveUploadSession | null;
    if (!session) {
      return NextResponse.json({ ok: true });
    }
    if (session.userId !== user.id && user.role !== "ADMIN") {
      throw new AuthError(403, "Forbidden");
    }
    if (session.inFlight) {
      session.aborted = true;
      return NextResponse.json({ ok: true, pendingAbort: true }, { status: 202 });
    }
    session.aborted = true;
    deleteDriveUploadSession(sessionId);
    await abortDriveResumableUpload(session.uploadUri);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
