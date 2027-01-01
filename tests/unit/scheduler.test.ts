import { describe, expect, it } from "vitest";
import {
  buildSessionOccurrences,
  getMonthCalendarCells,
  sanitizeMeetingUrl,
  toLocalDateKey,
} from "@/lib/classrooms/scheduler";
import { formatDateShort } from "@/lib/utils";

describe("classroom scheduler helpers", () => {
  it("validates and normalizes meeting URLs while rejecting unsafe schemes", () => {
    expect(sanitizeMeetingUrl("")).toEqual({ ok: true, url: null });
    expect(sanitizeMeetingUrl("   ")).toEqual({ ok: true, url: null });
    expect(sanitizeMeetingUrl("https://meet.google.com/abc-defg-hij")).toEqual({
      ok: true,
      url: "https://meet.google.com/abc-defg-hij",
    });
    expect(sanitizeMeetingUrl("zoom.us/j/123456789")).toEqual({
      ok: true,
      url: "https://zoom.us/j/123456789",
    });
    expect(sanitizeMeetingUrl("javascript:alert(1)").ok).toBe(false);
    expect(sanitizeMeetingUrl("data:text/html,<script>alert(1)</script>").ok).toBe(false);
    expect(sanitizeMeetingUrl("not a url").ok).toBe(false);
  });

  it("builds single and weekly repeating session occurrences and rejects inverted ranges", () => {
    const start = new Date("2026-12-29T10:00:00Z");
    const end = new Date("2026-12-29T11:30:00Z");

    expect(buildSessionOccurrences({ startsAt: end, endsAt: start }).ok).toBe(false);
    expect(buildSessionOccurrences({ startsAt: start, endsAt: start }).ok).toBe(false);

    const single = buildSessionOccurrences({ startsAt: start, endsAt: end, repeatWeeks: 1 });
    expect(single.ok).toBe(true);
    if (single.ok) {
      expect(single.occurrences).toHaveLength(1);
    }

    const weekly = buildSessionOccurrences({ startsAt: start, endsAt: end, repeatWeeks: 4 });
    expect(weekly.ok).toBe(true);
    if (weekly.ok) {
      expect(weekly.occurrences).toHaveLength(4);
      expect(weekly.occurrences[1].startsAt.toISOString()).toBe("2027-01-05T10:00:00.000Z");
      expect(weekly.occurrences[3].endsAt.toISOString()).toBe("2027-01-19T11:30:00.000Z");
    }

    // Calendar-day recurrence preserves local wall-clock time across DST boundaries
    const dstStart = new Date(2026, 2, 1, 9, 30, 0, 0);
    const dstEnd = new Date(2026, 2, 1, 11, 0, 0, 0);
    const dstWeekly = buildSessionOccurrences({ startsAt: dstStart, endsAt: dstEnd, repeatWeeks: 4 });
    expect(dstWeekly.ok).toBe(true);
    if (dstWeekly.ok) {
      for (const occ of dstWeekly.occurrences) {
        expect(occ.startsAt.getHours()).toBe(9);
        expect(occ.startsAt.getMinutes()).toBe(30);
        expect(occ.endsAt.getTime() - occ.startsAt.getTime()).toBe(90 * 60_000);
      }
    }
  });

  it("builds Monday-first month calendar grids", () => {
    // December 2026 starts on Tuesday (offset 1 from Monday) and has 31 days
    const cells = getMonthCalendarCells(2026, 11);
    expect(cells).toHaveLength(35);
    expect(cells[0].dateKey).toBe("2026-11-30");
    expect(cells[0].inCurrentMonth).toBe(false);
    expect(cells[1].dateKey).toBe("2026-12-01");
    expect(cells[1].inCurrentMonth).toBe(true);
    expect(toLocalDateKey(new Date(2026, 11, 29))).toBe("2026-12-29");

    // DST transition month (March 2026) remains contiguous and exact
    const marCells = getMonthCalendarCells(2026, 2);
    expect(marCells).toHaveLength(42);
    expect(marCells.filter((c) => c.inCurrentMonth)).toHaveLength(31);
    expect(marCells.find((c) => c.dateKey === "2026-03-01")?.inCurrentMonth).toBe(true);
    expect(marCells.find((c) => c.dateKey === "2026-03-31")?.inCurrentMonth).toBe(true);
  });

  it("formats dates deterministically in UTC by default to avoid SSR hydration drift", () => {
    const lateUtc = "2026-12-29T23:30:00.000Z";
    expect(formatDateShort(lateUtc, "en")).toBe("Dec 29, 2026");
    expect(formatDateShort(lateUtc, "en", "UTC")).toBe("Dec 29, 2026");
    expect(formatDateShort(lateUtc, "en", "Asia/Ho_Chi_Minh")).toBe("Dec 30, 2026");
  });
});
