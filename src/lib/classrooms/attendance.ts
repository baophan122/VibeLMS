export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "LATE",
  "ABSENT",
  "EXCUSED",
  "MAKEUP",
] as const;

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export function isValidAttendanceStatus(value: string): value is AttendanceStatus {
  return (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

/**
 * Computes session duration in hours rounded to 2 decimals (minimum 0.25h).
 */
export function computeSessionDurationHours(
  startsAt: Date,
  endsAt: Date,
  overrideMinutes?: number | null,
): number {
  const mins =
    typeof overrideMinutes === "number" && overrideMinutes > 0
      ? overrideMinutes
      : Math.max(15, Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000));
  return Math.max(0.25, Math.round((mins / 60) * 100) / 100);
}

export interface AttendanceTuitionRecord {
  dateKey: string; // YYYY-MM-DD
  status: AttendanceStatus;
  durationHours: number;
  title: string;
}

export interface TuitionAttendanceSummary {
  datedSessions: Array<{
    dateKey: string;
    duration: number;
    free: boolean;
    extraFreeHours: number;
    statuses: AttendanceStatus[];
    titles: string[];
  }>;
  totals: {
    presentCount: number;
    lateCount: number;
    makeupCount: number;
    absentCount: number;
    excusedCount: number;
    paidHours: number;
    freeHours: number;
    totalBillableSessions: number;
  };
}

/**
 * Aggregates attendance records for a month into dated session entries compatible
 * with the Tuition Slip Generator's sessionMap format.
 * - PRESENT / LATE -> paid session
 * - MAKEUP -> free makeup session
 * - ABSENT / EXCUSED -> excluded from billable dates, still counted in totals
 */
export function summarizeAttendanceForTuition(
  records: AttendanceTuitionRecord[],
): TuitionAttendanceSummary {
  let presentCount = 0;
  let lateCount = 0;
  let makeupCount = 0;
  let absentCount = 0;
  let excusedCount = 0;
  let paidHours = 0;
  let freeHours = 0;

  const byDate = new Map<
    string,
    {
      paidHours: number;
      freeHours: number;
      paidSessionCount: number;
      freeSessionCount: number;
      statuses: AttendanceStatus[];
      titles: string[];
    }
  >();

  for (const r of records) {
    if (r.status === "PRESENT") presentCount++;
    else if (r.status === "LATE") lateCount++;
    else if (r.status === "MAKEUP") makeupCount++;
    else if (r.status === "ABSENT") absentCount++;
    else if (r.status === "EXCUSED") excusedCount++;

    if (r.status === "ABSENT" || r.status === "EXCUSED") continue;

    const existing = byDate.get(r.dateKey) ?? {
      paidHours: 0,
      freeHours: 0,
      paidSessionCount: 0,
      freeSessionCount: 0,
      statuses: [],
      titles: [],
    };
    if (r.status === "MAKEUP") {
      existing.freeHours += r.durationHours;
      existing.freeSessionCount += 1;
      freeHours += r.durationHours;
    } else {
      existing.paidHours += r.durationHours;
      existing.paidSessionCount += 1;
      paidHours += r.durationHours;
    }
    existing.statuses.push(r.status);
    existing.titles.push(r.title);
    byDate.set(r.dateKey, existing);
  }

  let totalBillableSessions = 0;
  const datedSessions = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, agg]) => {
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const isFreeOnly = agg.paidHours === 0 && agg.freeHours > 0;
      totalBillableSessions +=
        agg.paidSessionCount > 0 ? agg.paidSessionCount : agg.freeSessionCount;
      return {
        dateKey,
        duration: round2(isFreeOnly ? agg.freeHours : agg.paidHours),
        free: isFreeOnly,
        extraFreeHours: isFreeOnly ? 0 : round2(agg.freeHours),
        statuses: agg.statuses,
        titles: agg.titles,
      };
    });

  return {
    datedSessions,
    totals: {
      presentCount,
      lateCount,
      makeupCount,
      absentCount,
      excusedCount,
      paidHours: Math.round(paidHours * 100) / 100,
      freeHours: Math.round(freeHours * 100) / 100,
      totalBillableSessions,
    },
  };
}

/**
 * Formats a UTC Date into YYYY-MM-DD using the given timezone offset in minutes
 * (defaults to UTC+7 / Asia/Ho_Chi_Minh = 420 minutes).
 */
export function toDateKeyWithOffset(date: Date, offsetMinutes = 420): string {
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
