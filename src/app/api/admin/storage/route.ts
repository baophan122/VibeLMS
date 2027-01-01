import { NextResponse } from "next/server";
import { handleApiError, requireRoleApi } from "@/lib/auth/guards";
import { getAdminStorageSnapshot } from "@/lib/admin/storage-ops";

export async function GET() {
  try {
    await requireRoleApi(["ADMIN"]);
    const snapshot = await getAdminStorageSnapshot();
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleApiError(error);
  }
}
