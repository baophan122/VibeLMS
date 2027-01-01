import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireRoleApi } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";
import {
  GDRIVE_OAUTH_STATE_COOKIE,
  getDriveSecretConfig,
  resolveDriveCallbackUrl,
  saveDriveOAuthConnection,
} from "@/lib/storage/gdrive-config";
import { isCookieSecure } from "@/lib/env";
import { resolveAppOrigin } from "@/lib/security/origin";
import { exchangeGoogleDriveAuthCode } from "@/lib/storage/gdrive";

function adminRedirect(request: Request, params: Record<string, string>) {
  const base = resolveAppOrigin(request, { strict: true });
  const target = new URL(`${base}/admin`);
  target.searchParams.set("tab", "controls");
  for (const [k, v] of Object.entries(params)) {
    target.searchParams.set(k, v);
  }
  const res = NextResponse.redirect(target.toString());
  res.cookies.set(GDRIVE_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(),
    path: "/api/admin/gdrive",
    maxAge: 0,
  });
  return res;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: Request) {
  let admin: { id: string; email: string };
  try {
    admin = await requireRoleApi(["ADMIN"]);
  } catch {
    return adminRedirect(request, { gdrive_error: "Admin sign-in required" });
  }

  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return adminRedirect(request, {
      gdrive_error: url.searchParams.get("error_description") || oauthError,
    });
  }

  const code = url.searchParams.get("code")?.trim() ?? "";
  const state = url.searchParams.get("state")?.trim() ?? "";
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(GDRIVE_OAUTH_STATE_COOKIE)?.value ?? "";

  if (!code || !state || !expectedState || !safeEqual(state, expectedState)) {
    return adminRedirect(request, {
      gdrive_error: "OAuth verification state expired or did not match. Please try connecting again.",
    });
  }

  try {
    const cfg = await getDriveSecretConfig();
    if (!cfg.clientId || !cfg.clientSecret) {
      return adminRedirect(request, {
        gdrive_error: "Google OAuth Client ID and Client Secret are missing.",
      });
    }

    const redirectUri = resolveDriveCallbackUrl(request);
    const tokens = await exchangeGoogleDriveAuthCode({
      code,
      clientId: cfg.clientId,
      clientSecret: cfg.clientSecret,
      redirectUri,
    });

    await saveDriveOAuthConnection({
      refreshToken: tokens.refreshToken,
      accountEmail: tokens.accountEmail,
      autoEnable: true,
    });

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "GDRIVE_CONNECTED",
      target: "SiteSetting:default",
      details: tokens.accountEmail
        ? `Connected personal Google Drive (${tokens.accountEmail})`
        : "Connected personal Google Drive",
    });

    return adminRedirect(request, { gdrive: "connected" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to connect Google Drive";
    return adminRedirect(request, { gdrive_error: msg.slice(0, 220) });
  }
}
