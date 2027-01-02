import path from "node:path";

export function getDatabaseUrl(): string {
  return process.env.DATABASE_URL ?? "file:./data/vibelms.db";
}

export function getDatabaseFilePath(): string {
  const url = getDatabaseUrl();
  if (url.startsWith("file:")) {
    const raw = (url.slice(5).split("?")[0] ?? "").trim();
    if (raw) {
      return path.resolve(/*turbopackIgnore: true*/ process.cwd(), raw);
    }
  }
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data", "vibelms.db");
}

export function getUploadDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.UPLOAD_DIR ?? "./data/uploads");
}

export function getSessionTtlDays(): number {
  const parsed = Number(process.env.SESSION_TTL_DAYS ?? "7");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 7;
}

export function isCookieSecure(): boolean {
  const explicit = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (explicit === "true") return true;
  if (explicit === "false") return false;

  if (process.env.NODE_ENV !== "production") {
    return false;
  }

  const domain = process.env.DOMAIN?.trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
  const hasRealNonLocalDomain = Boolean(
    domain &&
      domain !== "lms.example.com" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(domain.replace(/:\d+$/, "")),
  );

  const appUrl = process.env.APP_URL?.trim().toLowerCase().replace(/\/+$/, "");
  const isPlaceholderAppUrl =
    appUrl === "https://lms.example.com" || appUrl === "http://lms.example.com";
  if (appUrl && !(hasRealNonLocalDomain && isPlaceholderAppUrl)) {
    if (appUrl.startsWith("https://")) return true;
    if (appUrl.startsWith("http://")) return false;
  }

  if (hasRealNonLocalDomain) {
    return true;
  }

  return false;
}
