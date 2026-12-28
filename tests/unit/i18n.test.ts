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
});
