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

  it("reports missing separator errors cleanly", () => {
    const res = parseCustomFlashcards("broken line without delimiter", {
      termSep: "\t",
      cardSep: "\n",
    });
    expect(res.cards).toHaveLength(0);
    expect(res.errors).toHaveLength(1);
  });
});
