import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  deleteSessionByToken,
} from "@/lib/auth/session";

export async function POST() {
  const store = await cookies();
  const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
  await deleteSessionByToken(rawToken);
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
