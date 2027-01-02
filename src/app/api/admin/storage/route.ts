import { NextResponse } from "next/server";
import { handleApiError, requireRoleApi } from "@/lib/auth/guards";
import {
  getAdminStorageSnapshot,
  getAdminTranscriptionSnapshot,
  getDriveOffloadJobStatus,
} from "@/lib/admin/storage-ops";

export async function GET(request: Request) {
  try {
    await requireRoleApi(["ADMIN"]);
    const { searchParams } = new URL(request.url);
    if (searchParams.get("jobsOnly") === "1") {
      const transcription = await getAdminTranscriptionSnapshot();
      return NextResponse.json({
        transcription,
        offloadJob: getDriveOffloadJobStatus(),
      });
    }
    const snapshot = await getAdminStorageSnapshot();
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleApiError(error);
  }
}
