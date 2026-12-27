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
  return process.env.COOKIE_SECURE === "true";
}
