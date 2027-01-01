import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { canRunInitialSetup } from "@/lib/auth/setup";

describe("initial administrator setup", () => {
  it("only allows setup when zero users exist", () => {
    expect(canRunInitialSetup(0)).toBe(true);
    expect(canRunInitialSetup(1)).toBe(false);
    expect(canRunInitialSetup(10)).toBe(false);
  });
});
