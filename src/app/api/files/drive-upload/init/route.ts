import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { AudienceScopeSchema, resolveAudienceTarget } from "@/lib/auth/audience";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  csrfOriginMismatchResponse,
  isSameOriginApiMutation,
} from "@/lib/security/origin";
import { getSiteSettings } from "@/lib/settings/site-settings";
import {
  getDriveSecretConfig,
  resolveUploadDestination,
} from "@/lib/storage/gdrive-config";
import {
  abortDriveResumableUpload,
  initiateDriveResumableUpload,
} from "@/lib/storage/gdrive";
import {
  createDriveUploadSession,
  DRIVE_UPLOAD_CHUNK_BYTES,
  type DriveUploadMaterialMeta,
} from "@/lib/storage/drive-upload-sessions";
import { validateUploadHeader } from "@/lib/storage/validation";
import { cleanUploadedFileName, stripFileExtension } from "@/lib/materials/helpers";

const InitDriveUploadSchema = z.object({
  category: z.enum(["VIDEO", "DOCUMENT"]),
  fileName: z.string().trim().min(1).max(240),
  mimeType: z.string().trim().max(160).default(""),
  sizeBytes: z.number().int().positive(),
  headerBase64: z.string().min(4).max(2048),
  autoTranscribe: z.boolean().default(true),
  material: z
    .object({
      title: z.string().trim().max(120).optional(),
      description: z.string().trim().max(600).optional(),
      topicTag: z.string().trim().max(40).optional(),
      visibility: AudienceScopeSchema.default("ALL"),
      classroomId: z.string().nullable().optional(),
      targetStudentId: z.string().nullable().optional(),
    })
    .optional(),
});

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

function withNoStore(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export async function POST(request: Request) {
  if (!isSameOriginApiMutation(request)) {
    return csrfOriginMismatchResponse();
  }

  try {
    // Only teachers and administrators may offload large files to the institution's Google Drive.
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const limit = checkRateLimit(`drive-upload:${user.id}`, 20, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Upload rate limit reached. Please wait a minute." },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(limit.retryAfterSec),
          },
        },
      );
    }

    const body = await readJsonBody(request);
    const parsed = InitDriveUploadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid upload request" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const { category, fileName, mimeType, sizeBytes, headerBase64, autoTranscribe, material } =
      parsed.data;

    const [settings, driveCfg] = await Promise.all([
      getSiteSettings(),
      getDriveSecretConfig(),
    ]);

    const route = resolveUploadDestination({
      category,
      sizeBytes,
      localMaxMb: settings.maxUploadSizeMb,
      drive: {
        enabled: driveCfg.enabled,
        connected: Boolean(driveCfg.clientId && driveCfg.clientSecret && driveCfg.refreshToken),
        thresholdMb: driveCfg.thresholdMb,
        maxUploadSizeMb: driveCfg.maxUploadSizeMb,
        videosFolderId: driveCfg.videosFolderId,
        documentsFolderId: driveCfg.documentsFolderId,
      },
    });

    if (route.destination === "REJECT") {
      throw new AuthError(400, route.error);
    }
    if (route.destination !== "GDRIVE") {
      throw new AuthError(
        400,
        "Files within the local size threshold should use the standard upload endpoint.",
      );
    }

    const headerBuf = Buffer.from(headerBase64, "base64");
    const validation = validateUploadHeader(
      category,
      fileName,
      mimeType,
      headerBuf,
      sizeBytes,
      route.maxBytes,
    );
    if (!validation.ok || !validation.safeExt || !validation.normalizedMime) {
      throw new AuthError(400, validation.error ?? "Invalid file format");
    }

    let materialMeta: DriveUploadMaterialMeta | null = null;
    if (material) {
      const audience = await resolveAudienceTarget(user, {
        audienceScope: material.visibility,
        classroomId: material.classroomId ?? null,
        studentId: material.targetStudentId ?? null,
      });
      materialMeta = {
        title: (material.title?.trim() || stripFileExtension(fileName)).slice(0, 120),
        description: (material.description ?? "").trim().slice(0, 600),
        topicTag: (material.topicTag?.trim() || "General").slice(0, 40),
        visibility: audience.audienceScope,
        classroomId: audience.classroomId,
        targetStudentId: audience.studentId,
      };
    }

    const cleanOriginalName = cleanUploadedFileName(
      path.basename(fileName),
      materialMeta?.title,
    ).slice(0, 200);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const driveDisplayName = `${stamp}_${cleanOriginalName}`;

    let uploadUri: string;
    try {
      const initiated = await initiateDriveResumableUpload({
        fileName: driveDisplayName,
        mimeType: validation.normalizedMime,
        sizeBytes,
        folderId: route.folderId,
      });
      uploadUri = initiated.uploadUri;
    } catch (driveErr) {
      console.error("[Drive Upload Init]", driveErr);
      return NextResponse.json(
        { error: "Could not start cloud upload right now. Please try again later." },
        { status: 502, headers: NO_STORE_HEADERS },
      );
    }

    let session;
    try {
      session = createDriveUploadSession({
        userId: user.id,
        category,
        originalName: cleanOriginalName,
        safeExt: validation.safeExt,
        mimeType: validation.normalizedMime,
        sizeBytes,
        folderId: route.folderId,
        uploadUri,
        expectedHeaderBytes: headerBuf.subarray(0, Math.min(512, headerBuf.length)),
        materialMeta,
        autoTranscribe,
      });
    } catch (sessionErr) {
      await abortDriveResumableUpload(uploadUri);
      const msg =
        sessionErr instanceof Error && sessionErr.message
          ? sessionErr.message
          : "Too many concurrent cloud uploads. Please wait for an active upload to finish.";
      throw new AuthError(409, msg);
    }

    return NextResponse.json(
      {
        sessionId: session.id,
        chunkSizeBytes: DRIVE_UPLOAD_CHUNK_BYTES,
      },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return withNoStore(handleApiError(error));
  }
}
