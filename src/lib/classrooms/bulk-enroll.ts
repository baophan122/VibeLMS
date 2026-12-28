import crypto from "node:crypto";

export interface BulkEnrollRow {
  name: string;
  email: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Parses lines like:
 *   "Minh Nguyen, minh@school.edu"
 *   "Elena Morales\telena@school.edu"
 *   "student@school.edu"
 */
export function parseBulkEnrollText(raw: string): {
  rows: BulkEnrollRow[];
  errors: string[];
} {
  const lines = (raw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const rows: BulkEnrollRow[] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    const parts = line.includes("\t")
      ? line.split("\t")
      : line.includes(",")
        ? line.split(",")
        : [line];

    let name = "";
    let email = "";
    if (parts.length >= 2) {
      const a = parts[0].trim();
      const b = parts[1].trim();
      if (EMAIL_RE.test(a) && !EMAIL_RE.test(b)) {
        email = a.toLowerCase();
        name = b;
      } else {
        name = a;
        email = b.toLowerCase();
      }
    } else {
      email = parts[0].trim().toLowerCase();
      name = email.split("@")[0].replace(/[._-]+/g, " ");
      name = name.replace(/\b\w/g, (c) => c.toUpperCase());
    }

    if (!EMAIL_RE.test(email)) {
      errors.push(`Line ${idx + 1}: invalid email "${line}"`);
      return;
    }
    if (seen.has(email)) return;
    seen.add(email);
    rows.push({
      name: (name || email.split("@")[0]).slice(0, 80),
      email,
    });
  });

  return { rows, errors };
}

export function generateTempPassword(length = 12): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}
