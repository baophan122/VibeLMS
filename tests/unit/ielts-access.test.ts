import { describe, expect, it } from "vitest";
import { canAccessIeltsPractice } from "../../src/lib/auth/ielts-access";

describe("canAccessIeltsPractice", () => {
  it("always allows teachers and admins", () => {
    expect(canAccessIeltsPractice("ADMIN", false)).toBe(true);
    expect(canAccessIeltsPractice("TEACHER", false)).toBe(true);
  });

  it("allows students only when enrolled in an IELTS class", () => {
    expect(canAccessIeltsPractice("STUDENT", true)).toBe(true);
    expect(canAccessIeltsPractice("STUDENT", false)).toBe(false);
  });
});
