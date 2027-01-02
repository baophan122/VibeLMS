import { describe, it, expect } from "vitest";
import {
  detectImportFormat,
  parseCustomFlashcards,
  parseFlashcardsImport,
  SAMPLE_FLASHCARD_CSV,
  SAMPLE_FLASHCARD_TSV,
} from "@/lib/vocab/importer";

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

  it("round-trips VibeLMS BOM-prefixed CSV exports with commas, escaped quotes, and all 7 columns", () => {
    const exportedCsv =
      "\uFEFF" +
      [
        "term,definition,exampleSentence,ipa,partOfSpeech,ipaUs,exampleTranslation",
        'resilient,"Able to adapt, fast.","She said ""stay resilient"", loudly.",/rɪˈzɪl.jənt/,adjective,/rɪˈzɪl.jənt/,"Cô ấy nói ""hãy kiên cường"", thật to."',
        '"""quoted""","A literal quoted term","He called it ""quoted"".",/ˈkwəʊ.tɪd/,noun,/ˈkwoʊ.t̬ɪd/,"Anh ấy gọi nó là ""trích dẫn""."',
      ].join("\r\n");

    const res = parseFlashcardsImport(exportedCsv, "csv");
    expect(res.errors).toHaveLength(0);
    expect(res.cards).toHaveLength(2);
    expect(res.cards[0]).toMatchObject({
      term: "resilient",
      definition: "Able to adapt, fast.",
      exampleSentence: 'She said "stay resilient", loudly.',
      ipa: "/rɪˈzɪl.jənt/",
      partOfSpeech: "adjective",
      ipaUs: "/rɪˈzɪl.jənt/",
      exampleTranslation: 'Cô ấy nói "hãy kiên cường", thật to.',
    });
    expect(res.cards[1].term).toBe('"quoted"');

    const detected = detectImportFormat(exportedCsv);
    expect(detected).not.toBeNull();
    expect(detected?.sepChoice).toBe("comma");
    expect(detected?.hasHeader).toBe(true);
    expect(detected?.columns).toEqual([
      "term",
      "definition",
      "exampleSentence",
      "ipa",
      "partOfSpeech",
      "ipaUs",
      "exampleTranslation",
    ]);

    const custom = parseCustomFlashcards(exportedCsv, {
      termSep: ",",
      cardSep: "\n",
      columns: detected!.columns,
    });
    expect(custom.errors).toHaveLength(0);
    expect(custom.cards).toHaveLength(2);
    expect(custom.cards[0].definition).toBe("Able to adapt, fast.");
    expect(custom.cards[1].term).toBe('"quoted"');
  });

  it("handles BOM-prefixed JSON, multiline CSV fields, reordered CSV headers, and unquoted TSV quotes", () => {
    const bomJson = '\uFEFF[{"term":"wood (noun)","definition":"Hard material"}]';
    const jsonRes = parseFlashcardsImport(bomJson, "json");
    expect(jsonRes.errors).toHaveLength(0);
    expect(jsonRes.cards).toHaveLength(1);
    expect(jsonRes.cards[0]).toMatchObject({ term: "wood", partOfSpeech: "noun" });

    const multilineCsv = 'term,partOfSpeech,definition,exampleTranslation\nresilient,adjective,"Line one,\nLine two","Dòng một"';
    const csvRes = parseFlashcardsImport(multilineCsv, "csv");
    expect(csvRes.errors).toHaveLength(0);
    expect(csvRes.cards).toHaveLength(1);
    expect(csvRes.cards[0]).toMatchObject({
      term: "resilient",
      partOfSpeech: "adjective",
      definition: "Line one,\nLine two",
      exampleTranslation: "Dòng một",
    });

    const tsvWithQuote = '5" screen\tA compact display\tMy 5" screen works well.';
    const tsvRes = parseFlashcardsImport(tsvWithQuote, "tsv");
    expect(tsvRes.errors).toHaveLength(0);
    expect(tsvRes.cards[0]).toMatchObject({
      term: '5" screen',
      definition: "A compact display",
      exampleSentence: 'My 5" screen works well.',
    });
  });

  it("preserves leading empty TSV columns and supports quoted multiline TSV fields", () => {
    const tsv = [
      "example\tterm\tdefinition",
      "\tapple\ta sweet fruit",
      '"Line 1\nLine 2"\tpear\ta green fruit',
    ].join("\r");
    const res = parseFlashcardsImport(tsv, "tsv");
    expect(res.errors).toHaveLength(0);
    expect(res.cards).toHaveLength(2);
    expect(res.cards[0]).toMatchObject({
      term: "apple",
      definition: "a sweet fruit",
      exampleSentence: undefined,
    });
    expect(res.cards[1]).toMatchObject({
      term: "pear",
      definition: "a green fruit",
      exampleSentence: "Line 1\nLine 2",
    });
  });

  it("reports malformed rows clearly without crashing", () => {
    const res = parseFlashcardsImport('[{"term":"onlyTerm"}]', "json");
    expect(res.cards).toHaveLength(0);
    expect(res.errors.length).toBe(1);
  });
});
