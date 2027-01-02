import type { KeyboardEvent } from "react";

/**
 * Computes the next tab index for horizontal WAI-ARIA tablist navigation.
 * Supports ArrowRight, ArrowLeft (wrapping), Home, and End.
 */
export function computeNextTabIndex(
  key: string,
  currentIndex: number,
  count: number,
): number | null {
  if (count <= 0 || currentIndex < 0 || currentIndex >= count) {
    return null;
  }

  switch (key) {
    case "ArrowRight":
      return (currentIndex + 1) % count;
    case "ArrowLeft":
      return (currentIndex - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/**
 * Standard WAI-ARIA keyboard handler for horizontal `role="tablist"` containers.
 * Moves selection and roving focus across enabled `[role="tab"]` buttons on
 * ArrowLeft, ArrowRight, Home, and End.
 */
export function handleTabListKeyDown<T extends string>(
  e: KeyboardEvent<HTMLElement>,
  keys: readonly T[],
  currentKey: T,
  onSelect: (key: T) => void,
): void {
  if (e.altKey || e.ctrlKey || e.metaKey) return;

  const currentIndex = keys.indexOf(currentKey);
  const nextIdx = computeNextTabIndex(e.key, currentIndex, keys.length);
  if (nextIdx === null) return;

  e.preventDefault();
  onSelect(keys[nextIdx]);

  if (e.currentTarget && typeof e.currentTarget.querySelectorAll === "function") {
    const tabs = e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])');
    tabs[nextIdx]?.focus();
  }
}
