import { NextResponse } from "next/server";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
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
    return handleApiError(error);
  }
}
