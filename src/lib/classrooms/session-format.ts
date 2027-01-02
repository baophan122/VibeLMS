import type { AttendanceStatus } from "@/lib/classrooms/attendance";
import type { Messages } from "@/lib/i18n/messages";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function toInputDate(d: Date, useUtc = false): string {
  const y = useUtc ? d.getUTCFullYear() : d.getFullYear();
  const m = (useUtc ? d.getUTCMonth() : d.getMonth()) + 1;
  const day = useUtc ? d.getUTCDate() : d.getDate();
  return `${y}-${pad2(m)}-${pad2(day)}`;
}

export function toInputTime(d: Date, useUtc = false): string {
  const h = useUtc ? d.getUTCHours() : d.getHours();
  const min = useUtc ? d.getUTCMinutes() : d.getMinutes();
  return `${pad2(h)}:${pad2(min)}`;
}

export function formatMonthTitle(
  year: number,
  monthIndex: number,
  locale: "en" | "vi",
): string {
  const tag = locale === "vi" ? "vi-VN" : "en-US";
  return new Intl.DateTimeFormat(tag, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthIndex, 1)));
}

export function formatSessionTimeRange(
  startsAtIso: string,
  endsAtIso: string,
  locale: "en" | "vi",
  useUtc = false,
): string {
  const s = new Date(startsAtIso);
  const e = new Date(endsAtIso);
  const tag = locale === "vi" ? "vi-VN" : "en-US";
  const fmt = new Intl.DateTimeFormat(tag, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...(useUtc ? { timeZone: "UTC" } : {}),
  });
  return `${fmt.format(s)} – ${fmt.format(e)}`;
}

export function getAttendanceBadgeMeta(
  status: AttendanceStatus | null | undefined,
  attendanceMsgs: Messages["attendance"],
): { text: string; variation?: "success" | "warning" | "error" | "info" } | null {
  if (!status) return null;
  if (status === "PRESENT") return { text: attendanceMsgs.statusPresent, variation: "success" };
  if (status === "LATE") return { text: attendanceMsgs.statusLate, variation: "warning" };
  if (status === "MAKEUP") return { text: attendanceMsgs.statusMakeup, variation: "info" };
  if (status === "ABSENT") return { text: attendanceMsgs.statusAbsent, variation: "error" };
  return { text: attendanceMsgs.statusExcused };
}
