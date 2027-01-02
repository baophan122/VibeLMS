import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, readJsonBody } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import {
  getSiteSettings,
  resetSiteSettings,
  SiteSettingsUpdateSchema,
  updateSiteSettings,
} from "@/lib/settings/site-settings";

async function validateBrandImageIds(ids: Array<string | null | undefined>): Promise<string | null> {
  const uniqueIds = Array.from(
    new Set(ids.filter((id): id is string => typeof id === "string" && id.trim().length > 0)),
  );
  if (uniqueIds.length === 0) return null;

  const assets = await prisma.fileAsset.findMany({
    where: {
      id: { in: uniqueIds },
      category: "IMAGE",
      avatarOwner: { is: null },
      uploader: { role: "ADMIN" },
    },
    select: { id: true, mimeType: true },
  });
  const byId = new Map(assets.map((a) => [a.id, a]));
  for (const id of uniqueIds) {
    const asset = byId.get(id);
    if (!asset || !asset.mimeType.toLowerCase().startsWith("image/")) {
      return "Logo and favicon must reference an admin-uploaded image file.";
    }
  }
  return null;
}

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
      const prev = await prisma.siteSetting.findUnique({
        where: { id: "default" },
        select: { logoFileId: true, faviconFileId: true },
      });
      const settings = await resetSiteSettings();
      await cleanupOrphanedFileAssets([prev?.logoFileId, prev?.faviconFileId]);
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

    const brandError = await validateBrandImageIds([
      parsed.data.logoFileId,
      parsed.data.faviconFileId,
    ]);
    if (brandError) {
      return NextResponse.json({ error: brandError }, { status: 400 });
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

    const replacedBrandIds: Array<string | null> = [];
    if (
      parsed.data.logoFileId !== undefined &&
      current.logoFileId &&
      current.logoFileId !== settings.logoFileId
    ) {
      replacedBrandIds.push(current.logoFileId);
    }
    if (
      parsed.data.faviconFileId !== undefined &&
      current.faviconFileId &&
      current.faviconFileId !== settings.faviconFileId
    ) {
      replacedBrandIds.push(current.faviconFileId);
    }
    if (replacedBrandIds.length > 0) {
      await cleanupOrphanedFileAssets(replacedBrandIds);
    }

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
    const prev = await prisma.siteSetting.findUnique({
      where: { id: "default" },
      select: { logoFileId: true, faviconFileId: true },
    });
    const settings = await resetSiteSettings();
    await cleanupOrphanedFileAssets([prev?.logoFileId, prev?.faviconFileId]);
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
