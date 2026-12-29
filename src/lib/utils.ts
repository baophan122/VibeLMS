import crypto from "node:crypto";

export function cn(...classes: Array<string | undefined | null | false>): string {
  return classes.filter(Boolean).join(" ");
}

const JOIN_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateJoinCode(prefix = "ENG", length = 4): string {
  const bytes = crypto.randomBytes(length);
  let suffix = "";
  for (let i = 0; i < length; i++) {
    suffix += JOIN_CODE_CHARS[bytes[i] % JOIN_CODE_CHARS.length];
  }
  return `${prefix}-${suffix}`;
}

export function formatDateShort(
  date: Date | string | null | undefined,
  locale: "en" | "vi" = "en",
  timeZone: string | null = "UTC",
): string {
  if (!date) return locale === "vi" ? "Không có hạn" : "No due date";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  const tzOpt = timeZone ? { timeZone } : {};
  if (locale === "vi") {
    return d.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      ...tzOpt,
    });
  }
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...tzOpt,
  });
}

export function formatDateTime(
  date: Date | string | null | undefined,
  locale: "en" | "vi" = "en",
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  if (locale === "vi") {
    return d.toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export const AVATAR_PALETTE = [
  "#1D4E89",
  "#0E7490",
  "#6D28D9",
  "#047857",
  "#B45309",
  "#BE123C",
] as const;

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}
