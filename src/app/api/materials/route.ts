import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { fileStorage } from "@/lib/storage/local";
import { validateUploadFile } from "@/lib/storage/validation";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  detectMaterialKind,
  stripFileExtension,
} from "@/lib/materials/helpers";

export async function GET(request: Request) {
  try {
    const user = await requireUserApi();
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind")?.toUpperCase();
    const classroomId = searchParams.get("classroomId");
    const q = searchParams.get("q")?.trim().toLowerCase() ?? "";

    const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
    const taught =
      user.role === "TEACHER"
        ? await prisma.classroom.findMany({
            where: { teacherId: user.id, isArchived: false },
            select: { id: true },
          })
        : [];

    const allowedClassroomIds =
      user.role === "STUDENT" ? (studentCtx?.classroomIds ?? []) : taught.map((c) => c.id);

    const accessWhere =
      user.role === "ADMIN"
        ? {}
        : {
            OR: [
              { visibility: "ALL" },
              { uploaderId: user.id },
              ...(allowedClassroomIds.length > 0
                ? [{ visibility: "CLASSROOM", classroomId: { in: allowedClassroomIds } }]
                : []),
              ...(studentCtx && !studentCtx.isIeltsStudent && studentCtx.assignedTeacherId
                ? [{ visibility: "GENERAL_STUDENTS", uploaderId: studentCtx.assignedTeacherId }]
                : []),
            ],
          };

    const items = await prisma.learningMaterial.findMany({
      where: {
        ...accessWhere,
        ...(kind && ["DOCUMENT", "IMAGE", "AUDIO", "VIDEO"].includes(kind) ? { kind } : {}),
        ...(classroomId ? { classroomId } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        uploader: { select: { id: true, name: true } },
        classroom: { select: { id: true, title: true, teacherId: true } },
        fileAsset: {
          select: {
            id: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
          },
        },
      },
    });

    const filtered = q
      ? items.filter(
          (m) =>
            m.title.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q) ||
            m.topicTag.toLowerCase().includes(q) ||
            m.fileAsset.originalName.toLowerCase().includes(q),
        )
      : items;

    return NextResponse.json({
      materials: filtered.map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        topicTag: m.topicTag,
        kind: m.kind,
        visibility: m.visibility,
        classroomId: m.classroomId,
        classroomTitle: m.classroom?.title ?? null,
        uploaderId: m.uploader.id,
        uploaderName: m.uploader.name,
        fileAssetId: m.fileAsset.id,
        fileName: m.fileAsset.originalName,
        mimeType: m.fileAsset.mimeType,
        sizeBytes: m.fileAsset.sizeBytes,
        createdAt: m.createdAt.toISOString(),
        canDelete:
          user.role === "ADMIN" ||
          m.uploaderId === user.id ||
          (user.role === "TEACHER" && m.classroom?.teacherId === user.id),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  let storedKeyToCleanup: string | null = null;
  try {
    const user = await requireUserApi();
    if (user.role === "STUDENT") {
      throw new AuthError(403, "Only teachers or administrators can upload materials");
    }

    const limit = checkRateLimit(`material-upload:${user.id}`, 30, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Upload rate limit reached. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AuthError(400, "Please choose a file to upload.");
    }

    if (file.size === 0) {
      throw new AuthError(400, "File is empty.");
    }
    const settings = await getSiteSettings();
    const maxMb = settings.maxUploadSizeMb;
    const maxBytes = maxMb * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new AuthError(400, `File exceeds the ${maxMb} MB limit per file.`);
    }

    const kind = detectMaterialKind(file.name, file.type);
    if (!kind) {
      throw new AuthError(
        400,
        "Unsupported file type. Upload documents (PDF, DOCX, PPTX, XLSX, TXT), photos (PNG, JPG, WebP, GIF), audio (MP3, WAV, M4A, OGG, WebM), or video (MP4, WebM, MOV).",
      );
    }

    const titleRaw = String(formData.get("title") ?? "").trim();
    const title = (titleRaw || stripFileExtension(file.name)).slice(0, 120);
    const description = String(formData.get("description") ?? "").trim().slice(0, 600);
    const topicTag = (String(formData.get("topicTag") ?? "").trim() || "General").slice(0, 40);
    const rawVisibility = String(formData.get("visibility") ?? "ALL").toUpperCase();
    const visibility =
      rawVisibility === "CLASSROOM"
        ? "CLASSROOM"
        : rawVisibility === "GENERAL_STUDENTS"
          ? "GENERAL_STUDENTS"
          : "ALL";
    const classroomIdRaw = String(formData.get("classroomId") ?? "").trim();
    const classroomId = visibility === "CLASSROOM" && classroomIdRaw ? classroomIdRaw : null;

    if (visibility === "CLASSROOM") {
      if (!classroomId) {
        throw new AuthError(400, "Please select a classroom.");
      }
      const cls = await prisma.classroom.findUnique({
        where: { id: classroomId },
        select: { id: true, teacherId: true, isArchived: true },
      });
      if (!cls || (user.role !== "ADMIN" && cls.teacherId !== user.id)) {
        throw new AuthError(403, "You can only share materials with your own classroom.");
      }
      if (cls.isArchived) {
        throw new AuthError(400, "Cannot share materials to an archived classroom.");
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadFile(kind, file.name, file.type, buffer, maxBytes);
    if (!validation.ok || !validation.safeExt || !validation.normalizedMime) {
      throw new AuthError(400, validation.error ?? "Invalid file format.");
    }

    const stored = await fileStorage.put(kind, validation.safeExt, buffer);
    storedKeyToCleanup = stored.storageKey;
    const checksum = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 32);

    const created = await prisma.$transaction(async (tx) => {
      const asset = await tx.fileAsset.create({
        data: {
          uploaderId: user.id,
          category: kind,
          originalName: path.basename(file.name).slice(0, 200),
          storageKey: stored.storageKey,
          mimeType: validation.normalizedMime!,
          sizeBytes: stored.sizeBytes,
          checksum,
        },
        select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
      });

      const material = await tx.learningMaterial.create({
        data: {
          title,
          description,
          topicTag,
          kind,
          visibility,
          classroomId,
          uploaderId: user.id,
          fileAssetId: asset.id,
        },
        include: {
          uploader: { select: { id: true, name: true } },
          classroom: { select: { id: true, title: true } },
        },
      });

      return { material, asset };
    });

    storedKeyToCleanup = null;

    return NextResponse.json(
      {
        material: {
          id: created.material.id,
          title: created.material.title,
          description: created.material.description,
          topicTag: created.material.topicTag,
          kind: created.material.kind,
          visibility: created.material.visibility,
          classroomId: created.material.classroomId,
          classroomTitle: created.material.classroom?.title ?? null,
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
  } catch (error) {
    if (storedKeyToCleanup) {
      await fileStorage.delete(storedKeyToCleanup).catch(() => {});
    }
    return handleApiError(error);
  }
}
