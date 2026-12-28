import { describe, expect, it } from "vitest";
import { computeStudyStreaks } from "@/lib/vocab/streak";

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
});
