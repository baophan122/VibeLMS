export interface BuilderDraftEnvelope<T> {
  version: 1;
  savedAt: number;
  data: T;
}

export function getBuilderDraftKey(
  kind: "ielts" | "exercise",
  id?: string | null,
): string {
  const normalizedId = typeof id === "string" ? id.trim() : "";
  return `vibelms:draft:${kind}:${normalizedId || "new"}`;
}

export function readBuilderDraft<T>(
  key: string,
): { savedAt: number; data: T } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BuilderDraftEnvelope<T>> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.version !== 1 ||
      typeof parsed.savedAt !== "number" ||
      !Number.isFinite(parsed.savedAt) ||
      !("data" in parsed) ||
      parsed.data === undefined
    ) {
      return null;
    }
    return { savedAt: parsed.savedAt, data: parsed.data as T };
  } catch {
    return null;
  }
}

export function writeBuilderDraft<T>(key: string, data: T): boolean {
  if (typeof window === "undefined") return false;
  try {
    const envelope: BuilderDraftEnvelope<T> = {
      version: 1,
      savedAt: Date.now(),
      data,
    };
    window.localStorage.setItem(key, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function clearBuilderDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors in restricted/private contexts
  }
}
