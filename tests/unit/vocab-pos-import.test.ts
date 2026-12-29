import { describe, expect, it } from "vitest";
import { extractPartOfSpeechFromTerm, normalizePartOfSpeechTag } from "@/lib/vocab/pos-parser";
import {
  detectImportFormat,
  parseCustomFlashcards,
  parseFlashcardsImport,
} from "@/lib/vocab/importer";

describe("part-of-speech auto-deduction", () => {
  it("extracts trailing parenthetical POS tags and normalizes English abbreviations", () => {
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

  it("extracts Vietnamese and arbitrary parenthetical tags verbatim", () => {
    expect(extractPartOfSpeechFromTerm("Wood (danh từ)")).toEqual({
      term: "Wood",
      partOfSpeech: "danh từ",
      extracted: true,
    });
    expect(extractPartOfSpeechFromTerm("run (động từ)")).toEqual({
      term: "run",
      partOfSpeech: "động từ",
      extracted: true,
    });
    expect(extractPartOfSpeechFromTerm("bank (river)")).toEqual({
      term: "bank",
      partOfSpeech: "river",
      extracted: true,
    });
    expect(normalizePartOfSpeechTag("UK spelling")).toBeNull();
  });

  it("respects explicit opt-out via autoDetectPos: false", () => {
    const res = parseCustomFlashcards("Wood (danh từ) | Wood is good | Gỗ", {
      termSep: "|",
      exampleSep: "|",
      cardSep: "\n",
      autoDetectPos: false,
    });
    expect(res.errors).toHaveLength(0);
    expect(res.cards[0]).toMatchObject({
      term: "Wood (danh từ)",
      partOfSpeech: undefined,
      exampleSentence: "Wood is good",
      definition: "Gỗ",
    });

    const jsonRes = parseFlashcardsImport(
      JSON.stringify([{ term: "bank (river)", definition: "Edge of a river" }]),
      "json",
      { autoDetectPos: false },
    );
    expect(jsonRes.cards[0].term).toBe("bank (river)");
    expect(jsonRes.cards[0].partOfSpeech).toBeUndefined();
  });

  it("supports using the same divider (e.g. |) for both example and definition", () => {
    const res = parseCustomFlashcards(
      "Wood (danh từ) | Wood is good | Gỗ\nWater (danh từ) | Nước",
      { termSep: "|", exampleSep: "|", cardSep: "\n" },
    );
    expect(res.errors).toHaveLength(0);
    expect(res.cards).toEqual([
      {
        term: "Wood",
        partOfSpeech: "danh từ",
        exampleSentence: "Wood is good",
        definition: "Gỗ",
        ipa: undefined,
        ipaUs: undefined,
      },
      {
        term: "Water",
        partOfSpeech: "danh từ",
        exampleSentence: undefined,
        definition: "Nước",
        ipa: undefined,
        ipaUs: undefined,
      },
    ]);
  });

  it("supports separating examples from terms and definitions with distinct dividers", () => {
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
      JSON.stringify([
        {
          term: "wood (noun)",
          definition: "Timber",
          partOfSpeech: "material",
          exampleSentence: "Wood is good.",
          exampleTranslation: "Gỗ rất tốt.",
        },
      ]),
      "json",
    );
    expect(res.cards[0].term).toBe("wood (noun)");
    expect(res.cards[0].partOfSpeech).toBe("material");
    expect(res.cards[0].exampleSentence).toBe("Wood is good.");
    expect(res.cards[0].exampleTranslation).toBe("Gỗ rất tốt.");
  });

  it("parses Vietnamese example translations with distinct and identical dividers", () => {
    const resDistinct = parseCustomFlashcards(
      "Wood (danh từ) | Wood is good. ~ Gỗ rất tốt. | Gỗ",
      { termSep: "|", exampleSep: "|", exampleTranslationSep: "~", cardSep: "\n" },
    );
    expect(resDistinct.errors).toHaveLength(0);
    expect(resDistinct.cards[0]).toMatchObject({
      term: "Wood",
      partOfSpeech: "danh từ",
      exampleSentence: "Wood is good.",
      exampleTranslation: "Gỗ rất tốt.",
      definition: "Gỗ",
    });

    const resSame = parseCustomFlashcards(
      "Wood (danh từ) | Wood is good. | Gỗ rất tốt. | Gỗ\nWater (danh từ) | Water is cold. | Nước",
      { termSep: "|", exampleSep: "|", exampleTranslationSep: "|", cardSep: "\n" },
    );
    expect(resSame.errors).toHaveLength(0);
    expect(resSame.cards[0]).toMatchObject({
      term: "Wood",
      partOfSpeech: "danh từ",
      exampleSentence: "Wood is good.",
      exampleTranslation: "Gỗ rất tốt.",
      definition: "Gỗ",
    });
    expect(resSame.cards[1]).toMatchObject({
      term: "Water",
      partOfSpeech: "danh từ",
      exampleSentence: "Water is cold.",
      exampleTranslation: undefined,
      definition: "Nước",
    });

    const resTabWithPipeAndTilde = parseCustomFlashcards(
      "Wood (danh từ) | Wood is good. ~ Gỗ rất tốt.\tGỗ",
      { termSep: "\t", exampleSep: "|", exampleTranslationSep: "~", cardSep: "\n" },
    );
    expect(resTabWithPipeAndTilde.errors).toHaveLength(0);
    expect(resTabWithPipeAndTilde.cards[0]).toMatchObject({
      term: "Wood",
      partOfSpeech: "danh từ",
      exampleSentence: "Wood is good.",
      exampleTranslation: "Gỗ rất tốt.",
      definition: "Gỗ",
    });
  });

  it("supports on-demand ordered columns (standard and custom order) with ragged-row fallback", () => {
    const standardOrder = parseCustomFlashcards(
      "Term | Definition | Example | Vietnamese example\n" +
        "Wood (danh từ) | Gỗ | Wood is good. | Gỗ rất tốt.\n" +
        "Water (danh từ) | Nước | Water is cold.\n" +
        "Fire (danh từ) | Lửa",
      {
        termSep: "|",
        cardSep: "\n",
        columns: ["term", "definition", "exampleSentence", "exampleTranslation"],
      },
    );
    expect(standardOrder.errors).toHaveLength(0);
    expect(standardOrder.cards).toEqual([
      {
        term: "Wood",
        partOfSpeech: "danh từ",
        definition: "Gỗ",
        exampleSentence: "Wood is good.",
        exampleTranslation: "Gỗ rất tốt.",
        ipa: undefined,
        ipaUs: undefined,
      },
      {
        term: "Water",
        partOfSpeech: "danh từ",
        definition: "Nước",
        exampleSentence: "Water is cold.",
        exampleTranslation: undefined,
        ipa: undefined,
        ipaUs: undefined,
      },
      {
        term: "Fire",
        partOfSpeech: "danh từ",
        definition: "Lửa",
        exampleSentence: undefined,
        exampleTranslation: undefined,
        ipa: undefined,
        ipaUs: undefined,
      },
    ]);

    const customOrder = parseCustomFlashcards(
      "Bao (noun) | Bao is good. | Bảo rất tốt. | Bảo\n" +
        "Wood (noun) | Wood is solid. | Gỗ",
      {
        termSep: "|",
        cardSep: "\n",
        columns: ["term", "exampleSentence", "exampleTranslation", "definition"],
      },
    );
    expect(customOrder.errors).toHaveLength(0);
    expect(customOrder.cards[0]).toMatchObject({
      term: "Bao",
      partOfSpeech: "noun",
      exampleSentence: "Bao is good.",
      exampleTranslation: "Bảo rất tốt.",
      definition: "Bảo",
    });
    expect(customOrder.cards[1]).toMatchObject({
      term: "Wood",
      partOfSpeech: "noun",
      exampleSentence: "Wood is solid.",
      exampleTranslation: undefined,
      definition: "Gỗ",
    });
  });

  it("auto-detects delimiter, column count, and header column order on paste", () => {
    const pipe4 = detectImportFormat(
      "Wood (danh từ) | Gỗ | Wood is good. | Gỗ rất tốt.\nWater (danh từ) | Nước | Water is cold. | Nước lạnh.",
    );
    expect(pipe4).toMatchObject({
      sepChoice: "pipe",
      colCount: 4,
      columns: ["term", "definition", "exampleSentence", "exampleTranslation"],
      hasHeader: false,
    });

    const csvHeader = detectImportFormat(
      "term,example,definition,ipa\nwood,Wood is good.,Gỗ,/wʊd/",
    );
    expect(csvHeader).toMatchObject({
      sepChoice: "comma",
      colCount: 4,
      columns: ["term", "exampleSentence", "definition", "ipa"],
      hasHeader: true,
    });

    expect(detectImportFormat('[{"term":"wood","definition":"timber"}]')).toBeNull();
  });

  it("supports optional partOfSpeech, ipa, and ipaUs columns on demand", () => {
    const res = parseCustomFlashcards(
      "mitigate | verb | /ˈmɪt.ɪ.ɡeɪt/ | /ˈmɪt̬.ə.ɡeɪt/ | Make less severe",
      {
        termSep: "|",
        cardSep: "\n",
        columns: ["term", "partOfSpeech", "ipa", "ipaUs", "definition"],
      },
    );
    expect(res.errors).toHaveLength(0);
    expect(res.cards[0]).toMatchObject({
      term: "mitigate",
      partOfSpeech: "verb",
      ipa: "/ˈmɪt.ɪ.ɡeɪt/",
      ipaUs: "/ˈmɪt̬.ə.ɡeɪt/",
      definition: "Make less severe",
    });
  });
});
