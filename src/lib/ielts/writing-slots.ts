export interface WritingTaskSlotItem {
  label: string;
}

/**
 * Shared Task 1 vs Task 2 slot resolver used by both IeltsGraderClient and
 * the TRF Report page so rubric cards and weights always align identically.
 */
export function resolveWritingTaskSlots<T extends WritingTaskSlotItem>(
  items: T[],
): { task1: T | null; task2: T | null; slots: Array<{ item: T; slot: 1 | 2 }> } {
  if (items.length === 0) {
    return { task1: null, task2: null, slots: [] };
  }
  if (items.length === 1) {
    const only = items[0];
    const isTask2Only = /task\s*2/i.test(only.label) && !/task\s*1/i.test(only.label);
    return isTask2Only
      ? { task1: null, task2: only, slots: [{ item: only, slot: 2 }] }
      : { task1: only, task2: null, slots: [{ item: only, slot: 1 }] };
  }

  // Prefer explicit Task 1 / Task 2 labels if present; otherwise assign index 0 -> Task 1, index 1 -> Task 2.
  const explicitT1 = items.find((it) => /task\s*1/i.test(it.label) && !/task\s*2/i.test(it.label));
  const explicitT2 = items.find((it) => /task\s*2/i.test(it.label) && !/task\s*1/i.test(it.label));
  const task1 = explicitT1 ?? items[0];
  const task2 = explicitT2 ?? items.find((it) => it !== task1) ?? null;

  const slots: Array<{ item: T; slot: 1 | 2 }> = items.map((item, idx) => {
    if (item === task1) return { item, slot: 1 };
    if (item === task2) return { item, slot: 2 };
    return { item, slot: idx === 0 ? 1 : 2 };
  });

  return { task1, task2, slots };
}
