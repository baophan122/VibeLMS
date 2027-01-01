import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDatabaseFilePath, getDatabaseUrl } from "@/lib/env";

const PREFIX = "enc:v1:";

const globalForSecretBox = globalThis as typeof globalThis & {
  __vibeSecretBoxKeyMaterial?: string | null;
};

function getSecretKeyFilePath(): string {
  return path.join(path.dirname(getDatabaseFilePath()), ".secret-key");
}

function getOrCreatePersistedKeyMaterial(forEncrypt: boolean): string | null {
  if (globalForSecretBox.__vibeSecretBoxKeyMaterial) {
    return globalForSecretBox.__vibeSecretBoxKeyMaterial;
  }

  const keyPath = getSecretKeyFilePath();
  try {
    const existing = fs.readFileSync(keyPath, "utf8").trim();
    if (existing.length >= 32) {
      globalForSecretBox.__vibeSecretBoxKeyMaterial = existing;
      return existing;
    }
  } catch {
    // Key file not created yet — only create when encrypting.
  }

  if (!forEncrypt) {
    return null;
  }

  const generated = crypto.randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(path.dirname(keyPath), { recursive: true });
    fs.writeFileSync(keyPath, `${generated}\n`, { encoding: "utf8", mode: 0o600, flag: "wx" });
    globalForSecretBox.__vibeSecretBoxKeyMaterial = generated;
    return generated;
  } catch (writeErr) {
    // Another worker may have just created the file concurrently; re-read it.
    try {
      const raced = fs.readFileSync(keyPath, "utf8").trim();
      if (raced.length >= 32) {
        globalForSecretBox.__vibeSecretBoxKeyMaterial = raced;
        return raced;
      }
    } catch {
      // Fall through and refuse ephemeral in-memory key that would lose secrets on restart.
    }
    throw new Error(
      `Unable to persist encryption key at ${keyPath}. Set DRIVE_ENCRYPTION_KEY in environment or ensure the data directory is writable.`,
      { cause: writeErr },
    );
  }
}

export function isUsingDedicatedEncryptionKey(): boolean {
  return Boolean(
    process.env.DRIVE_ENCRYPTION_KEY?.trim() || process.env.SESSION_SECRET?.trim(),
  );
}

function deriveKeyForEncrypt(): Buffer {
  const material =
    process.env.DRIVE_ENCRYPTION_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    getOrCreatePersistedKeyMaterial(true);
  if (!material) {
    throw new Error("Encryption key material is unavailable.");
  }
  return crypto.createHash("sha256").update(material, "utf8").digest();
}

function deriveKeyForDecrypt(): Buffer | null {
  const material =
    process.env.DRIVE_ENCRYPTION_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    getOrCreatePersistedKeyMaterial(false);
  if (!material) return null;
  return crypto.createHash("sha256").update(material, "utf8").digest();
}

function deriveLegacyKey(): Buffer {
  return crypto
    .createHash("sha256")
    .update(`vibelms-secret-box:${getDatabaseUrl()}`, "utf8")
    .digest();
}

function decryptWithKey(key: Buffer, iv: Buffer, tag: Buffer, data: Buffer): string {
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function encryptSecret(plaintext: string): string {
  const clean = plaintext.trim();
  if (!clean) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKeyForEncrypt(), iv);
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
    const primaryKey = deriveKeyForDecrypt();
    if (primaryKey) {
      try {
        return decryptWithKey(primaryKey, iv, tag, data);
      } catch {
        // Fall through to legacy key fallback.
      }
    }
    // Seamless read fallback for ciphertexts encrypted before .secret-key was introduced.
    return decryptWithKey(deriveLegacyKey(), iv, tag, data);
  } catch {
    return "";
  }
}
