import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildTtsCacheFilename,
  findKokoroFiles,
  invalidateKokoroFilesCache,
  KOKORO_VOICES_FILENAME,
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
    expect(k1).toMatch(/^kokoro-gb-[a-f0-9]{24}\.mp3$/);
    expect(k1).not.toBe(kUs);
    expect(k1).not.toBe(p1);

    const wavFilename = buildTtsCacheFilename("kokoro", "gb", "bf_emma", "Ubiquitous", "normal", "wav");
    expect(wavFilename).toBe(k1.replace(/\.mp3$/, ".wav"));
  });

  it("separates slow and normal cache filenames while keeping normal hash unchanged", () => {
    const normalDefault = buildTtsCacheFilename("kokoro", "gb", "bf_emma", "Ubiquitous");
    const normalExplicit = buildTtsCacheFilename("kokoro", "gb", "bf_emma", "Ubiquitous", "normal");
    const slow = buildTtsCacheFilename("kokoro", "gb", "bf_emma", "Ubiquitous", "slow");

    expect(normalDefault).toBe(normalExplicit);
    expect(slow).not.toBe(normalDefault);
    expect(slow).toMatch(/^kokoro-gb-[a-f0-9]{24}\.mp3$/);
  });

  it("caches findKokoroFiles for default env/cwd while keeping custom calls uncached", async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-kokoro-cfg-"));
    const prevDir = process.env.KOKORO_MODEL_DIR;
    try {
      await fsp.writeFile(path.join(tmpDir, KOKORO_VOICES_FILENAME), "voices");
      await fsp.writeFile(path.join(tmpDir, "kokoro-v1.0.int8.onnx"), "model");

      // Custom env/cwd calls remain uncached
      const custom1 = findKokoroFiles({ KOKORO_MODEL_DIR: tmpDir }, tmpDir);
      expect(custom1?.modelPath).toBe(path.join(tmpDir, "kokoro-v1.0.int8.onnx"));

      // Default (process.env, process.cwd()) call caches existsSync lookups
      process.env.KOKORO_MODEL_DIR = tmpDir;
      invalidateKokoroFilesCache();
      const existsSpy = vi.spyOn(fs, "existsSync");
      const first = findKokoroFiles();
      const firstCallCount = existsSpy.mock.calls.length;
      expect(first?.voicesPath).toBe(path.join(tmpDir, KOKORO_VOICES_FILENAME));
      expect(firstCallCount).toBeGreaterThan(0);

      const second = findKokoroFiles();
      expect(second).toEqual(first);
      expect(existsSpy.mock.calls.length).toBe(firstCallCount);

      invalidateKokoroFilesCache();
      findKokoroFiles();
      expect(existsSpy.mock.calls.length).toBeGreaterThan(firstCallCount);
      existsSpy.mockRestore();
    } finally {
      invalidateKokoroFilesCache();
      if (prevDir === undefined) delete process.env.KOKORO_MODEL_DIR;
      else process.env.KOKORO_MODEL_DIR = prevDir;
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
