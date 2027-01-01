import path from "node:path";

export function getDatabaseUrl(): string {
  return process.env.DATABASE_URL ?? "file:./data/vibelms.db";
}

export function getDatabaseFilePath(): string {
  const url = getDatabaseUrl();
  if (url.startsWith("file:")) {
    const raw = url.slice(5);
    return path.resolve(/*turbopackIgnore: true*/ process.cwd(), raw);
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

  const appUrl = process.env.APP_URL?.trim().toLowerCase();
  if (appUrl) {
    if (appUrl.startsWith("https://")) return true;
    if (appUrl.startsWith("http://")) return false;
  }

  const domain = process.env.DOMAIN?.trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
  if (domain && domain !== "lms.example.com") {
    const bareHost = domain.replace(/:\d+$/, "");
    if (bareHost !== "localhost" && bareHost !== "127.0.0.1" && bareHost !== "[::1]") {
      return true;
    }
  }

  return false;
}
