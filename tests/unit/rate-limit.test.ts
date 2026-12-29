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

  it("prefers x-real-ip over spoofable x-forwarded-for and falls back to rightmost hop", () => {
    const spoofed = new Request("http://localhost", {
      headers: {
        "x-forwarded-for": "198.51.100.77, 10.0.0.1",
        "x-real-ip": "203.0.113.10",
      },
    });
    expect(getClientIp(spoofed)).toBe("203.0.113.10");

    const xffOnly = new Request("http://localhost", {
      headers: { "x-forwarded-for": "198.51.100.77, 203.0.113.25" },
    });
    expect(getClientIp(xffOnly)).toBe("203.0.113.25");
  });
});
