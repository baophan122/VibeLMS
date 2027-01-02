export const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";

const dtfDateKeyCache = new Map<string, Intl.DateTimeFormat>();
const dtfWallClockCache = new Map<string, Intl.DateTimeFormat>();

function getDateKeyFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = dtfDateKeyCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dtfDateKeyCache.set(timeZone, fmt);
  }
  return fmt;
}

function getWallClockFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = dtfWallClockCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    dtfWallClockCache.set(timeZone, fmt);
  }
  return fmt;
}

export function isValidIanaTimeZone(tz: string): boolean {
  if (typeof tz !== "string") return false;
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function resolveSafeTimeZone(timeZone?: string | null): string {
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    return timeZone.trim();
  }
  return DEFAULT_TIMEZONE;
}

export function formatDateKeyInTimeZone(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  const safeTz = resolveSafeTimeZone(timeZone);
  const parts = getDateKeyFormatter(safeTz).formatToParts(date);
  let year = "";
  let month = "";
  let day = "";
  for (const p of parts) {
    if (p.type === "year") year = p.value;
    else if (p.type === "month") month = p.value;
    else if (p.type === "day") day = p.value;
  }
  return `${year}-${month}-${day}`;
}

function getTimeZoneOffsetMs(utcSecondAlignedMs: number, timeZone: string): number {
  const parts = getWallClockFormatter(timeZone).formatToParts(new Date(utcSecondAlignedMs));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const p of parts) {
    if (p.type === "year") year = Number(p.value);
    else if (p.type === "month") month = Number(p.value);
    else if (p.type === "day") day = Number(p.value);
    else if (p.type === "hour") hour = Number(p.value) % 24;
    else if (p.type === "minute") minute = Number(p.value);
    else if (p.type === "second") second = Number(p.value);
  }
  const wallAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  return wallAsUtcMs - utcSecondAlignedMs;
}

/**
 * Returns the exact UTC Date corresponding to 00:00:00.000 on `date`'s
 * calendar day in `timeZone`, accounting for DST transitions.
 */
export function getStartOfDayInTimeZone(date: Date, timeZone = DEFAULT_TIMEZONE): Date {
  const safeTz = resolveSafeTimeZone(timeZone);
  const dateKey = formatDateKeyInTimeZone(date, safeTz);
  const [y, m, d] = dateKey.split("-").map(Number);
  const targetUtcMidnightMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0);

  const offset1 = getTimeZoneOffsetMs(targetUtcMidnightMs, safeTz);
  const cand1 = targetUtcMidnightMs - offset1;
  const offset2 = getTimeZoneOffsetMs(cand1, safeTz);
  const cand2 = targetUtcMidnightMs - offset2;

  if (cand1 === cand2) {
    return new Date(cand2);
  }
  // Handle spring-forward edge cases where 00:00 itself was skipped
  if (formatDateKeyInTimeZone(new Date(cand2), safeTz) === dateKey) {
    return new Date(cand2);
  }
  return new Date(cand1);
}
