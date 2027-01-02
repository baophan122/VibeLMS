import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, readFormData, handleApiError, AuthError } from "@/lib/auth/guards";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { buildVisibleMaterialsWhere, resolveAudienceTarget } from "@/lib/auth/audience";
import {
  checkUploadContentLength,
  fileStorage,
  saveStreamedLocalUpload,
} from "@/lib/storage/local";
import { prewarmDocumentPreview } from "@/lib/storage/document-preview";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  detectMaterialKind,
  stripFileExtension,
} from "@/lib/materials/helpers";

const MATERIALS_MAX_TAKE = 500;
const MATERIALS_MAX_QUERY_LENGTH = 120;
const PURE_ASCII_RE = /^[\x20-\x7E]+$/;

function normalizeMaterialSearch(input: string): string {
  return input.normalize("NFC").toLocaleLowerCase("vi");
}

export async function GET(request: Request) {
  try {
    const user = await requireUserApi();
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind")?.toUpperCase();
    const classroomId = searchParams.get("classroomId");
    const rawQ = (searchParams.get("q") ?? "").trim().slice(0, MATERIALS_MAX_QUERY_LENGTH);
    const q = normalizeMaterialSearch(rawQ);
    const isAsciiQuery = rawQ.length > 0 && PURE_ASCII_RE.test(rawQ) && !/[%_\\]/.test(rawQ);

    const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
    const taught =
      user.role === "TEACHER"
        ? await prisma.classroom.findMany({
            where: { teacherId: user.id, isArchived: false },
            select: { id: true },
          })
        : [];

    const accessWhere = buildVisibleMaterialsWhere(
      user,
      studentCtx,
      taught.map((c) => c.id),
    );

    const items = await prisma.learningMaterial.findMany({
      where: {
        AND: [
          accessWhere,
          ...(kind && ["DOCUMENT", "IMAGE", "AUDIO", "VIDEO"].includes(kind) ? [{ kind }] : []),
          ...(classroomId ? [{ classroomId }] : []),
          ...(isAsciiQuery
            ? [
                {
                  OR: [
                    { title: { contains: rawQ } },
                    { description: { contains: rawQ } },
                    { topicTag: { contains: rawQ } },
                    { fileAsset: { originalName: { contains: rawQ } } },
                  ],
                },
              ]
            : []),
        ],
      },
      orderBy: { createdAt: "desc" },
      take: MATERIALS_MAX_TAKE,
      include: {
        uploader: { select: { id: true, name: true } },
        classroom: { select: { id: true, title: true, teacherId: true } },
        targetStudent: { select: { id: true, name: true } },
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
            normalizeMaterialSearch(m.title).includes(q) ||
            normalizeMaterialSearch(m.description).includes(q) ||
            normalizeMaterialSearch(m.topicTag).includes(q) ||
            normalizeMaterialSearch(m.fileAsset.originalName).includes(q),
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
        targetStudentId: m.targetStudentId,
        targetStudentName: m.targetStudent?.name ?? null,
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

    const settings = await getSiteSettings();
    const maxMb = settings.maxUploadSizeMb;
    const maxBytes = maxMb * 1024 * 1024;

    const lengthCheck = checkUploadContentLength(request, maxBytes);
    if (!lengthCheck.ok) {
      return NextResponse.json({ error: lengthCheck.error }, { status: lengthCheck.status });
    }

    const formData = await readFormData(request);
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AuthError(400, "Please choose a file to upload.");
    }

    if (file.size === 0) {
      throw new AuthError(400, "File is empty.");
    }
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File exceeds the ${maxMb} MB limit per file.` },
        { status: 413 },
      );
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
    const classroomIdRaw = String(formData.get("classroomId") ?? "").trim() || null;
    const targetStudentIdRaw = String(formData.get("targetStudentId") ?? "").trim() || null;
    const audience = await resolveAudienceTarget(user, {
      audienceScope: rawVisibility,
      classroomId: classroomIdRaw,
      studentId: targetStudentIdRaw,
    });
    const visibility = audience.audienceScope;
    const classroomId = audience.classroomId;
    const targetStudentId = audience.studentId;

    const saved = await saveStreamedLocalUpload({
      category: kind,
      file,
      maxBytes,
      allowSvg: false,
    });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status });
    }
    storedKeyToCleanup = saved.storageKey;

    const created = await prisma.$transaction(async (tx) => {
      const asset = await tx.fileAsset.create({
        data: {
          uploaderId: user.id,
          category: kind,
          originalName: path.basename(file.name).slice(0, 200),
          storageKey: saved.storageKey,
          mimeType: saved.normalizedMime,
          sizeBytes: saved.sizeBytes,
          checksum: saved.checksum,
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
          targetStudentId,
          uploaderId: user.id,
          fileAssetId: asset.id,
        },
        include: {
          uploader: { select: { id: true, name: true } },
          classroom: { select: { id: true, title: true } },
          targetStudent: { select: { id: true, name: true } },
        },
      });

      return { material, asset };
    });

    storedKeyToCleanup = null;

    if (kind === "DOCUMENT") {
      prewarmDocumentPreview({
        id: created.asset.id,
        originalName: created.asset.originalName,
        mimeType: created.asset.mimeType,
        sizeBytes: created.asset.sizeBytes,
        checksum: saved.checksum,
        storageProvider: "LOCAL",
        storageKey: saved.storageKey,
      });
    }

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
  } catch (error) {
    if (storedKeyToCleanup) {
      await fileStorage.delete(storedKeyToCleanup).catch(() => {});
    }
    return handleApiError(error);
  }
}
