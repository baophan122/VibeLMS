import { describe, expect, it } from "vitest";
import {
  computeSessionDurationHours,
  isValidAttendanceStatus,
  summarizeAttendanceForTuition,
  toDateKeyWithOffset,
} from "../../src/lib/classrooms/attendance";

describe("attendance & tuition helpers", () => {
  it("validates attendance statuses strictly", () => {
    expect(isValidAttendanceStatus("PRESENT")).toBe(true);
    expect(isValidAttendanceStatus("LATE")).toBe(true);
    expect(isValidAttendanceStatus("ABSENT")).toBe(true);
    expect(isValidAttendanceStatus("EXCUSED")).toBe(true);
    expect(isValidAttendanceStatus("MAKEUP")).toBe(true);
    expect(isValidAttendanceStatus("UNKNOWN")).toBe(false);
  });

  it("computes session hours from start/end or explicit minute override", () => {
    const start = new Date("2026-12-10T12:00:00Z");
    const end = new Date("2026-12-10T13:30:00Z");
    expect(computeSessionDurationHours(start, end)).toBe(1.5);
    expect(computeSessionDurationHours(start, end, 120)).toBe(2);
    expect(computeSessionDurationHours(start, end, 10)).toBe(0.25);
  });

  it("formats UTC dates with Vietnam timezone offset (UTC+7)", () => {
    // 2026-12-10 18:30 UTC is 2026-12-11 01:30 UTC+7
    expect(toDateKeyWithOffset(new Date("2026-12-10T18:30:00Z"), 420)).toBe("2026-12-11");
    expect(toDateKeyWithOffset(new Date("2026-12-10T12:00:00Z"), 420)).toBe("2026-12-10");
  });

  it("summarizes paid, makeup, and absent attendance into tuition slip sessions", () => {
    const summary = summarizeAttendanceForTuition([
      { dateKey: "2026-12-02", status: "PRESENT", durationHours: 1.5, title: "Lesson 1" },
      { dateKey: "2026-12-04", status: "LATE", durationHours: 1.5, title: "Lesson 2" },
      { dateKey: "2026-12-06", status: "ABSENT", durationHours: 1.5, title: "Lesson 3" },
      { dateKey: "2026-12-08", status: "MAKEUP", durationHours: 1, title: "Makeup" },
      { dateKey: "2026-12-10", status: "EXCUSED", durationHours: 1.5, title: "Excused" },
      // Same-day paid + makeup merges cleanly
      { dateKey: "2026-12-12", status: "PRESENT", durationHours: 1.5, title: "Lesson 4" },
      { dateKey: "2026-12-12", status: "MAKEUP", durationHours: 0.5, title: "Extra 30m" },
    ]);

    expect(summary.totals).toEqual({
      presentCount: 2,
      lateCount: 1,
      makeupCount: 2,
      absentCount: 1,
      excusedCount: 1,
      paidHours: 4.5,
      freeHours: 1.5,
      totalBillableSessions: 4,
    });

    expect(summary.datedSessions).toEqual([
      {
        dateKey: "2026-12-02",
        duration: 1.5,
        free: false,
        extraFreeHours: 0,
        statuses: ["PRESENT"],
        titles: ["Lesson 1"],
      },
      {
        dateKey: "2026-12-04",
        duration: 1.5,
        free: false,
        extraFreeHours: 0,
        statuses: ["LATE"],
        titles: ["Lesson 2"],
      },
      {
        dateKey: "2026-12-08",
        duration: 1,
        free: true,
        extraFreeHours: 0,
        statuses: ["MAKEUP"],
        titles: ["Makeup"],
      },
      {
        dateKey: "2026-12-12",
        duration: 1.5,
        free: false,
        extraFreeHours: 0.5,
        statuses: ["PRESENT", "MAKEUP"],
        titles: ["Lesson 4", "Extra 30m"],
      },
    ]);
  });

  it("counts every billable session when multiple sessions occur on the same calendar date", () => {
    const summary = summarizeAttendanceForTuition([
      { dateKey: "2026-12-15", status: "PRESENT", durationHours: 1.5, title: "Morning Listening" },
      { dateKey: "2026-12-15", status: "LATE", durationHours: 1.5, title: "Afternoon Speaking" },
      { dateKey: "2026-12-16", status: "MAKEUP", durationHours: 1, title: "Makeup 1" },
      { dateKey: "2026-12-16", status: "MAKEUP", durationHours: 1, title: "Makeup 2" },
      { dateKey: "2026-12-17", status: "PRESENT", durationHours: 2, title: "Writing Lab" },
    ]);

    expect(summary.totals.presentCount).toBe(2);
    expect(summary.totals.lateCount).toBe(1);
    expect(summary.totals.makeupCount).toBe(2);
    expect(summary.totals.paidHours).toBe(5);
    expect(summary.totals.freeHours).toBe(2);
    // 2 paid sessions on Dec 15 + 2 makeup sessions on Dec 16 + 1 paid session on Dec 17 = 5
    expect(summary.totals.totalBillableSessions).toBe(5);
    expect(summary.datedSessions).toHaveLength(3);
    expect(summary.datedSessions[0]).toMatchObject({
      dateKey: "2026-12-15",
      duration: 3,
      free: false,
    });
  });
});
