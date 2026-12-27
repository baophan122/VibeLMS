import { describe, expect, it } from "vitest";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

describe("sliding-window rate limiter", () => {
  it("allows requests within quota and blocks once exceeded", () => {
    const key = `test-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("extracts client IP safely from proxy headers", () => {
    const req = new Request("http://localhost", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
    });
    expect(getClientIp(req)).toBe("203.0.113.10");
  });
});
