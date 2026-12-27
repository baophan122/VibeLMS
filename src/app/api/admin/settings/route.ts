import { NextResponse } from "next/server";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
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
    const body = await request.json();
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
    const settings = await updateSiteSettings(parsed.data);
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
