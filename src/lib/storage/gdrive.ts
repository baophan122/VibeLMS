import { getDriveSecretConfig, invalidateDriveSecretConfigCache } from "./gdrive-config";

const GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const GOOGLE_DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";

const DRIVE_API_TIMEOUT_MS = 15_000;
const DRIVE_CHUNK_UPLOAD_TIMEOUT_MS = 60_000;
const TRANSIENT_DRIVE_UPLOAD_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export class DriveSessionExpiredError extends Error {
  readonly status = 410;
  constructor(message = "Google Drive resumable upload session has expired") {
    super(message);
    this.name = "DriveSessionExpiredError";
  }
}

class DriveChunkHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "DriveChunkHttpError";
  }
}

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

interface DriveTokenGlobalState {
  cachedToken: CachedAccessToken | null;
  inflightRefresh: {
    fingerprint: string;
    promise: Promise<string>;
  } | null;
}

const globalForDriveToken = globalThis as typeof globalThis & {
  __vibeDriveTokenState?: DriveTokenGlobalState;
};

function getTokenState(): DriveTokenGlobalState {
  if (!globalForDriveToken.__vibeDriveTokenState) {
    globalForDriveToken.__vibeDriveTokenState = {
      cachedToken: null,
      inflightRefresh: null,
    };
  }
  return globalForDriveToken.__vibeDriveTokenState;
}

export function invalidateDriveTokenCache(): void {
  const state = getTokenState();
  state.cachedToken = null;
  state.inflightRefresh = null;
  invalidateDriveSecretConfigCache();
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
    signal: AbortSignal.timeout(DRIVE_API_TIMEOUT_MS),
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
      signal: AbortSignal.timeout(DRIVE_API_TIMEOUT_MS),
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
  const state = getTokenState();
  const now = Date.now();

  if (
    !forceRefresh &&
    state.cachedToken &&
    state.cachedToken.fingerprint === fingerprint &&
    state.cachedToken.expiresAt > now + 60_000
  ) {
    return state.cachedToken.token;
  }

  // Deduplicate concurrent token refreshes via a globalThis singleflight promise
  if (state.inflightRefresh && state.inflightRefresh.fingerprint === fingerprint) {
    return state.inflightRefresh.promise;
  }

  if (forceRefresh) {
    state.cachedToken = null;
  }

  const refreshPromise = (async () => {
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
      signal: AbortSignal.timeout(DRIVE_API_TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      state.cachedToken = null;
      throw new Error(
        data.error_description || data.error || "Unable to refresh Google Drive access token",
      );
    }

    const ttlMs = Math.max(120, Number(data.expires_in ?? 3600)) * 1000;
    state.cachedToken = {
      token: data.access_token,
      expiresAt: Date.now() + ttlMs,
      fingerprint,
    };
    return data.access_token;
  })().finally(() => {
    if (state.inflightRefresh?.promise === refreshPromise) {
      state.inflightRefresh = null;
    }
  });

  state.inflightRefresh = { fingerprint, promise: refreshPromise };
  return refreshPromise;
}

async function driveFetch(
  url: string,
  init: RequestInit = {},
  options: { timeoutMs?: number | null } = {},
): Promise<Response> {
  let token = await getGoogleDriveAccessToken(false);
  const timeoutMs = options.timeoutMs === undefined ? DRIVE_API_TIMEOUT_MS : options.timeoutMs;

  const performFetch = (bearer: string): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${bearer}`);
    const signal =
      init.signal ?? (timeoutMs && timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined);
    return fetch(url, { ...init, headers, signal });
  };

  let res = await performFetch(token);
  if (res.status === 401) {
    token = await getGoogleDriveAccessToken(true);
    res = await performFetch(token);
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
    `${GOOGLE_DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,size,mimeType,sha256Checksum`,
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

export type ParsedByteRange =
  | { kind: "valid"; start: number; end: number }
  | { kind: "invalid" }
  | { kind: "ignore" };

/**
 * Parses a single RFC 9110 §14.1.2 byte range spec (`bytes=start-end`, `bytes=start-`, `bytes=-suffix`).
 * Returns `{ kind: "ignore" }` for unsupported multi-range headers (`bytes=0-100, 200-300`) or
 * non-bytes units so callers serve `200 OK` per RFC 9110 §14.2.
 */
export function parseSingleByteRange(rangeHeader: string, total: number): ParsedByteRange {
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/.exec(trimmed);
  if (!match) return { kind: "ignore" };
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return { kind: "invalid" };
  if (!Number.isInteger(total) || total <= 0) return { kind: "invalid" };

  if (!rawStart && rawEnd) {
    const suffixLen = Number(rawEnd);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) {
      return { kind: "invalid" };
    }
    return { kind: "valid", start: Math.max(0, total - suffixLen), end: total - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1;
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start >= total ||
    start > end
  ) {
    return { kind: "invalid" };
  }
  return { kind: "valid", start, end };
}

/**
 * Parses Google Drive's `308 Resume Incomplete` `Range` header (`bytes=0-<lastByte>`).
 * Per the Drive Resumable Upload API, an omitted `Range` header means no bytes of this chunk
 * have been persisted yet, so fall back to `start - 1` (0 newly committed bytes).
 */
export function parseDrive308RangeEnd(rangeHeader: string | null, start: number): number {
  const match = rangeHeader ? /bytes=0-(\d+)/i.exec(rangeHeader) : null;
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return start - 1;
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
  | { done: true; driveFileId: string; sizeBytes: number; mimeType: string; sha256Checksum?: string }
> {
  const res = await fetch(params.uploadUri, {
    method: "PUT",
    headers: {
      "Content-Type": params.mimeType,
      "Content-Length": String(params.chunk.length),
      "Content-Range": `bytes ${params.start}-${params.end}/${params.totalBytes}`,
    },
    body: new Uint8Array(
      params.chunk.buffer as ArrayBuffer,
      params.chunk.byteOffset,
      params.chunk.byteLength,
    ),
    signal: AbortSignal.timeout(DRIVE_CHUNK_UPLOAD_TIMEOUT_MS),
  });

  if (res.status === 308) {
    return {
      done: false,
      rangeEnd: parseDrive308RangeEnd(res.headers.get("range"), params.start),
    };
  }

  if (res.status === 200 || res.status === 201) {
    const data = (await res.json()) as {
      id?: string;
      size?: string;
      mimeType?: string;
      sha256Checksum?: string;
    };
    if (!data.id) {
      throw new Error("Google Drive completed upload without returning a file ID");
    }
    return {
      done: true,
      driveFileId: data.id,
      sizeBytes: Number(data.size ?? params.totalBytes),
      mimeType: data.mimeType || params.mimeType,
      ...(data.sha256Checksum ? { sha256Checksum: data.sha256Checksum } : {}),
    };
  }

  if (res.status === 404 || res.status === 410) {
    throw new DriveSessionExpiredError(
      `Google Drive resumable upload session expired (HTTP ${res.status})`,
    );
  }

  const errText = await res.text().catch(() => "");
  throw new DriveChunkHttpError(
    res.status,
    `Google Drive chunk upload failed (HTTP ${res.status}): ${errText.slice(0, 200)}`,
  );
}

export async function queryDriveResumableUploadOffset(
  uploadUri: string,
  totalBytes: number,
): Promise<
  | { done: false; committedBytes: number }
  | { done: true; driveFileId: string; sizeBytes: number; mimeType: string; sha256Checksum?: string }
> {
  const res = await fetch(uploadUri, {
    method: "PUT",
    headers: {
      "Content-Length": "0",
      "Content-Range": `bytes */${totalBytes}`,
    },
    signal: AbortSignal.timeout(DRIVE_API_TIMEOUT_MS),
  });

  if (res.status === 308) {
    return {
      done: false,
      committedBytes: parseDrive308RangeEnd(res.headers.get("range"), 0) + 1,
    };
  }

  if (res.status === 200 || res.status === 201) {
    const data = (await res.json()) as {
      id?: string;
      size?: string;
      mimeType?: string;
      sha256Checksum?: string;
    };
    if (!data.id) {
      throw new Error("Google Drive completed upload without returning a file ID");
    }
    return {
      done: true,
      driveFileId: data.id,
      sizeBytes: Number(data.size ?? totalBytes),
      mimeType: data.mimeType || "application/octet-stream",
      ...(data.sha256Checksum ? { sha256Checksum: data.sha256Checksum } : {}),
    };
  }

  if (res.status === 404 || res.status === 410) {
    throw new DriveSessionExpiredError(
      `Google Drive resumable upload session expired (HTTP ${res.status})`,
    );
  }

  const errText = await res.text().catch(() => "");
  throw new DriveChunkHttpError(
    res.status,
    `Google Drive offset reconciliation failed (HTTP ${res.status}): ${errText.slice(0, 200)}`,
  );
}

function isTransientDriveUploadError(err: unknown): boolean {
  if (err instanceof DriveSessionExpiredError) return false;
  if (err instanceof DriveChunkHttpError) {
    return TRANSIENT_DRIVE_UPLOAD_STATUSES.has(err.status);
  }
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") return true;
    const withCode = err as Error & { code?: string; cause?: { code?: string } };
    const code = withCode.code ?? withCode.cause?.code;
    if (
      code &&
      [
        "ECONNRESET",
        "ECONNREFUSED",
        "ETIMEDOUT",
        "EPIPE",
        "EAI_AGAIN",
        "ENOTFOUND",
        "UND_ERR_CONNECT_TIMEOUT",
        "UND_ERR_HEADERS_TIMEOUT",
        "UND_ERR_BODY_TIMEOUT",
        "UND_ERR_SOCKET",
      ].includes(code)
    ) {
      return true;
    }
    if (/network|timeout|timed out|socket|fetch failed/i.test(err.message)) {
      return true;
    }
  }
  return false;
}

export async function uploadDriveChunkWithRetry(params: {
  uploadUri: string;
  readSlice: (start: number, end: number) => Promise<Buffer> | Buffer;
  start: number;
  end: number;
  totalBytes: number;
  mimeType: string;
  maxRetries?: number;
}): Promise<
  | { done: false; rangeEnd: number }
  | { done: true; driveFileId: string; sizeBytes: number; mimeType: string; sha256Checksum?: string }
> {
  let offset = params.start;
  const targetEnd = params.end;
  const maxRetries = Math.max(0, params.maxRetries ?? 3);

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** (attempt - 1)));
      try {
        const probe = await queryDriveResumableUploadOffset(params.uploadUri, params.totalBytes);
        if (probe.done) {
          return probe;
        }
        if (probe.committedBytes > targetEnd) {
          return { done: false, rangeEnd: probe.committedBytes - 1 };
        }
        if (probe.committedBytes > offset) {
          offset = probe.committedBytes;
        }
      } catch (probeErr) {
        if (probeErr instanceof DriveSessionExpiredError || !isTransientDriveUploadError(probeErr)) {
          throw probeErr;
        }
      }
    }

    const chunk = await params.readSlice(offset, targetEnd);
    try {
      return await uploadDriveChunk({
        uploadUri: params.uploadUri,
        chunk,
        start: offset,
        end: targetEnd,
        totalBytes: params.totalBytes,
        mimeType: params.mimeType,
      });
    } catch (err) {
      if (!isTransientDriveUploadError(err) || attempt === maxRetries) {
        throw err;
      }
    }
  }

  throw new Error("Google Drive chunk upload failed after retries.");
}

export async function abortDriveResumableUpload(uploadUri: string): Promise<void> {
  try {
    await fetch(uploadUri, {
      method: "DELETE",
      signal: AbortSignal.timeout(DRIVE_API_TIMEOUT_MS),
    });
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

  // Always bound response-header establishment to 15s (even when a caller signal is supplied)
  // while leaving the subsequent large body stream unclipped once headers arrive.
  const connectController = new AbortController();
  const connectTimer = setTimeout(() => connectController.abort(), DRIVE_API_TIMEOUT_MS);
  const combinedSignal = params.signal
    ? AbortSignal.any([params.signal, connectController.signal])
    : connectController.signal;

  try {
    return await driveFetch(
      `${GOOGLE_DRIVE_API_BASE}/files/${encodeURIComponent(params.driveFileId)}?alt=media`,
      {
        method: "GET",
        headers,
        signal: combinedSignal,
      },
      { timeoutMs: null },
    );
  } finally {
    clearTimeout(connectTimer);
  }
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
