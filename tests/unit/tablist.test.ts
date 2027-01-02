import type { KeyboardEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { computeNextTabIndex, handleTabListKeyDown } from "@/lib/ui/tablist";

interface MockTabElement {
  focus: ReturnType<typeof vi.fn>;
}

function createTabKeyEvent(
  key: string,
  options?: {
    altKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
    tabCount?: number;
    omitQuerySelectorAll?: boolean;
  },
) {
  const preventDefault = vi.fn();
  const tabs: MockTabElement[] = Array.from({ length: options?.tabCount ?? 3 }, () => ({
    focus: vi.fn(),
  }));
  const querySelectorAll = vi.fn(() => tabs);

  const event = {
    key,
    altKey: options?.altKey ?? false,
    ctrlKey: options?.ctrlKey ?? false,
    metaKey: options?.metaKey ?? false,
    preventDefault,
    currentTarget: options?.omitQuerySelectorAll ? {} : { querySelectorAll },
  } as unknown as KeyboardEvent<HTMLElement>;

  return { event, preventDefault, tabs, querySelectorAll };
}

describe("computeNextTabIndex", () => {
  it("advances with ArrowRight and wraps from last tab to 0", () => {
    expect(computeNextTabIndex("ArrowRight", 0, 3)).toBe(1);
    expect(computeNextTabIndex("ArrowRight", 1, 3)).toBe(2);
    expect(computeNextTabIndex("ArrowRight", 2, 3)).toBe(0);
  });

  it("moves backward with ArrowLeft and wraps from 0 to last tab", () => {
    expect(computeNextTabIndex("ArrowLeft", 2, 3)).toBe(1);
    expect(computeNextTabIndex("ArrowLeft", 1, 3)).toBe(0);
    expect(computeNextTabIndex("ArrowLeft", 0, 3)).toBe(2);
  });

  it("jumps to 0 on Home and count - 1 on End", () => {
    expect(computeNextTabIndex("Home", 2, 4)).toBe(0);
    expect(computeNextTabIndex("Home", 0, 4)).toBe(0);
    expect(computeNextTabIndex("End", 0, 4)).toBe(3);
    expect(computeNextTabIndex("End", 3, 4)).toBe(3);
  });

  it("handles single-tab lists consistently", () => {
    expect(computeNextTabIndex("ArrowRight", 0, 1)).toBe(0);
    expect(computeNextTabIndex("ArrowLeft", 0, 1)).toBe(0);
    expect(computeNextTabIndex("Home", 0, 1)).toBe(0);
    expect(computeNextTabIndex("End", 0, 1)).toBe(0);
  });

  it("returns null for non-navigation keys", () => {
    for (const key of ["Enter", " ", "Tab", "Escape", "ArrowUp", "ArrowDown", "a"]) {
      expect(computeNextTabIndex(key, 1, 3)).toBeNull();
    }
  });

  it("returns null for empty lists or out-of-bounds indices", () => {
    expect(computeNextTabIndex("ArrowRight", 0, 0)).toBeNull();
    expect(computeNextTabIndex("ArrowLeft", 0, -1)).toBeNull();
    expect(computeNextTabIndex("Home", -1, 3)).toBeNull();
    expect(computeNextTabIndex("End", 3, 3)).toBeNull();
  });
});

describe("handleTabListKeyDown", () => {
  const KEYS = ["overview", "styling", "audit"] as const;

  it("selects and focuses the next enabled tab on ArrowRight with wrap-around", () => {
    const onSelect = vi.fn();
    const { event, preventDefault, tabs, querySelectorAll } = createTabKeyEvent("ArrowRight", {
      tabCount: KEYS.length,
    });

    handleTabListKeyDown(event, KEYS, "audit", onSelect);

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(querySelectorAll).toHaveBeenCalledWith('[role="tab"]:not([disabled])');
    expect(tabs[0].focus).toHaveBeenCalledTimes(1);
    expect(tabs[1].focus).not.toHaveBeenCalled();
    expect(tabs[2].focus).not.toHaveBeenCalled();
  });

  it("selects and focuses the previous enabled tab on ArrowLeft with wrap-around", () => {
    const onSelect = vi.fn();
    const { event, preventDefault, tabs } = createTabKeyEvent("ArrowLeft", {
      tabCount: KEYS.length,
    });

    handleTabListKeyDown(event, KEYS, "overview", onSelect);

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("audit");
    expect(tabs[2].focus).toHaveBeenCalledTimes(1);
    expect(tabs[0].focus).not.toHaveBeenCalled();
    expect(tabs[1].focus).not.toHaveBeenCalled();
  });

  it("selects and focuses the first tab on Home and the last tab on End", () => {
    const onHomeSelect = vi.fn();
    const home = createTabKeyEvent("Home", { tabCount: KEYS.length });
    handleTabListKeyDown(home.event, KEYS, "styling", onHomeSelect);
    expect(home.preventDefault).toHaveBeenCalledTimes(1);
    expect(onHomeSelect).toHaveBeenCalledWith("overview");
    expect(home.tabs[0].focus).toHaveBeenCalledTimes(1);

    const onEndSelect = vi.fn();
    const end = createTabKeyEvent("End", { tabCount: KEYS.length });
    handleTabListKeyDown(end.event, KEYS, "overview", onEndSelect);
    expect(end.preventDefault).toHaveBeenCalledTimes(1);
    expect(onEndSelect).toHaveBeenCalledWith("audit");
    expect(end.tabs[2].focus).toHaveBeenCalledTimes(1);
  });

  it("ignores non-navigation keys and modifier-key shortcuts", () => {
    const onSelect = vi.fn();

    for (const key of ["Enter", " ", "Tab", "Escape", "ArrowUp", "ArrowDown"]) {
      const { event, preventDefault, tabs } = createTabKeyEvent(key);
      handleTabListKeyDown(event, KEYS, "styling", onSelect);
      expect(preventDefault).not.toHaveBeenCalled();
      expect(tabs.every((tab) => tab.focus.mock.calls.length === 0)).toBe(true);
    }

    for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      const { event, preventDefault } = createTabKeyEvent("ArrowRight", mod);
      handleTabListKeyDown(event, KEYS, "overview", onSelect);
      expect(preventDefault).not.toHaveBeenCalled();
    }

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("does nothing when keys is empty or currentKey is not present", () => {
    const onSelect = vi.fn();

    const empty = createTabKeyEvent("ArrowRight", { tabCount: 0 });
    handleTabListKeyDown(empty.event, [] as readonly string[], "overview", onSelect);
    expect(empty.preventDefault).not.toHaveBeenCalled();

    const unknown = createTabKeyEvent("ArrowRight");
    handleTabListKeyDown(unknown.event, KEYS, "missing" as (typeof KEYS)[number], onSelect);
    expect(unknown.preventDefault).not.toHaveBeenCalled();

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("still calls preventDefault and onSelect when querySelectorAll is unavailable or returns fewer tabs", () => {
    const onSelect = vi.fn();
    const noQuery = createTabKeyEvent("End", { omitQuerySelectorAll: true });
    expect(() => handleTabListKeyDown(noQuery.event, KEYS, "overview", onSelect)).not.toThrow();
    expect(noQuery.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("audit");

    const onSelectSparse = vi.fn();
    const sparse = createTabKeyEvent("End", { tabCount: 1 });
    expect(() =>
      handleTabListKeyDown(sparse.event, KEYS, "overview", onSelectSparse),
    ).not.toThrow();
    expect(sparse.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelectSparse).toHaveBeenCalledWith("audit");
    expect(sparse.tabs[0].focus).not.toHaveBeenCalled();
  });
});
