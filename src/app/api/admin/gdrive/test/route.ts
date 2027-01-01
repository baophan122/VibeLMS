import { NextResponse } from "next/server";
import { AuthError, requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { testGoogleDriveConnection } from "@/lib/storage/gdrive";
import { prisma } from "@/lib/db";
import { invalidateSiteSettingsCache } from "@/lib/settings/site-settings";

export async function POST() {
  try {
    await requireRoleApi(["ADMIN"]);
    const result = await testGoogleDriveConnection();

    if (result.accountEmail) {
      await prisma.siteSetting
        .upsert({
          where: { id: "default" },
          create: { id: "default", driveAccountEmail: result.accountEmail },
          update: { driveAccountEmail: result.accountEmail },
        })
        .catch(() => {});
      invalidateSiteSettingsCache();
    }

    return NextResponse.json({ result });
  } catch (error) {
    if (error instanceof AuthError) {
      return handleApiError(error);
    }
    console.error("[GDrive Test Error]", error);
    const msg =
      error instanceof Error && error.message
        ? error.message
        : "Unable to connect to Google Drive.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
