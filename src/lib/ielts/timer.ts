export const EXAM_GRACE_WINDOW_MS = 10_000;

export function computeExpiry(startedAt: Date, durationSec: number): Date {
  return new Date(startedAt.getTime() + Math.max(1, durationSec) * 1000);
}

export function isWithinDeadline(
  expiresAt: Date | null | undefined,
  mode: string,
  now: Date = new Date(),
  graceMs: number = EXAM_GRACE_WINDOW_MS,
): boolean {
  if (mode === "PRACTICE" || !expiresAt) return true;
  return now.getTime() <= expiresAt.getTime() + graceMs;
}

export function getRemainingSeconds(
  expiresAt: Date | string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  if (!expiresAt || !Number.isFinite(nowMs)) return null;
  const targetMs = typeof expiresAt === "string" ? new Date(expiresAt).getTime() : expiresAt.getTime();
  if (!Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.floor((targetMs - nowMs) / 1000));
}

export function formatCountdown(totalSec: number | null): string {
  if (totalSec == null || !Number.isFinite(totalSec)) return "--:--";
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
