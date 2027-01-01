import { NextResponse } from "next/server";
import { requireRoleApi, handleApiError, readJsonBody } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";
import {
  getSiteSettings,
  resetSiteSettings,
  SiteSettingsUpdateSchema,
  updateSiteSettings,
} from "@/lib/settings/site-settings";

export async function GET() {
  try {
    await requireRoleApi(["ADMIN"]);
    const settings = await getSiteSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const body = await readJsonBody<Record<string, unknown>>(request);
    if (body && typeof body === "object" && "reset" in body && body.reset === true) {
      const settings = await resetSiteSettings();
      await recordAuditLog({
        actorId: admin.id,
        actorEmail: admin.email,
        action: "SETTINGS_RESET",
        target: "SiteSetting:default",
        details: "Reset all styling, labels, and LMS controls to defaults",
      });
      return NextResponse.json({ settings, reset: true });
    }
    const parsed = SiteSettingsUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid settings update" },
        { status: 400 },
      );
    }
    const current = await getSiteSettings();
    const nextLocalMax = parsed.data.maxUploadSizeMb ?? current.maxUploadSizeMb;
    const nextDriveThreshold = parsed.data.driveThresholdMb ?? current.driveThresholdMb;
    const nextDriveMax = parsed.data.driveMaxUploadSizeMb ?? current.driveMaxUploadSizeMb;
    const patch = { ...parsed.data };
    if (nextDriveMax < nextDriveThreshold) {
      return NextResponse.json(
        { error: "Maximum cloud upload size must be greater than or equal to the Drive threshold." },
        { status: 400 },
      );
    }
    // Keep driveThresholdMb <= maxUploadSizeMb automatically if admin lowers local limit
    if (parsed.data.driveThresholdMb === undefined && nextLocalMax < nextDriveThreshold) {
      patch.driveThresholdMb = nextLocalMax;
    } else if (nextDriveThreshold > nextLocalMax) {
      return NextResponse.json(
        {
          error: `Drive offload threshold (${nextDriveThreshold} MB) cannot exceed the local upload limit (${nextLocalMax} MB).`,
        },
        { status: 400 },
      );
    }
    const settings = await updateSiteSettings(patch);
    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "SETTINGS_UPDATED",
      target: "SiteSetting:default",
      details: `Updated: ${Object.keys(parsed.data).slice(0, 8).join(", ")}`,
    });
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE() {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const settings = await resetSiteSettings();
    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "SETTINGS_RESET",
      target: "SiteSetting:default",
      details: "Reset via DELETE",
    });
    return NextResponse.json({ settings, reset: true });
  } catch (error) {
    return handleApiError(error);
  }
}
