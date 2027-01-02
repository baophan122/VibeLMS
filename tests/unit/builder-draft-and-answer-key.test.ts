import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearBuilderDraft,
  getBuilderDraftKey,
  readBuilderDraft,
  writeBuilderDraft,
} from "@/lib/builders/draft-storage";
import {
  normalizeTfYnKey,
  parseSelectedOptionKeys,
  toggleMultiChoiceKey,
} from "@/lib/ielts/answer-key-ui";
import { parseCanonicalAcceptedAnswers } from "@/lib/importers/accepted-answers";

const ROOT = process.cwd();

function installMockWindowStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  vi.stubGlobal("window", { localStorage });
  return { store, localStorage };
}

describe("Builder draft storage helper (#16)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("builds deterministic keys for create and edit modes", () => {
    expect(getBuilderDraftKey("ielts")).toBe("vibelms:draft:ielts:new");
    expect(getBuilderDraftKey("ielts", null)).toBe("vibelms:draft:ielts:new");
    expect(getBuilderDraftKey("ielts", "")).toBe("vibelms:draft:ielts:new");
    expect(getBuilderDraftKey("ielts", "test-42")).toBe("vibelms:draft:ielts:test-42");
    expect(getBuilderDraftKey("exercise")).toBe("vibelms:draft:exercise:new");
    expect(getBuilderDraftKey("exercise", "ex-99")).toBe("vibelms:draft:exercise:ex-99");
  });

  it("is SSR-safe when window is undefined", () => {
    vi.stubGlobal("window", undefined);
    const key = getBuilderDraftKey("ielts", "new");
    expect(readBuilderDraft(key)).toBeNull();
    expect(writeBuilderDraft(key, { title: "Draft" })).toBe(false);
    expect(() => clearBuilderDraft(key)).not.toThrow();
  });

  it("writes, reads, and clears versioned draft envelopes", () => {
    const { store } = installMockWindowStorage();
    const key = getBuilderDraftKey("exercise", "ex-1");
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);

    expect(writeBuilderDraft(key, { title: "Grammar Drill", count: 3 })).toBe(true);
    expect(JSON.parse(store.get(key)!)).toEqual({
      version: 1,
      savedAt: 1_700_000_000_000,
      data: { title: "Grammar Drill", count: 3 },
    });

    expect(readBuilderDraft<{ title: string; count: number }>(key)).toEqual({
      savedAt: 1_700_000_000_000,
      data: { title: "Grammar Drill", count: 3 },
    });

    clearBuilderDraft(key);
    expect(readBuilderDraft(key)).toBeNull();
  });

  it("rejects malformed or incompatible draft payloads and swallows storage errors", () => {
    const key = getBuilderDraftKey("ielts", "t-1");
    installMockWindowStorage({
      [key]: "{not-json",
      "vibelms:draft:ielts:v2": JSON.stringify({ version: 2, savedAt: 100, data: {} }),
      "vibelms:draft:ielts:missing": JSON.stringify({ version: 1, savedAt: 100 }),
    });

    expect(readBuilderDraft(key)).toBeNull();
    expect(readBuilderDraft("vibelms:draft:ielts:v2")).toBeNull();
    expect(readBuilderDraft("vibelms:draft:ielts:missing")).toBeNull();

    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
        removeItem: () => {
          throw new Error("SecurityError");
        },
      },
    });
    expect(readBuilderDraft(key)).toBeNull();
    expect(writeBuilderDraft(key, { a: 1 })).toBe(false);
    expect(() => clearBuilderDraft(key)).not.toThrow();
  });

  it("isolates drafts across test/exercise IDs and handles circular data safely", () => {
    installMockWindowStorage();
    const keyIeltsA = getBuilderDraftKey("ielts", "test-a");
    const keyIeltsB = getBuilderDraftKey("ielts", "test-b");
    const keyExA = getBuilderDraftKey("exercise", "test-a");
    const keyWhitespace = getBuilderDraftKey("ielts", "   ");

    expect(keyWhitespace).toBe("vibelms:draft:ielts:new");
    expect(new Set([keyIeltsA, keyIeltsB, keyExA, keyWhitespace]).size).toBe(4);

    writeBuilderDraft(keyIeltsA, { title: "IELTS A" });
    writeBuilderDraft(keyExA, { title: "Exercise A" });
    expect(readBuilderDraft(keyIeltsB)).toBeNull();
    expect(readBuilderDraft<{ title: string }>(keyExA)?.data.title).toBe("Exercise A");

    clearBuilderDraft(keyIeltsA);
    expect(readBuilderDraft(keyIeltsA)).toBeNull();
    expect(readBuilderDraft<{ title: string }>(keyExA)?.data.title).toBe("Exercise A");

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(writeBuilderDraft(keyIeltsA, circular)).toBe(false);
  });
});

describe("Structured IELTS answer-key helpers (#17)", () => {
  it("normalizes TRUE/FALSE/NOT GIVEN and YES/NO/NOT GIVEN tokens", () => {
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", "t")).toBe("TRUE");
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", " TRUE ")).toBe("TRUE");
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", "f")).toBe("FALSE");
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", "ng")).toBe("NOT GIVEN");
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", "n/g")).toBe("NOT GIVEN");
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", "NOT_GIVEN")).toBe("NOT GIVEN");
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", "T | TRUE")).toBe("TRUE");
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", "invalid")).toBe("");
    expect(normalizeTfYnKey("TRUE_FALSE_NOT_GIVEN", "")).toBe("");

    expect(normalizeTfYnKey("YES_NO_NOT_GIVEN", "y")).toBe("YES");
    expect(normalizeTfYnKey("YES_NO_NOT_GIVEN", "no")).toBe("NO");
    expect(normalizeTfYnKey("YES_NO_NOT_GIVEN", "not  given")).toBe("NOT GIVEN");
    expect(normalizeTfYnKey("YES_NO_NOT_GIVEN", "TRUE")).toBe("");
  });

  it("parses and toggles multi-choice option keys in option order", () => {
    const options = [
      { key: "A" },
      { key: "B" },
      { key: "C" },
      { key: "D" },
    ];

    expect(parseSelectedOptionKeys("b ; a | B, d", options)).toEqual(["B", "A", "D"]);
    expect(parseSelectedOptionKeys("", options)).toEqual([]);

    expect(toggleMultiChoiceKey("", "B", options)).toBe("B");
    expect(toggleMultiChoiceKey("B", "a", options)).toBe("A|B");
    expect(toggleMultiChoiceKey("A|C", "B", options)).toBe("A|B|C");
    expect(toggleMultiChoiceKey("A|B|C", "b", options)).toBe("A|C");
    expect(toggleMultiChoiceKey("A", "A", options)).toBe("");
  });

  it("normalizes n/g, NOT_GIVEN, and case-insensitive single/matching option keys in parseCanonicalAcceptedAnswers", () => {
    expect(parseCanonicalAcceptedAnswers("TRUE_FALSE_NOT_GIVEN", "n/g", [])).toEqual([
      "NOT GIVEN",
    ]);
    expect(parseCanonicalAcceptedAnswers("TRUE_FALSE_NOT_GIVEN", "NOT_GIVEN", [])).toEqual([
      "NOT GIVEN",
    ]);
    expect(parseCanonicalAcceptedAnswers("YES_NO_NOT_GIVEN", "n/g | NOT_GIVEN", [])).toEqual([
      "NOT GIVEN",
      "NOT GIVEN",
    ]);

    const mcOptions = [
      { key: "A", label: "First" },
      { key: "B", label: "Second" },
    ];
    expect(parseCanonicalAcceptedAnswers("SINGLE_CHOICE", "a", mcOptions)).toEqual(["A"]);
    expect(
      parseCanonicalAcceptedAnswers("MATCHING_HEADINGS", "IV", [
        { key: "iv", label: "Heading 4" },
      ]),
    ).toEqual(["iv"]);
    expect(
      parseCanonicalAcceptedAnswers("MATCHING_INFO", "b", mcOptions),
    ).toEqual(["B"]);
  });
});

describe("Builder UI wiring (#16 & #17)", () => {
  it("wires draft autosave, recovery banner, and structured answer keys in IeltsTestBuilder.tsx", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src/components/ielts/IeltsTestBuilder.tsx"),
      "utf8",
    );
    expect(src).toContain("getBuilderDraftKey");
    expect(src).toContain("readBuilderDraft");
    expect(src).toContain("writeBuilderDraft");
    expect(src).toContain("clearBuilderDraft");
    expect(src).toContain('role="status"');
    expect(src).toContain("t.builderDraft.restoreBtn");
    expect(src).toContain("t.builderDraft.discardBtn");
    expect(src).toContain("normalizeTfYnKey");
    expect(src).toContain("parseSelectedOptionKeys");
    expect(src).toContain("toggleMultiChoiceKey");
    expect(src).toContain("t.ielts.answerKeySelectPh");
    expect(src).toContain("t.ielts.answerKeyMultiHint");
    expect(src).toContain("t.ielts.answerKeyNoOptions");
    expect(src).not.toMatch(/localStorage/);
  });

  it("wires draft autosave and recovery banner in ExerciseBuilder.tsx", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src/components/exercises/ExerciseBuilder.tsx"),
      "utf8",
    );
    expect(src).toContain("getBuilderDraftKey");
    expect(src).toContain("readBuilderDraft");
    expect(src).toContain("writeBuilderDraft");
    expect(src).toContain("clearBuilderDraft");
    expect(src).toContain('role="status"');
    expect(src).toContain("t.builderDraft.restoreBtn");
    expect(src).toContain("t.builderDraft.discardBtn");
    expect(src).not.toMatch(/localStorage/);
  });
});
