import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ user: null }, { status: 401 });
    }
    return NextResponse.json({ user });
  } catch (error) {
    return handleApiError(error);
  }
}
