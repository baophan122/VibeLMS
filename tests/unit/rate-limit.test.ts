import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, getClientIp, resetRateLimitBuckets } from "@/lib/security/rate-limit";

describe("sliding-window rate limiter", () => {
  afterEach(() => {
    vi.useRealTimers();
    resetRateLimitBuckets();
  });

  it("allows requests within quota and blocks once exceeded", () => {
    const key = `test-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("preserves per-bucket windowMs so 60s endpoint prunes never wipe 15m or 60m auth buckets", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T12:00:00.000Z"));
    resetRateLimitBuckets();

    // Exhaust 15-minute login bucket and 60-minute password-reset bucket
    expect(checkRateLimit("login:203.0.113.5", 2, 15 * 60_000).allowed).toBe(true);
    expect(checkRateLimit("login:203.0.113.5", 2, 15 * 60_000).allowed).toBe(true);
    expect(checkRateLimit("login:203.0.113.5", 2, 15 * 60_000).allowed).toBe(false);

    expect(checkRateLimit("reset-pw:203.0.113.5", 1, 60 * 60_000).allowed).toBe(true);
    expect(checkRateLimit("reset-pw:203.0.113.5", 1, 60 * 60_000).allowed).toBe(false);

    // Advance 6 minutes (past the 60s prune interval and past a 5-min fallback) and hit 60s endpoints
    vi.advanceTimersByTime(6 * 60_000);
    expect(checkRateLimit("search:user-1", 30, 60_000).allowed).toBe(true);
    expect(checkRateLimit("verify-email:203.0.113.99", 5, 60_000).allowed).toBe(true);

    // Both the 15-minute and 60-minute auth buckets MUST still be blocked!
    const loginStillBlocked = checkRateLimit("login:203.0.113.5", 2, 15 * 60_000);
    expect(loginStillBlocked.allowed).toBe(false);
    expect(loginStillBlocked.retryAfterSec).toBeGreaterThanOrEqual(8 * 60);

    const resetStillBlocked = checkRateLimit("reset-pw:203.0.113.5", 1, 60 * 60_000);
    expect(resetStillBlocked.allowed).toBe(false);
    expect(resetStillBlocked.retryAfterSec).toBeGreaterThanOrEqual(53 * 60);

    // Advance another 10 minutes (total 16m): 15m login bucket expires, 60m reset-pw still blocked
    vi.advanceTimersByTime(10 * 60_000);
    expect(checkRateLimit("verify-email:203.0.113.99", 5, 60_000).allowed).toBe(true);
    expect(checkRateLimit("login:203.0.113.5", 2, 15 * 60_000).allowed).toBe(true);
    expect(checkRateLimit("reset-pw:203.0.113.5", 1, 60 * 60_000).allowed).toBe(false);
  });

  it("isolates auth buckets from unauthenticated email-keyed floods", () => {
    resetRateLimitBuckets();
    expect(checkRateLimit("login:198.51.100.1", 1, 15 * 60_000).allowed).toBe(true);
    expect(checkRateLimit("login:198.51.100.1", 1, 15 * 60_000).allowed).toBe(false);

    // Populate email pool keys and verify auth bucket remains intact
    for (let i = 0; i < 200; i++) {
      checkRateLimit(`forgot-email:attacker${i}@example.com`, 3, 15 * 60_000);
      checkRateLimit(`login-email:attacker${i}@example.com`, 10, 15 * 60_000);
    }
    expect(checkRateLimit("login:198.51.100.1", 1, 15 * 60_000).allowed).toBe(false);
  });

  it("keeps verify-email IP and user keys in the auth pool across a 10,001-key forgot-email flood", () => {
    resetRateLimitBuckets();

    expect(checkRateLimit("verify-email:1.2.3.4", 1, 15 * 60_000).allowed).toBe(true);
    expect(checkRateLimit("verify-email:1.2.3.4", 1, 15 * 60_000).allowed).toBe(false);

    expect(checkRateLimit("verify-email:user:abc", 1, 15 * 60_000).allowed).toBe(true);
    expect(checkRateLimit("verify-email:user:abc", 1, 15 * 60_000).allowed).toBe(false);

    for (let i = 0; i < 10_001; i++) {
      checkRateLimit(`forgot-email:flood-${i}@example.com`, 3, 15 * 60_000);
    }

    expect(checkRateLimit("verify-email:1.2.3.4", 1, 15 * 60_000).allowed).toBe(false);
    expect(checkRateLimit("verify-email:user:abc", 1, 15 * 60_000).allowed).toBe(false);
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
