import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { isCookieSecure } from "@/lib/env";
import {
  GDRIVE_OAUTH_STATE_COOKIE,
  getDriveSecretConfig,
  resolveDriveCallbackUrl,
} from "@/lib/storage/gdrive-config";
import { buildGoogleDriveAuthUrl } from "@/lib/storage/gdrive";

export async function GET(request: Request) {
  try {
    await requireRoleApi(["ADMIN"]);
    const cfg = await getDriveSecretConfig();
    if (!cfg.clientId || !cfg.clientSecret) {
      throw new AuthError(
        400,
        "Save your Google OAuth Client ID and Client Secret first before connecting.",
      );
    }

    const state = crypto.randomBytes(24).toString("base64url");
    const redirectUri = resolveDriveCallbackUrl(request.url);
    const authUrl = buildGoogleDriveAuthUrl({
      clientId: cfg.clientId,
      redirectUri,
      state,
    });

    const response = NextResponse.redirect(authUrl);
    response.cookies.set(GDRIVE_OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: isCookieSecure(),
      path: "/api/admin/gdrive",
      maxAge: 600,
    });
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
