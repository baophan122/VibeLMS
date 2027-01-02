import { describe, expect, it } from "vitest";
import { parseCustomFlashcards, unescapeDelimiter } from "@/lib/vocab/importer";

describe("Knowt-style custom delimiter flashcard importer", () => {
  it("unescapes escaped delimiters like \\n\\n and \\t", () => {
    expect(unescapeDelimiter("\\n\\n")).toBe("\n\n");
    expect(unescapeDelimiter("\\t")).toBe("\t");
    expect(unescapeDelimiter("-")).toBe("-");
  });

  it("parses Tab + New line Quizlet exports and optional IPA/POS columns", () => {
    const raw =
      "obsolescence\tBecoming outdated\tSkill obsolescence\t/ˌɒb.səˈles.əns/\tnoun\t/ˌɑːb.səˈles.əns/\nmitigate\tMake less severe";
    const res = parseCustomFlashcards(raw, { termSep: "\t", cardSep: "\n" });
    expect(res.errors).toEqual([]);
    expect(res.cards).toHaveLength(2);
    expect(res.cards[0]).toMatchObject({
      term: "obsolescence",
      definition: "Becoming outdated",
      ipa: "/ˌɒb.səˈles.əns/",
      ipaUs: "/ˌɑːb.səˈles.əns/",
    });
  });

  it("parses custom dash delimiter and semicolon / blank-line card separators", () => {
    const raw1 = "resilient - able to recover fast; equity - fairness in access";
    const r1 = parseCustomFlashcards(raw1, { termSep: "-", cardSep: ";" });
    expect(r1.errors).toEqual([]);
    expect(r1.cards.map((c) => c.term)).toEqual(["resilient", "equity"]);
    expect(r1.cards[0].definition).toBe("able to recover fast");

    const raw2 = "canopy - upper layer of leaves\n\nfinite - having clear limits";
    const r2 = parseCustomFlashcards(raw2, { termSep: "-", cardSep: "\\n\\n" });
    expect(r2.errors).toEqual([]);
    expect(r2.cards).toHaveLength(2);
    expect(r2.cards[1]).toMatchObject({ term: "finite", definition: "having clear limits" });
  });

  it("keeps hyphens inside definitions when splitting on first custom separator", () => {
    const raw = "longitudinal - conducted over a long-term period";
    const res = parseCustomFlashcards(raw, { termSep: "-", cardSep: "\n" });
    expect(res.errors).toEqual([]);
    expect(res.cards[0].definition).toBe("conducted over a long-term period");
  });

  it("handles comma termSep combined with a dedicated exampleSep even when definitions or examples contain commas", () => {
    const raw = [
      "ubiquitous (adj), present, appearing, or found everywhere | Smartphones are ubiquitous, even in remote areas.",
      "mitigate | Green roofs mitigate urban heat., make less severe, painful, or serious",
      '"carry on, keep going", continue doing something | Please carry on, do not stop.',
    ].join("\n");
    const res = parseCustomFlashcards(raw, {
      termSep: ",",
      cardSep: "\n",
      exampleSep: "|",
    });
    expect(res.errors).toEqual([]);
    expect(res.cards).toHaveLength(3);
    expect(res.cards[0]).toMatchObject({
      term: "ubiquitous",
      partOfSpeech: "adjective",
      definition: "present, appearing, or found everywhere",
      exampleSentence: "Smartphones are ubiquitous, even in remote areas.",
    });
    expect(res.cards[1]).toMatchObject({
      term: "mitigate",
      definition: "make less severe, painful, or serious",
      exampleSentence: "Green roofs mitigate urban heat.",
    });
    expect(res.cards[2]).toMatchObject({
      term: "carry on, keep going",
      definition: "continue doing something",
      exampleSentence: "Please carry on, do not stop.",
    });
  });

  it("unquotes CSV-quoted definitions and examples when comma termSep is combined with exampleSep", () => {
    const raw = [
      'mitigate,"make less severe, painful, or serious" | "Green roofs, parks help."',
      'resilient,"recover quickly, easily | Cities need resilient grids."',
      'quote,"use ""quotes"", properly" | He said ""hi"".',
    ].join("\n");
    const res = parseCustomFlashcards(raw, {
      termSep: ",",
      cardSep: "\n",
      exampleSep: "|",
    });
    expect(res.errors).toEqual([]);
    expect(res.cards).toHaveLength(3);
    expect(res.cards[0]).toMatchObject({
      term: "mitigate",
      definition: "make less severe, painful, or serious",
      exampleSentence: "Green roofs, parks help.",
    });
    expect(res.cards[1]).toMatchObject({
      term: "resilient",
      definition: "recover quickly, easily",
      exampleSentence: "Cities need resilient grids.",
    });
    expect(res.cards[2]).toMatchObject({
      term: "quote",
      definition: 'use "quotes", properly',
      exampleSentence: 'He said ""hi"".',
    });
  });

  it("preserves leading empty TSV columns and drops omitted optional columns right-to-left", () => {
    const tsvLeadingEmpty = "example\tterm\tdefinition\n\tapple\ta fruit";
    const tsvRes = parseCustomFlashcards(tsvLeadingEmpty, {
      termSep: "\t",
      cardSep: "\n",
      columns: ["exampleSentence", "term", "definition"],
    });
    expect(tsvRes.errors).toEqual([]);
    expect(tsvRes.cards).toHaveLength(1);
    expect(tsvRes.cards[0]).toMatchObject({
      term: "apple",
      definition: "a fruit",
      exampleSentence: undefined,
    });

    // Short row omits trailing exampleSentence -> must preserve ipa instead of misassigning it
    const shortRowCsv = "term,definition,ipa,exampleSentence\napple,a fruit,/ˈæp.əl/";
    const shortRes = parseCustomFlashcards(shortRowCsv, {
      termSep: ",",
      cardSep: "\n",
      columns: ["term", "definition", "ipa", "exampleSentence"],
    });
    expect(shortRes.errors).toEqual([]);
    expect(shortRes.cards).toHaveLength(1);
    expect(shortRes.cards[0]).toMatchObject({
      term: "apple",
      definition: "a fruit",
      ipa: "/ˈæp.əl/",
      exampleSentence: undefined,
    });
  });

  it("reports missing separator errors cleanly", () => {
    const res = parseCustomFlashcards("broken line without delimiter", {
      termSep: "\t",
      cardSep: "\n",
    });
    expect(res.cards).toHaveLength(0);
    expect(res.errors).toHaveLength(1);
  });
});
