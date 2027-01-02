export interface WritingTaskSlotItem {
  label: string;
  taskNumber?: number | null;
  promptMeta?: { taskNumber?: unknown } | null;
}

function getExplicitTaskNumber(item: WritingTaskSlotItem): 1 | 2 | null {
  const direct = item.taskNumber ?? item.promptMeta?.taskNumber;
  if (direct === 1 || direct === "1") return 1;
  if (direct === 2 || direct === "2") return 2;
  return null;
}

/**
 * Shared Task 1 vs Task 2 slot resolver used by both IeltsGraderClient and
 * the TRF Report page so rubric cards and weights always align identically.
 * Prefers explicit `taskNumber` / `promptMeta.taskNumber` before falling back to title regex.
 */
export function resolveWritingTaskSlots<T extends WritingTaskSlotItem>(
  items: T[],
): { task1: T | null; task2: T | null; slots: Array<{ item: T; slot: 1 | 2 }> } {
  if (items.length === 0) {
    return { task1: null, task2: null, slots: [] };
  }
  if (items.length === 1) {
    const only = items[0];
    const explicit = getExplicitTaskNumber(only);
    const isTask2Only =
      explicit !== null
        ? explicit === 2
        : /task\s*2/i.test(only.label) && !/task\s*1/i.test(only.label);
    return isTask2Only
      ? { task1: null, task2: only, slots: [{ item: only, slot: 2 }] }
      : { task1: only, task2: null, slots: [{ item: only, slot: 1 }] };
  }

  // Prefer explicit taskNumber metadata, then explicit Task 1 / Task 2 labels, then positional order.
  const explicitMetaT1 = items.find((it) => getExplicitTaskNumber(it) === 1);
  const explicitMetaT2 = items.find((it) => it !== explicitMetaT1 && getExplicitTaskNumber(it) === 2);
  const explicitLabelT1 =
    explicitMetaT1 ??
    items.find(
      (it) =>
        it !== explicitMetaT2 &&
        getExplicitTaskNumber(it) === null &&
        /task\s*1/i.test(it.label) &&
        !/task\s*2/i.test(it.label),
    );
  const explicitLabelT2 =
    explicitMetaT2 ??
    items.find(
      (it) =>
        it !== explicitLabelT1 &&
        getExplicitTaskNumber(it) === null &&
        /task\s*2/i.test(it.label) &&
        !/task\s*1/i.test(it.label),
    );
  const task1 = explicitLabelT1 ?? items.find((it) => it !== explicitLabelT2) ?? items[0];
  const task2 = explicitLabelT2 ?? items.find((it) => it !== task1) ?? null;

  const slots: Array<{ item: T; slot: 1 | 2 }> = items.map((item, idx) => {
    if (item === task1) return { item, slot: 1 };
    if (item === task2) return { item, slot: 2 };
    const explicit = getExplicitTaskNumber(item);
    if (explicit) return { item, slot: explicit };
    return { item, slot: idx === 0 ? 1 : 2 };
  });

  return { task1, task2, slots };
}
