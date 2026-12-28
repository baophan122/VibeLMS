import { describe, expect, it } from "vitest";
import {
  chooseLearnFormat,
  computeLearnRating,
  formatReviewInterval,
} from "../../src/lib/vocab/learn-srs";

describe("chooseLearnFormat", () => {
  it("starts new cards with multiple choice and graduates reviewed cards to typed recall", () => {
    expect(chooseLearnFormat(0, false, 10)).toBe("mcq");
    expect(chooseLearnFormat(1, false, 10)).toBe("typed");
    expect(chooseLearnFormat(4, false, 10)).toBe("typed");
  });

  it("steps missed cards back down to multiple choice", () => {
    expect(chooseLearnFormat(3, true, 10)).toBe("mcq");
  });

  it("uses typed recall when a deck has fewer than 2 cards", () => {
    expect(chooseLearnFormat(0, false, 1)).toBe("typed");
    expect(chooseLearnFormat(2, true, 1)).toBe("typed");
  });
});

describe("computeLearnRating", () => {
  it("rates incorrect answers as Again (1) regardless of speed or format", () => {
    expect(computeLearnRating({ correct: false, format: "mcq", responseMs: 1200, reps: 0 })).toBe(1);
    expect(computeLearnRating({ correct: false, format: "typed", responseMs: 4000, reps: 3 })).toBe(1);
  });

  it("rates multiple choice answers as Good (3) or Hard (2) when slow", () => {
    expect(computeLearnRating({ correct: true, format: "mcq", responseMs: 3000, reps: 0 })).toBe(3);
    expect(computeLearnRating({ correct: true, format: "mcq", responseMs: 10000, reps: 2 })).toBe(3);
    expect(computeLearnRating({ correct: true, format: "mcq", responseMs: 12500, reps: 2 })).toBe(2);
  });

  it("rates typed recall answers across Easy (4), Good (3), and Hard (2)", () => {
    expect(computeLearnRating({ correct: true, format: "typed", responseMs: 4500, reps: 2 })).toBe(4);
    expect(computeLearnRating({ correct: true, format: "typed", responseMs: 4500, reps: 0 })).toBe(3);
    expect(computeLearnRating({ correct: true, format: "typed", responseMs: 9000, reps: 2 })).toBe(3);
    expect(computeLearnRating({ correct: true, format: "typed", responseMs: 18000, reps: 2 })).toBe(2);
  });
});

describe("formatReviewInterval", () => {
  const base = Date.parse("2026-12-28T12:00:00Z");

  it("formats minutes, hours, days, months, and years in EN and VI", () => {
    expect(formatReviewInterval(new Date(base + 10 * 60_000).toISOString(), "en", base)).toBe("10m");
    expect(formatReviewInterval(new Date(base + 10 * 60_000).toISOString(), "vi", base)).toBe("10 phút");
    expect(formatReviewInterval(new Date(base + 4 * 3_600_000).toISOString(), "en", base)).toBe("4h");
    expect(formatReviewInterval(new Date(base + 4 * 86_400_000).toISOString(), "en", base)).toBe("4d");
    expect(formatReviewInterval(new Date(base + 4 * 86_400_000).toISOString(), "vi", base)).toBe("4 ngày");
    expect(formatReviewInterval(new Date(base + 45 * 86_400_000).toISOString(), "en", base)).toBe("1.5mo");
    expect(formatReviewInterval(new Date(base + 400 * 86_400_000).toISOString(), "vi", base)).toBe("1.1 năm");
  });
});
