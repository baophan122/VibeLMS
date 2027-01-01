import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { collectPrewarmTexts, normalizeTtsText } from "@/lib/vocab/tts-prewarm";
import { shuffleItems } from "@/lib/vocab/shuffle";
import {
  __clearAudioCacheForTests,
  isAudioCached,
  prefetchAudio,
} from "@/lib/vocab/tts-client";

describe("Vocabulary audio pre-warming, lookahead prefetch & shuffle", () => {
  afterEach(() => {
    __clearAudioCacheForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("normalizeTtsText & collectPrewarmTexts", () => {
    it("normalizes whitespace and rejects empty or >240 char strings", () => {
      expect(normalizeTtsText("  hello\n\tworld  ")).toBe("hello world");
      expect(normalizeTtsText("   ")).toBe("");
      expect(normalizeTtsText("a".repeat(241))).toBe("");
    });

    it("prioritizes unique terms before example sentences and respects maxItems", () => {
      const items = [
        { term: "ubiquitous", exampleSentence: "Smartphones are ubiquitous today." },
        { term: "resilient", exampleSentence: "Coastal ecosystems are resilient." },
        { term: "ubiquitous", exampleSentence: "Smartphones are ubiquitous today." },
      ];
      expect(collectPrewarmTexts(items, { includeExamples: true, maxItems: 3 })).toEqual([
        "ubiquitous",
        "resilient",
        "Smartphones are ubiquitous today.",
      ]);
      expect(collectPrewarmTexts(items, { includeExamples: false })).toEqual([
        "ubiquitous",
        "resilient",
      ]);
    });
  });

  describe("shuffleItems", () => {
    it("preserves all elements without mutating the input array", () => {
      const orig = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
      const out = shuffleItems(orig);
      expect(orig.map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
      expect(out.map((x) => x.id).sort()).toEqual(["a", "b", "c", "d"]);
    });

    it("guarantees a different first item when avoidSameFirst is enabled", () => {
      const orig = [{ id: "a" }, { id: "b" }];
      for (let i = 0; i < 20; i++) {
        const out = shuffleItems(orig, { avoidSameFirst: true, getKey: (x) => x.id });
        expect(out[0].id).toBe("b");
        expect(out[1].id).toBe("a");
      }
    });

    it("handles single-item and empty arrays safely", () => {
      expect(shuffleItems([], { avoidSameFirst: true })).toEqual([]);
      expect(shuffleItems(["only"], { avoidSameFirst: true })).toEqual(["only"]);
    });
  });

  describe("prefetchAudio client lookahead", () => {
    it("prefetches upcoming clips into blob cache and skips duplicates", async () => {
      const fetchedUrls: string[] = [];
      vi.stubGlobal("window", {});
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          fetchedUrls.push(url);
          return new Response(new Uint8Array([82, 73, 70, 70]), {
            status: 200,
            headers: { "Content-Type": "audio/wav" },
          });
        }),
      );
      vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:mock-${fetchedUrls.length}`);
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

      prefetchAudio(["ephemeral", "ephemeral", "mitigate", "alleviate", "ignored-4th"], "gb", 3);
      await new Promise((r) => setTimeout(r, 30));

      expect(fetchedUrls).toHaveLength(3);
      expect(isAudioCached("ephemeral", "gb")).toBe(true);
      expect(isAudioCached("mitigate", "gb")).toBe(true);
      expect(isAudioCached("alleviate", "gb")).toBe(true);
      expect(isAudioCached("ignored-4th", "gb")).toBe(false);

      // Re-prefetching already-cached terms should issue zero extra fetches
      prefetchAudio(["ephemeral", "mitigate"], "gb", 3);
      await new Promise((r) => setTimeout(r, 20));
      expect(fetchedUrls).toHaveLength(3);
    });
  });
});
