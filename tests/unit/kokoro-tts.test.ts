import { describe, expect, it } from "vitest";
import {
  buildTtsCacheFilename,
  resolveKokoroVoice,
} from "@/lib/vocab/kokoro-config";

describe("Kokoro TTS configuration", () => {
  it("maps UK and US accents to native Kokoro voices and allows env overrides", () => {
    expect(resolveKokoroVoice("gb", {})).toEqual({
      accent: "gb",
      voice: "bf_emma",
      lang: "en-gb",
    });
    expect(resolveKokoroVoice("us", {})).toEqual({
      accent: "us",
      voice: "af_heart",
      lang: "en-us",
    });
    expect(
      resolveKokoroVoice("gb", { KOKORO_VOICE_GB: "bm_george" }),
    ).toEqual({
      accent: "gb",
      voice: "bm_george",
      lang: "en-gb",
    });
  });

  it("builds deterministic engine-scoped cache filenames while preserving case for acronyms", () => {
    const k1 = buildTtsCacheFilename("kokoro", "gb", "bf_emma", "Ubiquitous");
    const k1Dup = buildTtsCacheFilename("kokoro", "gb", "bf_emma", " Ubiquitous ");
    const kAcronym = buildTtsCacheFilename("kokoro", "us", "af_heart", "US");
    const kPronoun = buildTtsCacheFilename("kokoro", "us", "af_heart", "us");
    const kUs = buildTtsCacheFilename("kokoro", "us", "af_heart", "Ubiquitous");
    const p1 = buildTtsCacheFilename("piper", "gb", "en_GB-alba-medium", "Ubiquitous");

    expect(k1).toBe(k1Dup);
    expect(kAcronym).not.toBe(kPronoun);
    expect(k1).toMatch(/^kokoro-gb-[a-f0-9]{24}\.wav$/);
    expect(k1).not.toBe(kUs);
    expect(k1).not.toBe(p1);
  });

  it("separates slow and normal cache filenames while keeping normal hash unchanged", () => {
    const normalDefault = buildTtsCacheFilename("kokoro", "gb", "bf_emma", "Ubiquitous");
    const normalExplicit = buildTtsCacheFilename("kokoro", "gb", "bf_emma", "Ubiquitous", "normal");
    const slow = buildTtsCacheFilename("kokoro", "gb", "bf_emma", "Ubiquitous", "slow");

    expect(normalDefault).toBe(normalExplicit);
    expect(slow).not.toBe(normalDefault);
    expect(slow).toMatch(/^kokoro-gb-[a-f0-9]{24}\.wav$/);
  });
});
