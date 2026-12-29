import { describe, expect, it } from "vitest";
import { extractPartOfSpeechFromTerm, normalizePartOfSpeechTag } from "@/lib/vocab/pos-parser";
import { parseCustomFlashcards, parseFlashcardsImport } from "@/lib/vocab/importer";

describe("part-of-speech auto-deduction", () => {
  it("extracts trailing parenthetical POS tags and normalizes abbreviations", () => {
    expect(extractPartOfSpeechFromTerm("wood (noun)")).toEqual({
      term: "wood",
      partOfSpeech: "noun",
      extracted: true,
    });
    expect(extractPartOfSpeechFromTerm("mitigate (v.)")).toEqual({
      term: "mitigate",
      partOfSpeech: "verb",
      extracted: true,
    });
    expect(extractPartOfSpeechFromTerm("ubiquitous (adj)")).toEqual({
      term: "ubiquitous",
      partOfSpeech: "adjective",
      extracted: true,
    });
    expect(extractPartOfSpeechFromTerm("put off (phr. v.)")).toEqual({
      term: "put off",
      partOfSpeech: "phrasal verb",
      extracted: true,
    });
    expect(extractPartOfSpeechFromTerm("change (n/v)")).toEqual({
      term: "change",
      partOfSpeech: "noun / verb",
      extracted: true,
    });
  });

  it("leaves non-POS parentheticals untouched", () => {
    expect(extractPartOfSpeechFromTerm("bank (river)")).toEqual({
      term: "bank (river)",
      partOfSpeech: null,
      extracted: false,
    });
    expect(normalizePartOfSpeechTag("UK spelling")).toBeNull();
  });

  it("supports separating examples from terms and definitions in custom import", () => {
    const res1 = parseCustomFlashcards(
      "wood (noun) | The table is made of wood.\tHard fibrous material from trees.",
      { termSep: "\t", cardSep: "\n", exampleSep: "|" },
    );
    expect(res1.errors).toHaveLength(0);
    expect(res1.cards).toEqual([
      {
        term: "wood",
        partOfSpeech: "noun",
        definition: "Hard fibrous material from trees.",
        exampleSentence: "The table is made of wood.",
        ipa: undefined,
        ipaUs: undefined,
      },
    ]);

    const res2 = parseCustomFlashcards(
      "resilient (adj) - Able to recover quickly // Cities need resilient roads.",
      { termSep: "-", cardSep: "\n", exampleSep: "//" },
    );
    expect(res2.errors).toHaveLength(0);
    expect(res2.cards[0]).toMatchObject({
      term: "resilient",
      partOfSpeech: "adjective",
      definition: "Able to recover quickly",
      exampleSentence: "Cities need resilient roads.",
    });
  });

  it("preserves explicit POS when provided in TSV/JSON", () => {
    const res = parseFlashcardsImport(
      JSON.stringify([{ term: "wood (noun)", definition: "Timber", partOfSpeech: "material" }]),
      "json",
    );
    expect(res.cards[0].term).toBe("wood (noun)");
    expect(res.cards[0].partOfSpeech).toBe("material");
  });
});
