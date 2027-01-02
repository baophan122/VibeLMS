import { describe, expect, it } from "vitest";
import { computeStudyStreaks, getVocabLogLookbackDate } from "@/lib/vocab/streak";

describe("vocabulary study streak and 12-week heatmap", () => {
  it("computes current streak, longest streak, and 84-day grid", () => {
    const today = new Date("2026-12-28T12:00:00Z");
    const reviews = [
      // Earlier 4-day streak
      new Date("2026-12-01T10:00:00Z"),
      new Date("2026-12-02T10:00:00Z"),
      new Date("2026-12-03T10:00:00Z"),
      new Date("2026-12-04T10:00:00Z"),
      // Current 3-day streak ending today
      new Date("2026-12-26T09:00:00Z"),
      new Date("2026-12-27T09:00:00Z"),
      new Date("2026-12-28T09:00:00Z"),
      new Date("2026-12-28T11:00:00Z"),
    ];
    const stats = computeStudyStreaks(reviews, today, 84);
    expect(stats.heatmap).toHaveLength(84);
    expect(stats.currentStreak).toBe(3);
    expect(stats.longestStreak).toBe(4);
    expect(stats.totalReviews).toBe(8);
    expect(stats.heatmap.at(-1)).toEqual({ dateKey: "2026-12-28", count: 2, level: 1 });
    // Learning rates across 3d (Dec 26-28: 4 reviews, 3/3 active), 7d (4 reviews, 3/7 active), 30d (8 reviews, 7/30 active)
    expect(stats.learningRates.d3).toEqual({
      days: 3,
      reviews: 4,
      activeDays: 3,
      perDay: 1.3,
      consistencyPct: 100,
    });
    expect(stats.learningRates.d7).toEqual({
      days: 7,
      reviews: 4,
      activeDays: 3,
      perDay: 0.6,
      consistencyPct: 43,
    });
    expect(stats.learningRates.d30).toEqual({
      days: 30,
      reviews: 8,
      activeDays: 7,
      perDay: 0.3,
      consistencyPct: 23,
    });
  });

  it("keeps current streak alive if yesterday was studied and today is still empty", () => {
    const today = new Date("2026-12-28T12:00:00Z");
    const stats = computeStudyStreaks(
      [new Date("2026-12-26T08:00:00Z"), new Date("2026-12-27T08:00:00Z")],
      today,
      14,
    );
    expect(stats.currentStreak).toBe(2);
    expect(stats.longestStreak).toBe(2);
  });

  it("supports bounded lookback queries with exact totalReviewsOverride", () => {
    const today = new Date("2026-12-28T12:00:00Z");
    const cutoff = getVocabLogLookbackDate(today, 90);
    expect(cutoff.toISOString()).toBe("2026-09-29T12:00:00.000Z");

    const stats = computeStudyStreaks([today], today, 84, 420);
    expect(stats.totalReviews).toBe(420);
    expect(stats.currentStreak).toBe(1);
  });

  it("buckets reviews across local midnight in Asia/Ho_Chi_Minh (16:59Z vs 17:00Z)", () => {
    // 16:59:59Z on Dec 28 = 23:59:59 Dec 28 in Asia/Ho_Chi_Minh (UTC+7)
    // 17:00:00Z on Dec 28 = 00:00:00 Dec 29 in Asia/Ho_Chi_Minh (UTC+7)
    const today = new Date("2026-12-28T17:30:00Z"); // Dec 29 in UTC+7
    const reviews = [
      new Date("2026-12-28T16:59:59Z"), // Dec 28 in UTC+7
      new Date("2026-12-28T17:00:00Z"), // Dec 29 in UTC+7
    ];
    const stats = computeStudyStreaks(reviews, today, 3, undefined, "Asia/Ho_Chi_Minh");
    expect(stats.currentStreak).toBe(2);
    expect(stats.longestStreak).toBe(2);
    expect(stats.heatmap).toEqual([
      { dateKey: "2026-12-27", count: 0, level: 0 },
      { dateKey: "2026-12-28", count: 1, level: 1 },
      { dateKey: "2026-12-29", count: 1, level: 1 },
    ]);
  });

  it("preserves exact civil calendar days across DST transitions in America/New_York", () => {
    // Spring forward: 2026-03-08 (23h day)
    const springToday = new Date("2026-03-09T18:00:00Z"); // 2026-03-09 14:00 EDT
    const springReviews = [
      new Date("2026-03-07T18:00:00Z"), // 2026-03-07 EST
      new Date("2026-03-08T18:00:00Z"), // 2026-03-08 EDT
      new Date("2026-03-09T18:00:00Z"), // 2026-03-09 EDT
    ];
    const springStats = computeStudyStreaks(springReviews, springToday, 4, undefined, "America/New_York");
    expect(springStats.heatmap.map((d) => d.dateKey)).toEqual([
      "2026-03-06",
      "2026-03-07",
      "2026-03-08",
      "2026-03-09",
    ]);
    expect(springStats.currentStreak).toBe(3);

    // Fall back: 2026-11-01 (25h day)
    const fallToday = new Date("2026-11-02T18:00:00Z"); // 2026-11-02 13:00 EST
    const fallReviews = [
      new Date("2026-10-31T18:00:00Z"), // 2026-10-31 EDT
      new Date("2026-11-01T18:00:00Z"), // 2026-11-01 EST
      new Date("2026-11-02T18:00:00Z"), // 2026-11-02 EST
    ];
    const fallStats = computeStudyStreaks(fallReviews, fallToday, 4, undefined, "America/New_York");
    expect(fallStats.heatmap.map((d) => d.dateKey)).toEqual([
      "2026-10-31",
      "2026-11-01",
      "2026-11-02",
    ].length ? ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"] : []);
    expect(fallStats.currentStreak).toBe(3);
  });
});
