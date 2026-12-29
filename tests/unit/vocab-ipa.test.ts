import { describe, expect, it } from "vitest";
import { formatEspeakIpa, getDisplayIpa, parseIpaInput, SEEDED_IPA_US } from "@/lib/vocab/ipa";
import { parseFlashcardsImport } from "@/lib/vocab/importer";

describe("UK/US IPA helpers", () => {
  it("switches between UK and US IPA based on voice accent", () => {
    const card = { ipa: "/ˌɒb.səˈles.əns/", ipaUs: "/ˌɑːb.səˈles.əns/" };
    expect(getDisplayIpa(card, "gb")).toEqual({ value: "/ˌɒb.səˈles.əns/", variant: "UK" });
    expect(getDisplayIpa(card, "us")).toEqual({ value: "/ˌɑːb.səˈles.əns/", variant: "US" });
  });

  it("falls back honestly when only one accent is present", () => {
    expect(getDisplayIpa({ ipa: "/ˈmɪt.ɪ.ɡeɪt/", ipaUs: null }, "us")).toEqual({
      value: "/ˈmɪt.ɪ.ɡeɪt/",
      variant: "UK",
    });
    expect(getDisplayIpa({ ipa: null, ipaUs: "/kəˈroʊ.ʒən/" }, "gb")).toEqual({
      value: "/kəˈroʊ.ʒən/",
      variant: "US",
    });
  });

  it("parses UK | US shorthand cleanly", () => {
    expect(parseIpaInput("/ˈmɒn.əʊ.kʌl.tʃər/ | /ˈmɑː.noʊ.kʌl.tʃɚ/")).toEqual({
      ipa: "/ˈmɒn.əʊ.kʌl.tʃər/",
      ipaUs: "/ˈmɑː.noʊ.kʌl.tʃɚ/",
    });
    expect(parseIpaInput("/kəˈrəʊ.ʒən/", "/kəˈroʊ.ʒən/")).toEqual({
      ipa: "/kəˈrəʊ.ʒən/",
      ipaUs: "/kəˈroʊ.ʒən/",
    });
  });

  it("contains US IPA entries for all 20 seeded cards", () => {
    expect(Object.keys(SEEDED_IPA_US).length).toBe(20);
    expect(SEEDED_IPA_US.obsolescence).toBe("/ˌɑːb.səˈles.əns/");
    expect(SEEDED_IPA_US.longitudinal).toBe("/ˌlɑːn.dʒəˈtuː.dən.əl/");
  });

  it("imports optional 6th column ipaUs in TSV, CSV, and JSON", () => {
    const tsv = "term\tdefinition\texample\tipa\tpos\tipaUs\ncorrosion\tMetal wear\tSalt corrosion\t/kəˈrəʊ.ʒən/\tnoun\t/kəˈroʊ.ʒən/";
    const res = parseFlashcardsImport(tsv, "tsv");
    expect(res.errors).toEqual([]);
    expect(res.cards[0]).toMatchObject({
      term: "corrosion",
      ipa: "/kəˈrəʊ.ʒən/",
      ipaUs: "/kəˈroʊ.ʒən/",
    });

    const json = JSON.stringify([
      { term: "subsidy", definition: "Aid", ipa: "/ˈsʌb.sɪ.di/", ipaUs: "/ˈsʌb.sə.di/" },
    ]);
    const jRes = parseFlashcardsImport(json, "json");
    expect(jRes.errors).toEqual([]);
    expect(jRes.cards[0].ipaUs).toBe("/ˈsʌb.sə.di/");
  });

  it("formats raw eSpeak UK/US IPA into clean dictionary-style IPA", () => {
    expect(formatEspeakIpa("wˈʊd")).toBe("/wʊd/");
    expect(formatEspeakIpa("wˈɔːtə")).toBe("/ˈwɔːtə/");
    expect(formatEspeakIpa("wˈɔːɾɚ")).toBe("/ˈwɔːɾɚ/");
    expect(formatEspeakIpa("ʃˈɛdjuːl")).toBe("/ˈʃɛdjuːl/");
    expect(formatEspeakIpa("skˈɛdʒuːl")).toBe("/ˈskɛdʒuːl/");
    expect(formatEspeakIpa("juːbˈɪkwɪtəs")).toBe("/juːˈbɪkwɪtəs/");
    expect(formatEspeakIpa("ɹᵻsˈɪliənt")).toBe("/rɪˈsɪliənt/");
    expect(formatEspeakIpa("")).toBeNull();
  });
});
