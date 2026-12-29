import type { Locale } from "@/lib/i18n/messages";

/** A user is considered online if they sent a heartbeat within the last 2 minutes. */
export const ONLINE_WINDOW_MS = 2 * 60 * 1000;

/** Client heartbeat interval while the browser tab is visible. */
export const HEARTBEAT_INTERVAL_MS = 45 * 1000;

/** Teacher live presence polling interval while the browser tab is visible. */
export const PRESENCE_POLL_INTERVAL_MS = 20 * 1000;

export function isUserOnline(
  lastSeenAt: Date | string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!lastSeenAt) return false;
  const ts = lastSeenAt instanceof Date ? lastSeenAt.getTime() : Date.parse(lastSeenAt);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= ONLINE_WINDOW_MS && ts <= nowMs + 60_000;
}

/** Timestamp just outside the online window so signing out marks a user offline immediately. */
export function offlineTimestamp(nowMs: number = Date.now()): Date {
  return new Date(nowMs - ONLINE_WINDOW_MS - 5_000);
}

export function formatLastSeen(
  lastSeenAt: Date | string | null | undefined,
  locale: Locale = "en",
  nowMs: number = Date.now(),
): string {
  if (!lastSeenAt) {
    return locale === "vi" ? "Chưa hoạt động" : "Not seen yet";
  }
  const ts = lastSeenAt instanceof Date ? lastSeenAt.getTime() : Date.parse(lastSeenAt);
  if (!Number.isFinite(ts)) {
    return locale === "vi" ? "Chưa hoạt động" : "Not seen yet";
  }
  if (isUserOnline(lastSeenAt, nowMs)) {
    return locale === "vi" ? "Đang trực tuyến" : "Online";
  }
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 1) {
    return locale === "vi" ? "Vừa mới" : "Just now";
  }
  if (diffMin < 60) {
    return locale === "vi" ? `${diffMin} phút trước` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return locale === "vi" ? `${diffHr} giờ trước` : `${diffHr}h ago`;
  }
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) {
    return locale === "vi" ? `${diffDay} ngày trước` : `${diffDay}d ago`;
  }
  const diffMo = Math.floor(diffDay / 30);
  return locale === "vi" ? `${diffMo} tháng trước` : `${diffMo}mo ago`;
}
