import "server-only";
import crypto from "node:crypto";

const JOIN_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateJoinCode(prefix = "ENG", length = 4): string {
  const bytes = crypto.randomBytes(length);
  let suffix = "";
  for (let i = 0; i < length; i++) {
    suffix += JOIN_CODE_CHARS[bytes[i] % JOIN_CODE_CHARS.length];
  }
  return `${prefix}-${suffix}`;
}
