import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, readFormData, handleApiError, AuthError } from "@/lib/auth/guards";
import { checkUploadContentLength, fileStorage } from "@/lib/storage/local";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { validateUploadFile } from "@/lib/storage/validation";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  AVATAR_MAX_BYTES,
  AVATAR_MAX_MB,
  isAllowedAvatarFile,
} from "@/lib/auth/profile-access";

export async function POST(request: Request) {
  let newStorageKey: string | null = null;
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`avatar-upload:${user.id}`, 15, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many uploads. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const clCheck = checkUploadContentLength(request, AVATAR_MAX_BYTES, 256 * 1024);
    if (!clCheck.ok) {
      return NextResponse.json(
        {
          code: "AVATAR_TOO_LARGE",
          error: `This photo is too large (limit: ${AVATAR_MAX_MB} MB).`,
        },
        { status: clCheck.status },
      );
    }

    const formData = await readFormData(request);
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AuthError(400, "Please select an image file.", "AVATAR_EMPTY");
    }
    if (file.size === 0) {
      throw new AuthError(400, "File is empty.", "AVATAR_EMPTY");
    }
    if (file.size > AVATAR_MAX_BYTES) {
      throw new AuthError(
        400,
        `This photo is too large (limit: ${AVATAR_MAX_MB} MB).`,
        "AVATAR_TOO_LARGE",
      );
    }
    if (!isAllowedAvatarFile(file.name, file.type)) {
      throw new AuthError(400, "Please choose a valid photo.", "AVATAR_INVALID_TYPE");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadFile("IMAGE", file.name, file.type, buffer, AVATAR_MAX_BYTES);
    if (!validation.ok || !validation.safeExt || !validation.normalizedMime || validation.safeExt === ".svg") {
      throw new AuthError(
        400,
        validation.error ?? "Please choose a valid photo.",
        "AVATAR_INVALID_TYPE",
      );
    }

    const stored = await fileStorage.put("IMAGE", validation.safeExt, buffer);
    newStorageKey = stored.storageKey;
    const checksum = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 32);

    const { asset, prevAvatarFileId } = await prisma.$transaction(async (tx) => {
      const created = await tx.fileAsset.create({
        data: {
          uploaderId: user.id,
          category: "IMAGE",
          originalName: path.basename(file.name).slice(0, 200),
          storageKey: stored.storageKey,
          mimeType: validation.normalizedMime!,
          sizeBytes: stored.sizeBytes,
          checksum,
        },
        select: { id: true },
      });
      const previous = await tx.user.findUnique({
        where: { id: user.id },
        select: { avatarFileId: true },
      });
      await tx.user.update({
        where: { id: user.id },
        data: { avatarFileId: created.id },
      });
      return { asset: created, prevAvatarFileId: previous?.avatarFileId ?? null };
    });

    newStorageKey = null;

    if (prevAvatarFileId && prevAvatarFileId !== asset.id) {
      await cleanupOrphanedFileAssets([prevAvatarFileId]);
    }

    return NextResponse.json({
      avatarFileId: asset.id,
      url: `/api/files/${asset.id}`,
    });
  } catch (error) {
    if (newStorageKey) {
      await fileStorage.delete(newStorageKey).catch(() => {});
    }
    return handleApiError(error);
  }
}

export async function DELETE() {
  try {
    const user = await requireUserApi();
    const prevAvatarFileId = await prisma.$transaction(async (tx) => {
      const hasAvatar = await tx.user.updateMany({
        where: { id: user.id, avatarFileId: { not: null } },
        data: { updatedAt: new Date() },
      });
      if (hasAvatar.count === 0) return null;
      const current = await tx.user.findUnique({
        where: { id: user.id },
        select: { avatarFileId: true },
      });
      if (!current?.avatarFileId) return null;
      await tx.user.update({
        where: { id: user.id },
        data: { avatarFileId: null },
      });
      return current.avatarFileId;
    });

    if (prevAvatarFileId) {
      await cleanupOrphanedFileAssets([prevAvatarFileId]);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
