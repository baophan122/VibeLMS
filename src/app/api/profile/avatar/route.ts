import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { fileStorage } from "@/lib/storage/local";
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
        { error: "Too many uploads. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AuthError(400, "Please select an image file.");
    }
    if (file.size === 0) {
      throw new AuthError(400, "File is empty.");
    }
    if (file.size > AVATAR_MAX_BYTES) {
      throw new AuthError(400, `This photo is too large (limit: ${AVATAR_MAX_MB} MB).`);
    }
    if (!isAllowedAvatarFile(file.name, file.type)) {
      throw new AuthError(400, "Please choose a valid photo.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadFile("IMAGE", file.name, file.type, buffer, AVATAR_MAX_BYTES);
    if (!validation.ok || !validation.safeExt || !validation.normalizedMime || validation.safeExt === ".svg") {
      throw new AuthError(400, validation.error ?? "Please choose a valid photo.");
    }

    const stored = await fileStorage.put("IMAGE", validation.safeExt, buffer);
    newStorageKey = stored.storageKey;
    const checksum = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 32);

    const previous = await prisma.user.findUnique({
      where: { id: user.id },
      select: { avatarFile: { select: { id: true, storageKey: true } } },
    });

    const asset = await prisma.$transaction(async (tx) => {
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
      await tx.user.update({
        where: { id: user.id },
        data: { avatarFileId: created.id },
      });
      return created;
    });

    newStorageKey = null;

    if (previous?.avatarFile) {
      await prisma.fileAsset.delete({ where: { id: previous.avatarFile.id } }).catch(() => {});
      await fileStorage.delete(previous.avatarFile.storageKey).catch(() => {});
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
    const current = await prisma.user.findUnique({
      where: { id: user.id },
      select: { avatarFile: { select: { id: true, storageKey: true } } },
    });

    if (current?.avatarFile) {
      await prisma.user.update({
        where: { id: user.id },
        data: { avatarFileId: null },
      });
      await prisma.fileAsset.delete({ where: { id: current.avatarFile.id } }).catch(() => {});
      await fileStorage.delete(current.avatarFile.storageKey).catch(() => {});
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
