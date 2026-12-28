import { describe, expect, it } from "vitest";
import { parseUndoProgressSnapshot } from "@/lib/vocab/undo";

describe("parseUndoProgressSnapshot", () => {
  it("returns missing for null/undefined legacy rows so progress is never wiped", () => {
    expect(parseUndoProgressSnapshot(null)).toEqual({ kind: "missing" });
    expect(parseUndoProgressSnapshot(undefined)).toEqual({ kind: "missing" });
  });

  it("returns none when server recorded JSON null for a new card", () => {
    expect(parseUndoProgressSnapshot("null")).toEqual({ kind: "none" });
  });

  it("validates a legitimate bounded progress snapshot", () => {
    const raw = JSON.stringify({
      stability: 4.5,
      stabilityFast: 2.1,
      difficulty: 5.2,
      state: 2,
      scheduleStatus: "review",
      scheduledDays: 4,
      learningStep: 0,
      reps: 3,
      lapses: 0,
      dueAt: "2026-12-30T12:00:00.000Z",
      lastReviewAt: "2026-12-26T12:00:00.000Z",
      isMastered: false,
    });
    const parsed = parseUndoProgressSnapshot(raw);
    expect(parsed.kind).toBe("snapshot");
    if (parsed.kind === "snapshot") {
      expect(parsed.data.stability).toBe(4.5);
      expect(parsed.data.scheduleStatus).toBe("review");
    }
  });

  it("rejects forged out-of-range values and bad dates", () => {
    expect(
      parseUndoProgressSnapshot(
        JSON.stringify({
          stability: 9_999_999,
          stabilityFast: 1,
          difficulty: 5,
          state: 2,
          scheduleStatus: "review",
          scheduledDays: 10,
          learningStep: 0,
          reps: 1,
          lapses: 0,
          dueAt: "2026-12-30T12:00:00.000Z",
          lastReviewAt: null,
          isMastered: true,
        }),
      ),
    ).toEqual({ kind: "invalid" });

    expect(
      parseUndoProgressSnapshot(
        JSON.stringify({
          stability: 1,
          stabilityFast: 1,
          difficulty: 5,
          state: 1,
          scheduleStatus: "hacked",
          scheduledDays: 1,
          learningStep: 0,
          reps: 1,
          lapses: 0,
          dueAt: "not-a-date",
          lastReviewAt: null,
          isMastered: false,
        }),
      ),
    ).toEqual({ kind: "invalid" });
  });

  it("rejects malformed JSON", () => {
    expect(parseUndoProgressSnapshot("{bad json")).toEqual({ kind: "invalid" });
  });
});
