import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type TtsAccent = "gb" | "us";
export type TtsSpeed = "normal" | "slow";

export interface KokoroVoiceSpec {
  accent: TtsAccent;
  voice: string;
  lang: "en-gb" | "en-us";
}

export const KOKORO_MODEL_CANDIDATES = [
  "kokoro-v1.0.int8.onnx",
  "kokoro-v1.0.fp16.onnx",
  "kokoro-v1.0.onnx",
] as const;

export const KOKORO_VOICES_FILENAME = "voices-v1.0.bin";

export function resolveKokoroVoice(
  accent: TtsAccent,
  env: Record<string, string | undefined> = process.env,
): KokoroVoiceSpec {
  if (accent === "us") {
    return {
      accent: "us",
      voice: (env.KOKORO_VOICE_US || "af_heart").trim() || "af_heart",
      lang: "en-us",
    };
  }
  return {
    accent: "gb",
    voice: (env.KOKORO_VOICE_GB || "bf_emma").trim() || "bf_emma",
    lang: "en-gb",
  };
}

export function buildTtsCacheFilename(
  engine: "kokoro" | "piper",
  accent: TtsAccent,
  voiceName: string,
  text: string,
  speed: TtsSpeed = "normal",
  format: "mp3" | "wav" = "mp3",
): string {
  const speedSuffix = speed === "slow" ? ":slow" : "";
  const hash = crypto
    .createHash("sha256")
    .update(`${engine}:${accent}:${voiceName}:${text.trim()}${speedSuffix}`)
    .digest("hex")
    .slice(0, 24);
  return `${engine}-${accent}-${hash}.${format}`;
}

const KOKORO_FILES_HIT_TTL_MS = 60_000;
const KOKORO_FILES_MISS_TTL_MS = 15_000;

interface CachedKokoroFiles {
  cacheKey: string;
  value: { modelPath: string; voicesPath: string } | null;
  expiresAt: number;
}

const globalForKokoroConfig = globalThis as typeof globalThis & {
  __vibeKokoroFilesCache?: CachedKokoroFiles | null;
};

export function invalidateKokoroFilesCache(): void {
  globalForKokoroConfig.__vibeKokoroFilesCache = null;
}

function scanKokoroFiles(
  env: Record<string, string | undefined>,
  cwd: string,
): { modelPath: string; voicesPath: string } | null {
  const candidateDirs: string[] = [];
  if (env.KOKORO_MODEL_DIR) {
    candidateDirs.push(path.resolve(/*turbopackIgnore: true*/ env.KOKORO_MODEL_DIR));
  }
  candidateDirs.push(path.resolve(/*turbopackIgnore: true*/ cwd, "data", "kokoro"));
  candidateDirs.push("/opt/kokoro-models");

  for (const dir of candidateDirs) {
    const voicesPath = path.join(/*turbopackIgnore: true*/ dir, KOKORO_VOICES_FILENAME);
    if (!fs.existsSync(/*turbopackIgnore: true*/ voicesPath)) continue;

    if (env.KOKORO_MODEL_FILE) {
      const explicit = path.join(/*turbopackIgnore: true*/ dir, env.KOKORO_MODEL_FILE);
      if (fs.existsSync(/*turbopackIgnore: true*/ explicit)) {
        return { modelPath: explicit, voicesPath };
      }
    }

    for (const filename of KOKORO_MODEL_CANDIDATES) {
      const modelPath = path.join(/*turbopackIgnore: true*/ dir, filename);
      if (fs.existsSync(/*turbopackIgnore: true*/ modelPath)) {
        return { modelPath, voicesPath };
      }
    }
  }
  return null;
}

export function findKokoroFiles(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): { modelPath: string; voicesPath: string } | null {
  const isDefaultCall = env === process.env && cwd === process.cwd();
  if (!isDefaultCall) {
    return scanKokoroFiles(env, cwd);
  }

  const now = Date.now();
  const cacheKey = `${cwd}|${env.KOKORO_MODEL_DIR ?? ""}|${env.KOKORO_MODEL_FILE ?? ""}`;
  const cached = globalForKokoroConfig.__vibeKokoroFilesCache;
  if (cached && cached.cacheKey === cacheKey && cached.expiresAt > now) {
    return cached.value ? { ...cached.value } : null;
  }

  const resolved = scanKokoroFiles(env, cwd);
  globalForKokoroConfig.__vibeKokoroFilesCache = {
    cacheKey,
    value: resolved,
    expiresAt: now + (resolved ? KOKORO_FILES_HIT_TTL_MS : KOKORO_FILES_MISS_TTL_MS),
  };
  return resolved ? { ...resolved } : null;
}
