import { getDriveSecretConfig } from "./gdrive-config";

const GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const GOOGLE_DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";

export const GDRIVE_KEY_PREFIX = "gdrive:";

// Drive scope is required so files can be uploaded into user-created designated folders
const GDRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

interface CachedAccessToken {
  token: string;
  expiresAt: number;
  fingerprint: string;
}

let cachedToken: CachedAccessToken | null = null;

export function invalidateDriveTokenCache(): void {
  cachedToken = null;
}

export function makeDriveStorageKey(driveFileId: string): string {
  return `${GDRIVE_KEY_PREFIX}${driveFileId}`;
}

export function parseDriveStorageKey(storageKey: string): string | null {
  if (!storageKey.startsWith(GDRIVE_KEY_PREFIX)) return null;
  const id = storageKey.slice(GDRIVE_KEY_PREFIX.length).trim();
  return id.length > 0 ? id : null;
}

export function buildGoogleDriveAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL(GOOGLE_OAUTH_AUTH_URL);
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GDRIVE_SCOPES);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeGoogleDriveAuthCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<{ accessToken: string; refreshToken: string; accountEmail: string }> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });

  const tokenRes = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || "Google OAuth token exchange failed",
    );
  }
  if (!tokenData.refresh_token) {
    throw new Error(
      "Google did not return a refresh token. Please revoke previous app access in your Google Account and reconnect.",
    );
  }

  let accountEmail = "";
  try {
    const infoRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { email?: string };
      accountEmail = info.email?.trim() ?? "";
    }
  } catch {
    // Email lookup is informational only
  }

  invalidateDriveTokenCache();
  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    accountEmail,
  };
}

export async function getGoogleDriveAccessToken(forceRefresh = false): Promise<string> {
  const cfg = await getDriveSecretConfig();
  if (!cfg.clientId || !cfg.clientSecret || !cfg.refreshToken) {
    throw new Error("Google Drive is not connected");
  }
  const fingerprint = `${cfg.clientId}:${cfg.refreshToken.slice(-8)}`;
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedToken &&
    cachedToken.fingerprint === fingerprint &&
    cachedToken.expiresAt > now + 60_000
  ) {
    return cachedToken.token;
  }

  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: cfg.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    cachedToken = null;
    throw new Error(
      data.error_description || data.error || "Unable to refresh Google Drive access token",
    );
  }

  const ttlMs = Math.max(120, Number(data.expires_in ?? 3600)) * 1000;
  cachedToken = {
    token: data.access_token,
    expiresAt: now + ttlMs,
    fingerprint,
  };
  return data.access_token;
}

async function driveFetch(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  let token = await getGoogleDriveAccessToken(false);
  const makeHeaders = (t: string) => {
    const h = new Headers(init.headers);
    h.set("Authorization", `Bearer ${t}`);
    return h;
  };

  let res = await fetch(url, { ...init, headers: makeHeaders(token) });
  if (res.status === 401) {
    token = await getGoogleDriveAccessToken(true);
    res = await fetch(url, { ...init, headers: makeHeaders(token) });
  }
  return res;
}

export async function verifyDriveFolder(folderId: string): Promise<{
  ok: boolean;
  name?: string;
  error?: string;
}> {
  if (!folderId) return { ok: false, error: "Not configured" };
  try {
    const res = await driveFetch(
      `${GOOGLE_DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed,capabilities(canAddChildren)`,
    );
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      return { ok: false, error: err.error?.message || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      id: string;
      name: string;
      mimeType: string;
      trashed?: boolean;
      capabilities?: { canAddChildren?: boolean };
    };
    if (data.trashed) return { ok: false, error: "Folder is in trash" };
    if (data.mimeType !== "application/vnd.google-apps.folder") {
      return { ok: false, error: "Target ID is not a folder" };
    }
    if (data.capabilities?.canAddChildren === false) {
      return { ok: false, error: "No write permission for this folder" };
    }
    return { ok: true, name: data.name };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Failed to verify folder" };
  }
}

export async function testGoogleDriveConnection(): Promise<{
  ok: boolean;
  accountEmail: string;
  usedBytes: number;
  limitBytes: number;
  videosFolder: { ok: boolean; name?: string; error?: string };
  documentsFolder: { ok: boolean; name?: string; error?: string };
}> {
  const cfg = await getDriveSecretConfig();
  const aboutRes = await driveFetch(
    `${GOOGLE_DRIVE_API_BASE}/about?fields=user(emailAddress),storageQuota(limit,usage)`,
  );
  if (!aboutRes.ok) {
    const err = (await aboutRes.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message || `Google Drive check failed (HTTP ${aboutRes.status})`);
  }
  const about = (await aboutRes.json()) as {
    user?: { emailAddress?: string };
    storageQuota?: { limit?: string; usage?: string };
  };

  const [videosFolder, documentsFolder] = await Promise.all([
    verifyDriveFolder(cfg.videosFolderId),
    verifyDriveFolder(cfg.documentsFolderId),
  ]);

  return {
    ok: videosFolder.ok && documentsFolder.ok,
    accountEmail: about.user?.emailAddress ?? cfg.accountEmail,
    usedBytes: Number(about.storageQuota?.usage ?? 0),
    limitBytes: Number(about.storageQuota?.limit ?? 0),
    videosFolder,
    documentsFolder,
  };
}

export async function initiateDriveResumableUpload(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  folderId: string;
}): Promise<{ uploadUri: string }> {
  const metadata = {
    name: params.fileName,
    parents: [params.folderId],
  };

  const res = await driveFetch(
    `${GOOGLE_DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,size,mimeType`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": params.mimeType,
        "X-Upload-Content-Length": String(params.sizeBytes),
      },
      body: JSON.stringify(metadata),
    },
  );

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(
      err.error?.message || `Failed to initiate Google Drive upload (HTTP ${res.status})`,
    );
  }

  const uploadUri = res.headers.get("location");
  if (!uploadUri) {
    throw new Error("Google Drive did not return a resumable upload session URL");
  }
  return { uploadUri };
}

export async function uploadDriveChunk(params: {
  uploadUri: string;
  chunk: Buffer;
  start: number;
  end: number;
  totalBytes: number;
  mimeType: string;
}): Promise<
  | { done: false; rangeEnd: number }
  | { done: true; driveFileId: string; sizeBytes: number; mimeType: string }
> {
  const res = await fetch(params.uploadUri, {
    method: "PUT",
    headers: {
      "Content-Type": params.mimeType,
      "Content-Length": String(params.chunk.length),
      "Content-Range": `bytes ${params.start}-${params.end}/${params.totalBytes}`,
    },
    body: new Uint8Array(params.chunk),
  });

  if (res.status === 308) {
    const rangeHeader = res.headers.get("range");
    const match = rangeHeader ? /bytes=0-(\d+)/.exec(rangeHeader) : null;
    return {
      done: false,
      rangeEnd: match ? Number(match[1]) : params.end,
    };
  }

  if (res.status === 200 || res.status === 201) {
    const data = (await res.json()) as { id?: string; size?: string; mimeType?: string };
    if (!data.id) {
      throw new Error("Google Drive completed upload without returning a file ID");
    }
    return {
      done: true,
      driveFileId: data.id,
      sizeBytes: Number(data.size ?? params.totalBytes),
      mimeType: data.mimeType || params.mimeType,
    };
  }

  const errText = await res.text().catch(() => "");
  throw new Error(`Google Drive chunk upload failed (HTTP ${res.status}): ${errText.slice(0, 200)}`);
}

export async function abortDriveResumableUpload(uploadUri: string): Promise<void> {
  try {
    await fetch(uploadUri, { method: "DELETE" });
  } catch {
    // Non-fatal cleanup
  }
}

export async function fetchDriveFileStream(params: {
  driveFileId: string;
  rangeHeader?: string | null;
  signal?: AbortSignal;
}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (params.rangeHeader) {
    headers.Range = params.rangeHeader;
  }
  return driveFetch(
    `${GOOGLE_DRIVE_API_BASE}/files/${encodeURIComponent(params.driveFileId)}?alt=media`,
    {
      method: "GET",
      headers,
      signal: params.signal,
    },
  );
}

export async function deleteDriveFile(driveFileId: string): Promise<void> {
  try {
    const res = await driveFetch(
      `${GOOGLE_DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}`,
      { method: "DELETE" },
    );
    // 204 = deleted, 404 = already deleted
    if (!res.ok && res.status !== 404) {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch {
    // Non-fatal cleanup (mirrors LocalDiskStorage.delete)
  }
}
