import { describe, it, expect } from "vitest";
import {
  rawToListeningBand,
  rawToReadingBand,
  roundIeltsBand,
  computeWritingTaskBand,
  computeOverallWritingBand,
  computeSpeakingBand,
  computeOverallIeltsBand,
} from "@/lib/ielts/band-conversion";

describe("IELTS band conversion & rounding", () => {
  it("converts Listening raw scores across key boundaries", () => {
    expect(rawToListeningBand(40)).toBe(9.0);
    expect(rawToListeningBand(39)).toBe(9.0);
    expect(rawToListeningBand(38)).toBe(8.5);
    expect(rawToListeningBand(35)).toBe(8.0);
    expect(rawToListeningBand(32)).toBe(7.5);
    expect(rawToListeningBand(30)).toBe(7.0);
    expect(rawToListeningBand(26)).toBe(6.5);
    expect(rawToListeningBand(23)).toBe(6.0);
    expect(rawToListeningBand(18)).toBe(5.5);
    expect(rawToListeningBand(16)).toBe(5.0);
    expect(rawToListeningBand(13)).toBe(4.5);
    expect(rawToListeningBand(11)).toBe(4.0);
    expect(rawToListeningBand(0)).toBe(0.0);
  });

  it("converts Academic vs General Training Reading differently", () => {
    expect(rawToReadingBand(39, "ACADEMIC")).toBe(9.0);
    expect(rawToReadingBand(39, "GENERAL_TRAINING")).toBe(8.5);
    expect(rawToReadingBand(34, "ACADEMIC")).toBe(7.5);
    expect(rawToReadingBand(34, "GENERAL_TRAINING")).toBe(7.0);
    expect(rawToReadingBand(30, "ACADEMIC")).toBe(7.0);
    expect(rawToReadingBand(30, "GENERAL_TRAINING")).toBe(6.0);
    expect(rawToReadingBand(23, "ACADEMIC")).toBe(6.0);
    expect(rawToReadingBand(23, "GENERAL_TRAINING")).toBe(5.0);
    expect(rawToReadingBand(40, "GENERAL_TRAINING")).toBe(9.0);
  });

  it("applies official IELTS rounding rules", () => {
    expect(roundIeltsBand(6.0)).toBe(6.0);
    expect(roundIeltsBand(6.125)).toBe(6.0);
    expect(roundIeltsBand(6.24)).toBe(6.0);
    expect(roundIeltsBand(6.25)).toBe(6.5);
    expect(roundIeltsBand(6.5)).toBe(6.5);
    expect(roundIeltsBand(6.625)).toBe(6.5);
    expect(roundIeltsBand(6.74)).toBe(6.5);
    expect(roundIeltsBand(6.75)).toBe(7.0);
    expect(roundIeltsBand(7.875)).toBe(8.0);
    expect(roundIeltsBand(9.5)).toBe(9.0);
    expect(roundIeltsBand(-1)).toBe(0.0);
  });

  it("weights Writing Task 2 twice Task 1", () => {
    const t1 = computeWritingTaskBand({
      taskAchievement: 6,
      coherenceCohesion: 6,
      lexicalResource: 6,
      grammaticalRange: 6,
    });
    const t2 = computeWritingTaskBand({
      taskAchievement: 7,
      coherenceCohesion: 7,
      lexicalResource: 7,
      grammaticalRange: 7,
    });
    expect(t1).toBe(6.0);
    expect(t2).toBe(7.0);
    // (6 + 14) / 3 = 6.666... -> 6.5
    expect(computeOverallWritingBand(6.0, 7.0)).toBe(6.5);
    // (6 + 15) / 3 = 7.0
    expect(computeOverallWritingBand(6.0, 7.5)).toBe(7.0);
    // (7 + 16) / 3 = 7.666... -> 7.5
    expect(computeOverallWritingBand(7.0, 8.0)).toBe(7.5);
  });

  it("computes Speaking and Overall 4-skill bands accurately", () => {
    expect(
      computeSpeakingBand({
        fluencyCoherence: 7,
        lexicalResource: 7,
        grammaticalRange: 6,
        pronunciation: 7,
      }),
    ).toBe(7.0); // 6.75 -> 7.0

    expect(
      computeOverallIeltsBand({
        listening: 7.5,
        reading: 7.0,
        writing: 6.5,
        speaking: 7.0,
      }),
    ).toEqual({ overall: 7.0, isProvisional: false, countedSkills: 4 });

    expect(
      computeOverallIeltsBand({
        listening: 8.0,
        reading: 7.5,
        writing: 6.5,
        speaking: 7.0,
      }),
    ).toEqual({ overall: 7.5, isProvisional: false, countedSkills: 4 }); // 7.25 -> 7.5

    expect(
      computeOverallIeltsBand({
        listening: 7.0,
        reading: 6.5,
      }),
    ).toEqual({ overall: 7.0, isProvisional: true, countedSkills: 2 }); // 6.75 -> 7.0 provisional
  });

  it("guards against NaN and Infinity in lookupBand and computeOverallWritingBand", () => {
    expect(rawToListeningBand(Number.POSITIVE_INFINITY)).toBe(0);
    expect(rawToListeningBand(Number.NaN)).toBe(0);
    expect(rawToListeningBand(30, Number.POSITIVE_INFINITY)).toBe(0);
    expect(rawToReadingBand(Number.POSITIVE_INFINITY, "ACADEMIC")).toBe(0);
    expect(computeOverallWritingBand(Number.NaN, 7)).toBe(7);
    expect(computeOverallWritingBand(6.5, Number.POSITIVE_INFINITY)).toBe(6.5);
    expect(computeOverallWritingBand(Number.NaN, Number.POSITIVE_INFINITY)).toBeNull();
  });
});
