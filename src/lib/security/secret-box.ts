import crypto from "node:crypto";
import { getDatabaseUrl } from "@/lib/env";

const PREFIX = "enc:v1:";

function deriveKey(): Buffer {
  const material =
    process.env.DRIVE_ENCRYPTION_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    `vibelms-secret-box:${getDatabaseUrl()}`;
  return crypto.createHash("sha256").update(material, "utf8").digest();
}

export function encryptSecret(plaintext: string): string {
  const clean = plaintext.trim();
  if (!clean) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKey(), iv);
  const encrypted = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(stored: string | null | undefined): string {
  if (!stored) return "";
  if (!stored.startsWith(PREFIX)) return stored.trim();
  const body = stored.slice(PREFIX.length);
  const parts = body.split(".");
  if (parts.length !== 3) return "";
  try {
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const data = Buffer.from(parts[2], "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
