import { describe, it, expect } from "vitest";
import {
  formatFsrsInterval,
  isVocabProgressMastered,
  previewFsrs7Intervals,
  reviewWithFsrs7,
} from "@/lib/vocab/fsrs7";

describe("FSRS-7 dual-trace scheduler", () => {
  it("schedules monotonically increasing intervals from Again to Easy for a new card", async () => {
    const now = new Date("2026-12-27T05:00:00Z");
    const rAgain = await reviewWithFsrs7(null, "c1", 1, now);
    const rHard = await reviewWithFsrs7(null, "c1", 2, now);
    const rGood = await reviewWithFsrs7(null, "c1", 3, now);
    const rEasy = await reviewWithFsrs7(null, "c1", 4, now);

    expect(rGood.stability).toBeGreaterThan(0);
    expect(rGood.stabilityFast).toBeGreaterThan(0);
    expect(rGood.difficulty).toBeGreaterThanOrEqual(1);
    expect(rAgain.dueAt.getTime()).toBeLessThanOrEqual(rHard.dueAt.getTime());
    expect(rHard.dueAt.getTime()).toBeLessThanOrEqual(rGood.dueAt.getTime());
    expect(rGood.dueAt.getTime()).toBeLessThanOrEqual(rEasy.dueAt.getTime());
  });

  it("grows stability over repeated Good reviews and formats previews cleanly", async () => {
    const t0 = new Date("2026-12-01T10:00:00Z");
    const first = await reviewWithFsrs7(null, "c2", 3, t0);
    const second = await reviewWithFsrs7(
      { cardId: "c2", ...first },
      "c2",
      3,
      first.dueAt,
    );
    expect(second.stability).toBeGreaterThan(first.stability);
    expect(second.reps).toBe(2);

    const previews = await previewFsrs7Intervals(null, "c3", t0);
    expect(previews[1]).toBeTruthy();
    expect(previews[3]).toBeTruthy();
    expect(formatFsrsInterval(new Date(t0.getTime() + 10 * 60_000), t0)).toBe("10m");
    expect(formatFsrsInterval(new Date(t0.getTime() + 5 * 86400_000), t0)).toBe("5d");
  });

  it("produces identical interval previews for any unseen card at the same timestamp", async () => {
    const t0 = new Date("2026-12-27T08:00:00Z");
    const p1 = await previewFsrs7Intervals(null, "card_a", t0);
    const p2 = await previewFsrs7Intervals(null, "card_b", t0);
    expect(p1).toEqual(p2);
  });

  it("keeps 1st-sight Easy infrequent (~54d) without immediate mastery until a follow-up recall", async () => {
    const t0 = new Date("2027-01-02T12:00:00Z");
    const firstEasy = await reviewWithFsrs7(null, "c_easy", 4, t0);
    expect(firstEasy.reps).toBe(1);
    expect(firstEasy.state).toBe(2);
    expect(firstEasy.scheduledDays).toBeGreaterThanOrEqual(30);
    expect(firstEasy.isMastered).toBe(false);

    // Legacy DB rows with reps === 1 & isMastered === true also evaluate false
    expect(isVocabProgressMastered({ isMastered: true, reps: 1 })).toBe(false);
    expect(isVocabProgressMastered({ isMastered: true, reps: 2 })).toBe(true);

    // Confirming recall on the follow-up review grants mastery
    const secondGood = await reviewWithFsrs7(
      { cardId: "c_easy", ...firstEasy },
      "c_easy",
      3,
      firstEasy.dueAt,
    );
    expect(secondGood.reps).toBe(2);
    expect(secondGood.isMastered).toBe(true);
  });
});
