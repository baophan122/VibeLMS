import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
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
import { prewarmOfficePdfPreview } from "@/lib/storage/document-preview";

export async function PUT(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  let driveFileIdToCleanup: string | null = null;
  const { sessionId } = await context.params;
  const session = getDriveUploadSession(sessionId);

  try {
    const user = await requireUserApi();
    if (!session) {
      throw new AuthError(404, "Upload session expired or not found. Please start again.");
    }
    if (session.userId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }
    if (session.inFlight) {
      throw new AuthError(409, "Another chunk for this upload is still in progress.");
    }

    const startRaw = Number(request.headers.get("x-chunk-start"));
    const endRaw = Number(request.headers.get("x-chunk-end"));
    if (!Number.isInteger(startRaw) || !Number.isInteger(endRaw) || startRaw < 0 || endRaw < startRaw) {
      throw new AuthError(400, "Invalid chunk range headers.");
    }
    if (startRaw !== session.bytesUploaded) {
      throw new AuthError(
        409,
        `Out-of-order upload chunk: expected byte ${session.bytesUploaded}, received ${startRaw}.`,
      );
    }
    if (endRaw >= session.sizeBytes) {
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
    const isFinalChunk = endRaw === session.sizeBytes - 1;
    if (!isFinalChunk && expectedLen % DRIVE_UPLOAD_GRANULARITY_BYTES !== 0) {
      throw new AuthError(400, "Intermediate chunks must align to 256 KiB boundaries.");
    }

    session.inFlight = true;
    session.lastActivityAt = Date.now();
    const rawBuf = Buffer.from(await request.arrayBuffer());
    if (rawBuf.length !== expectedLen) {
      session.inFlight = false;
      throw new AuthError(400, "Chunk body length does not match range headers.");
    }

    // Verify chunk 0 matches the validated header bytes declared during init.
    if (startRaw === 0 && session.expectedHeaderBytes.length > 0) {
      const prefixLen = Math.min(session.expectedHeaderBytes.length, rawBuf.length);
      if (
        prefixLen < Math.min(session.expectedHeaderBytes.length, session.sizeBytes) ||
        !rawBuf.subarray(0, prefixLen).equals(session.expectedHeaderBytes.subarray(0, prefixLen))
      ) {
        session.inFlight = false;
        throw new AuthError(400, "Uploaded file content does not match the validated file header.");
      }
    }

    let result: Awaited<ReturnType<typeof uploadDriveChunk>>;
    try {
      result = await uploadDriveChunk({
        uploadUri: session.uploadUri,
        chunk: rawBuf,
        start: startRaw,
        end: endRaw,
        totalBytes: session.sizeBytes,
        mimeType: session.mimeType,
      });
    } catch (driveErr) {
      session.inFlight = false;
      const msg =
        driveErr instanceof Error && driveErr.message
          ? driveErr.message
          : "Google Drive chunk upload failed.";
      return NextResponse.json({ error: msg }, { status: 502 });
    }

    session.hash.update(rawBuf);
    session.bytesUploaded = endRaw + 1;
    session.inFlight = false;

    if (!result.done) {
      return NextResponse.json({
        done: false,
        uploadedBytes: session.bytesUploaded,
        totalBytes: session.sizeBytes,
      });
    }

    driveFileIdToCleanup = result.driveFileId;
    const checksum = session.hash.digest("hex").slice(0, 32);
    const storageKey = makeDriveStorageKey(result.driveFileId);

    if (session.materialMeta) {
      const meta = session.materialMeta;
      const created = await prisma.$transaction(async (tx) => {
        const asset = await tx.fileAsset.create({
          data: {
            uploaderId: user.id,
            category: session.category,
            originalName: session.originalName,
            storageProvider: "GDRIVE",
            storageKey,
            mimeType: session.mimeType,
            sizeBytes: session.sizeBytes,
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
            kind: session.category,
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
      deleteDriveUploadSession(sessionId);

      if (session.category === "DOCUMENT") {
        prewarmOfficePdfPreview({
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
        category: session.category,
        originalName: session.originalName,
        storageProvider: "GDRIVE",
        storageKey,
        mimeType: session.mimeType,
        sizeBytes: session.sizeBytes,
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
    deleteDriveUploadSession(sessionId);

    return NextResponse.json(
      {
        done: true,
        file: asset,
        url: `/api/files/${asset.id}`,
      },
      { status: 201 },
    );
  } catch (error) {
    if (session) {
      session.inFlight = false;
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
    const user = await requireUserApi();
    const { sessionId } = await context.params;
    const session = getDriveUploadSession(sessionId);
    if (!session) {
      return NextResponse.json({ ok: true });
    }
    if (session.userId !== user.id && user.role !== "ADMIN") {
      throw new AuthError(403, "Forbidden");
    }
    deleteDriveUploadSession(sessionId);
    await abortDriveResumableUpload(session.uploadUri);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
