import { describe, expect, it } from "vitest";
import {
  computeScopedSectionDurationSec,
  filterSectionsForAttempt,
  parseSelectedGroupIds,
  resolveSelectedGroupIds,
} from "@/lib/ielts/attempt-scope";

const SAMPLE_SECTIONS = [
  {
    skill: "LISTENING",
    durationSec: 1800,
    groups: [
      { id: "l-p1", questionCount: 10 },
      { id: "l-p2", questionCount: 10 },
      { id: "l-p3", questionCount: 10 },
      { id: "l-p4", questionCount: 10 },
    ],
  },
  {
    skill: "READING",
    durationSec: 3600,
    groups: [
      { id: "r-p1", questionCount: 13 },
      { id: "r-p2", questionCount: 13 },
      { id: "r-p3", questionCount: 14 },
    ],
  },
  {
    skill: "WRITING",
    durationSec: 3600,
    groups: [
      { id: "w-t1", questionCount: 1, promptMeta: { recommendedMinutes: 20 } },
      { id: "w-t2", questionCount: 1, promptMeta: { recommendedMinutes: 40 } },
    ],
  },
  {
    skill: "SPEAKING",
    durationSec: 840,
    groups: [
      { id: "s-p1", questionCount: 3 },
      { id: "s-p2", questionCount: 1 },
      { id: "s-p3", questionCount: 3 },
    ],
  },
];

describe("IELTS partial section/part attempt scoping", () => {
  it("normalizes null or full group selection to non-partial full test", () => {
    expect(resolveSelectedGroupIds(SAMPLE_SECTIONS, null)).toEqual({
      ok: true,
      isPartial: false,
      selectedGroupIds: null,
    });

    const allIds = SAMPLE_SECTIONS.flatMap((s) => s.groups.map((g) => g.id));
    expect(resolveSelectedGroupIds(SAMPLE_SECTIONS, [...allIds].reverse())).toEqual({
      ok: true,
      isPartial: false,
      selectedGroupIds: null,
    });
  });

  it("rejects empty arrays and unknown group IDs", () => {
    const empty = resolveSelectedGroupIds(SAMPLE_SECTIONS, []);
    expect(empty.ok).toBe(false);

    const unknown = resolveSelectedGroupIds(SAMPLE_SECTIONS, ["l-p1", "non-existent"]);
    expect(unknown.ok).toBe(false);
  });

  it("deduplicates and preserves canonical section/part order for partial selections", () => {
    const res = resolveSelectedGroupIds(SAMPLE_SECTIONS, ["r-p3", "l-p2", "l-p2", "l-p4"]);
    expect(res).toEqual({
      ok: true,
      isPartial: true,
      selectedGroupIds: ["l-p2", "l-p4", "r-p3"],
    });
  });

  it("scales durations realistically for Listening, Reading, and Writing partial selections", () => {
    // Listening: 2 of 4 parts (20/40Q) -> 15 min (900s)
    expect(
      computeScopedSectionDurationSec(SAMPLE_SECTIONS[0], [
        SAMPLE_SECTIONS[0].groups[1],
        SAMPLE_SECTIONS[0].groups[3],
      ]),
    ).toBe(900);

    // Reading: Passage 1 only (13/40Q of 60m) -> 20 min (1200s)
    expect(
      computeScopedSectionDurationSec(SAMPLE_SECTIONS[1], [SAMPLE_SECTIONS[1].groups[0]]),
    ).toBe(1200);

    // Writing: Task 1 only (20m) and Task 2 only (40m)
    expect(
      computeScopedSectionDurationSec(SAMPLE_SECTIONS[2], [SAMPLE_SECTIONS[2].groups[0]]),
    ).toBe(1200);
    expect(
      computeScopedSectionDurationSec(SAMPLE_SECTIONS[2], [SAMPLE_SECTIONS[2].groups[1]]),
    ).toBe(2400);
  });

  it("filters sections & groups and falls back cleanly on invalid or obsolete JSON", () => {
    const filtered = filterSectionsForAttempt(
      SAMPLE_SECTIONS,
      JSON.stringify(["l-p2", "l-p3", "w-t2"]),
    );
    expect(filtered.isPartial).toBe(true);
    expect(filtered.selectedGroupCount).toBe(3);
    expect(filtered.totalGroupCount).toBe(12);
    expect(filtered.sections.map((s) => s.skill)).toEqual(["LISTENING", "WRITING"]);
    expect(filtered.sections[0].groups.map((g) => g.id)).toEqual(["l-p2", "l-p3"]);
    expect(filtered.sections[0].durationSec).toBe(900);
    expect(filtered.sections[1].groups.map((g) => g.id)).toEqual(["w-t2"]);
    expect(filtered.sections[1].durationSec).toBe(2400);

    // Obsolete group IDs fall back gracefully to full test instead of crashing
    const fallback = filterSectionsForAttempt(SAMPLE_SECTIONS, JSON.stringify(["deleted-group"]));
    expect(fallback.isPartial).toBe(false);
    expect(fallback.sections.length).toBe(4);

    expect(parseSelectedGroupIds(null)).toBeNull();
    expect(parseSelectedGroupIds("not-json")).toBeNull();
  });
});
