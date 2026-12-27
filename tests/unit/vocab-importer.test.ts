import { describe, it, expect } from "vitest";
import { parseFlashcardsImport, SAMPLE_FLASHCARD_CSV, SAMPLE_FLASHCARD_TSV } from "@/lib/vocab/importer";

describe("flashcards importer", () => {
  it("parses Quizlet TSV rows including optional example, IPA, and POS", () => {
    const res = parseFlashcardsImport(SAMPLE_FLASHCARD_TSV, "tsv");
    expect(res.errors).toHaveLength(0);
    expect(res.cards).toHaveLength(3);
    expect(res.cards[0].term).toBe("evapotranspiration");
    expect(res.cards[0].partOfSpeech).toBe("noun");
  });

  it("parses CSV with header row and quoted commas", () => {
    const res = parseFlashcardsImport(SAMPLE_FLASHCARD_CSV, "csv");
    expect(res.errors).toHaveLength(0);
    expect(res.cards).toHaveLength(2);
    expect(res.cards[0].term).toBe("resilient");
  });

  it("reports malformed rows clearly without crashing", () => {
    const res = parseFlashcardsImport('[{"term":"onlyTerm"}]', "json");
    expect(res.cards).toHaveLength(0);
    expect(res.errors.length).toBe(1);
  });
});
