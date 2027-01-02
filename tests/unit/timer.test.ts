import { describe, it, expect } from "vitest";
import { computeExpiry, isWithinDeadline, formatCountdown, getRemainingSeconds } from "@/lib/ielts/timer";

describe("IELTS authoritative timer", () => {
  it("computes expiry and enforces grace window in EXAM mode", () => {
    const start = new Date("2026-01-01T10:00:00Z");
    const expiry = computeExpiry(start, 3600);
    expect(expiry.toISOString()).toBe("2026-01-01T11:00:00.000Z");

    expect(isWithinDeadline(expiry, "EXAM", new Date("2026-01-01T10:59:59Z"))).toBe(true);
    expect(isWithinDeadline(expiry, "EXAM", new Date("2026-01-01T11:00:09Z"))).toBe(true);
    expect(isWithinDeadline(expiry, "EXAM", new Date("2026-01-01T11:00:15Z"))).toBe(false);
  });

  it("bypasses deadline check in PRACTICE mode", () => {
    const expired = new Date("2020-01-01T00:00:00Z");
    expect(isWithinDeadline(expired, "PRACTICE", new Date("2026-01-01T00:00:00Z"))).toBe(true);
  });

  it("formats countdown cleanly", () => {
    expect(formatCountdown(65)).toBe("01:05");
    expect(formatCountdown(3661)).toBe("1:01:01");
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(null)).toBe("--:--");
    expect(getRemainingSeconds("2026-01-01T10:01:00Z", new Date("2026-01-01T10:00:00Z").getTime())).toBe(60);
  });

  it("guards against invalid dates and non-finite numbers", () => {
    expect(getRemainingSeconds("not-a-valid-date")).toBeNull();
    expect(getRemainingSeconds(new Date("invalid"))).toBeNull();
    expect(getRemainingSeconds("2026-01-01T10:01:00Z", Number.NaN)).toBeNull();
    expect(getRemainingSeconds("2026-01-01T10:01:00Z", Number.POSITIVE_INFINITY)).toBeNull();
    expect(formatCountdown(Number.NaN)).toBe("--:--");
    expect(formatCountdown(Number.POSITIVE_INFINITY)).toBe("--:--");
    expect(formatCountdown(Number.NEGATIVE_INFINITY)).toBe("--:--");
  });
});
