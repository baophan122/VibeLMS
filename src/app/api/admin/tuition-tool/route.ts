import { NextResponse } from "next/server";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { resolveAppOrigin } from "@/lib/security/origin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireRoleApi(["ADMIN"]);
    return NextResponse.redirect(new URL("/admin/tuition", resolveAppOrigin(request)), 307);
  } catch (error) {
    return handleApiError(error);
  }
}
