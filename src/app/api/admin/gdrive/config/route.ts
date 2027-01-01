import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";
import {
  getDriveStatusSummary,
  isValidDriveFolderInput,
  resolveDriveCallbackUrl,
  updateDriveConfig,
} from "@/lib/storage/gdrive-config";
import { invalidateDriveTokenCache } from "@/lib/storage/gdrive";

const DriveConfigPatchSchema = z.object({
  driveEnabled: z.boolean().optional(),
  driveClientId: z.string().trim().max(240).optional(),
  driveClientSecret: z.string().trim().max(240).optional(),
  driveVideosFolderId: z
    .string()
    .trim()
    .max(300)
    .refine(isValidDriveFolderInput, "Enter a valid Google Drive folder ID or folder URL")
    .optional(),
  driveDocumentsFolderId: z
    .string()
    .trim()
    .max(300)
    .refine(isValidDriveFolderInput, "Enter a valid Google Drive folder ID or folder URL")
    .optional(),
  driveThresholdMb: z.number().int().min(1).max(200).optional(),
  driveMaxUploadSizeMb: z.number().int().min(10).max(500).optional(),
});

export async function GET(request: Request) {
  try {
    await requireRoleApi(["ADMIN"]);
    const drive = await getDriveStatusSummary();
    return NextResponse.json({
      drive,
      callbackUrl: resolveDriveCallbackUrl(request.url),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const body = await request.json();
    const parsed = DriveConfigPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid Google Drive configuration" },
        { status: 400 },
      );
    }

    if (
      parsed.data.driveThresholdMb !== undefined &&
      parsed.data.driveMaxUploadSizeMb !== undefined &&
      parsed.data.driveMaxUploadSizeMb < parsed.data.driveThresholdMb
    ) {
      return NextResponse.json(
        { error: "Maximum cloud upload size must be greater than or equal to the Drive threshold." },
        { status: 400 },
      );
    }

    const drive = await updateDriveConfig(parsed.data);
    invalidateDriveTokenCache();

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "GDRIVE_CONFIG_UPDATED",
      target: "SiteSetting:default",
      details: `enabled=${drive.enabled}, threshold=${drive.thresholdMb}MB, max=${drive.maxUploadSizeMb}MB`,
    });

    return NextResponse.json({
      drive,
      callbackUrl: resolveDriveCallbackUrl(request.url),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
