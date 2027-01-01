import { NextResponse } from "next/server";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";
import {
  clearDriveOAuthConnection,
  getDriveStatusSummary,
} from "@/lib/storage/gdrive-config";
import { invalidateDriveTokenCache } from "@/lib/storage/gdrive";

export async function POST() {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    await clearDriveOAuthConnection();
    invalidateDriveTokenCache();

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "GDRIVE_DISCONNECTED",
      target: "SiteSetting:default",
      details: "Disconnected Google Drive OAuth account",
    });

    const drive = await getDriveStatusSummary();
    return NextResponse.json({ drive });
  } catch (error) {
    return handleApiError(error);
  }
}
