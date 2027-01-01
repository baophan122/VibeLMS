import { describe, expect, it } from "vitest";
import { MESSAGES, resolveNavLabel } from "@/lib/i18n/messages";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

describe("EN/VI i18n messages", () => {
  it("keeps identical keys between English and Vietnamese dictionaries", () => {
    const enKeys = flattenKeys(MESSAGES.en as unknown as Record<string, unknown>);
    const viKeys = flattenKeys(MESSAGES.vi as unknown as Record<string, unknown>);
    expect(viKeys).toEqual(enKeys);
  });

  it("translates default sidebar labels to Vietnamese while preserving custom admin names", () => {
    expect(resolveNavLabel("Vocabulary", "vocab", "vi")).toBe("Từ vựng");
    expect(resolveNavLabel("IELTS Practice", "ielts", "vi")).toBe("Luyện thi IELTS");
    expect(resolveNavLabel("Word Bank", "vocab", "vi")).toBe("Word Bank");
    expect(resolveNavLabel("Vocabulary", "vocab", "en")).toBe("Vocabulary");
  });

  it("enforces AGENTS.md UI copy bans across both EN and VI dictionaries", () => {
    const forbiddenPatterns = [
      /\bFSRS-?7\b/i,
      /\bPiperTTS\b/i,
      /\bZod\b/,
      /\bSQLite\b/i,
      /\bMediaRecorder\b/,
      /\bGotenberg\b/i,
      /\bPDF\.js\b/i,
      /\bMediabunny\b/i,
      /\bWebCodecs\b/i,
      /\.onnx\b/i,
      /\bMax\s+30\s*MB\s+per\s+file\b/i,
      /Tối đa\s+30\s*MB\s+mỗi tệp/i,
    ];

    const collectEntries = (obj: Record<string, unknown>, prefix = ""): Array<[string, string]> => {
      const out: Array<[string, string]> = [];
      for (const [k, v] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === "object" && !Array.isArray(v)) {
          out.push(...collectEntries(v as Record<string, unknown>, next));
        } else if (typeof v === "string") {
          out.push([next, v]);
        }
      }
      return out;
    };

    const violations: string[] = [];
    for (const [locale, dict] of [
      ["en", MESSAGES.en],
      ["vi", MESSAGES.vi],
    ] as const) {
      for (const [key, val] of collectEntries(dict as unknown as Record<string, unknown>)) {
        for (const re of forbiddenPatterns) {
          if (re.test(val)) {
            violations.push(`${locale}.${key}: matched ${re} in "${val}"`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
