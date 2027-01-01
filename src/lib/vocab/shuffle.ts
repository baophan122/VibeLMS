/**
 * Fisher-Yates shuffle returning a new array.
 * When `avoidSameFirst` is true and at least 2 distinct items exist, ensures
 * the first element changes so clicking Shuffle gives immediate visual feedback.
 */
export function shuffleItems<T>(
  items: readonly T[],
  options?: { avoidSameFirst?: boolean; getKey?: (item: T) => string },
): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (options?.avoidSameFirst && arr.length >= 2) {
    const keyOf = options.getKey ?? ((x: T) => String(x));
    const origFirstKey = keyOf(items[0]);
    if (keyOf(arr[0]) === origFirstKey) {
      const swapIdx = arr.findIndex((item, idx) => idx > 0 && keyOf(item) !== origFirstKey);
      if (swapIdx > 0) {
        [arr[0], arr[swapIdx]] = [arr[swapIdx], arr[0]];
      }
    }
  }
  return arr;
}
