import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { canAccessIeltsPractice } from "../../src/lib/auth/ielts-access";

describe("canAccessIeltsPractice", () => {
  it("always allows teachers and admins", () => {
    expect(canAccessIeltsPractice("ADMIN", false)).toBe(true);
    expect(canAccessIeltsPractice("TEACHER", false)).toBe(true);
  });

  it("allows students enrolled in an IELTS class or granted 1-on-1 IELTS mode", () => {
    expect(canAccessIeltsPractice("STUDENT", true)).toBe(true);
    expect(canAccessIeltsPractice("STUDENT", false)).toBe(false);
    expect(canAccessIeltsPractice("STUDENT", false, true)).toBe(true);
    expect(canAccessIeltsPractice("STUDENT", false, false)).toBe(false);
  });
});
