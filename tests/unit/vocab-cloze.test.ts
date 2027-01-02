import { describe, expect, it } from "vitest";
import { buildClozePrompt } from "@/lib/vocab/cloze";

describe("buildClozePrompt", () => {
  it("matches standard ASCII words case-insensitively without matching inside longer words", () => {
    const res = buildClozePrompt("art", "Start the cart before Art class.");
    expect(res).toEqual({
      before: "Start the cart before ",
      answer: "Art",
      after: " class.",
      foundInSentence: true,
    });
  });

  it("matches terms containing or ending in punctuation such as e.g. and C++", () => {
    const eg = buildClozePrompt("e.g.", "Use visual aids, e.g. charts, to clarify ideas.");
    expect(eg).toEqual({
      before: "Use visual aids, ",
      answer: "e.g.",
      after: " charts, to clarify ideas.",
      foundInSentence: true,
    });

    const cpp = buildClozePrompt("C++", "Systems written in C++ run fast.");
    expect(cpp).toEqual({
      before: "Systems written in ",
      answer: "C++",
      after: " run fast.",
      foundInSentence: true,
    });

    // Must not match inside C++17 where a Unicode digit immediately follows
    const cpp17 = buildClozePrompt("C++", "Modern teams adopt C++17 features.");
    expect(cpp17.foundInSentence).toBe(false);
  });

  it("matches non-ASCII Unicode terms such as café, résumé, and Vietnamese words", () => {
    const cafe = buildClozePrompt("café", "Let's meet at the café downtown.");
    expect(cafe).toEqual({
      before: "Let's meet at the ",
      answer: "café",
      after: " downtown.",
      foundInSentence: true,
    });

    const resume = buildClozePrompt("résumé", "Update your Résumé before applying.");
    expect(resume).toEqual({
      before: "Update your ",
      answer: "Résumé",
      after: " before applying.",
      foundInSentence: true,
    });

    const pho = buildClozePrompt("phở", "We enjoyed hot phở this morning.");
    expect(pho).toEqual({
      before: "We enjoyed hot ",
      answer: "phở",
      after: " this morning.",
      foundInSentence: true,
    });
  });

  it("masks subsequent exact occurrences in the trailing text with five underscores", () => {
    const repeatAscii = buildClozePrompt(
      "mitigate",
      "Green roofs mitigate urban heat and help MITIGATE flood risk.",
    );
    expect(repeatAscii).toEqual({
      before: "Green roofs ",
      answer: "mitigate",
      after: " urban heat and help _____ flood risk.",
      foundInSentence: true,
    });

    const repeatPunct = buildClozePrompt(
      "C++",
      "She writes C++ daily and mentors juniors in C++.",
    );
    expect(repeatPunct).toEqual({
      before: "She writes ",
      answer: "C++",
      after: " daily and mentors juniors in _____.",
      foundInSentence: true,
    });

    const repeatUnicode = buildClozePrompt(
      "café",
      "The corner café is busier than the riverside Café.",
    );
    expect(repeatUnicode).toEqual({
      before: "The corner ",
      answer: "café",
      after: " is busier than the riverside _____.",
      foundInSentence: true,
    });
  });

  it("matches single-word inflections via stem fallback and masks repeated forms", () => {
    const res = buildClozePrompt(
      "mitigate",
      "The policy mitigated harm and mitigated long-term costs.",
    );
    expect(res).toEqual({
      before: "The policy ",
      answer: "mitigated",
      after: " harm and _____ long-term costs.",
      foundInSentence: true,
    });

    const unicodeInflect = buildClozePrompt(
      "résumé",
      "Applicants submitted updated résumés on Friday.",
    );
    expect(unicodeInflect).toEqual({
      before: "Applicants submitted updated ",
      answer: "résumés",
      after: " on Friday.",
      foundInSentence: true,
    });
  });

  it("returns foundInSentence=false when term or sentence is empty or unmatched", () => {
    expect(buildClozePrompt("ubiquitous", null)).toEqual({
      before: "",
      answer: "ubiquitous",
      after: "",
      foundInSentence: false,
    });
    expect(buildClozePrompt("  ", "Some sentence.")).toEqual({
      before: "",
      answer: "",
      after: "",
      foundInSentence: false,
    });
    expect(buildClozePrompt("resilient", "No matching term here.")).toEqual({
      before: "",
      answer: "resilient",
      after: "",
      foundInSentence: false,
    });
  });
});
