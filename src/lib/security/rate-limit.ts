interface Bucket {
  timestamps: number[];
}

const MAX_BUCKETS = 10_000;
const buckets = new Map<string, Bucket>();
let lastPrune = Date.now();

function pruneOldBuckets(now: number, maxAgeMs: number) {
  if (now - lastPrune < 60_000 && buckets.size <= MAX_BUCKETS) return;
  lastPrune = now;
  for (const [k, b] of buckets.entries()) {
    const alive = b.timestamps.filter((t) => now - t < maxAgeMs);
    if (alive.length === 0) buckets.delete(k);
    else b.timestamps = alive;
  }
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter.
 * Fits single-instance SQLite VPS deployments cleanly (zero Redis dependency).
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  pruneOldBuckets(now, Math.max(windowMs, 300_000));

  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    buckets.delete(key);
    buckets.set(key, bucket);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  bucket.timestamps.push(now);
  buckets.delete(key);
  buckets.set(key, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    retryAfterSec: 0,
  };
}

export function resetRateLimitBuckets(): void {
  buckets.clear();
}

export function getClientIp(request: Request): string {
  // Trust reverse-proxy IP headers only when TRUST_PROXY_HEADERS is enabled (default true behind Caddy).
  const trustProxy = (process.env.TRUST_PROXY_HEADERS ?? "true").trim().toLowerCase() !== "false";
  if (!trustProxy) {
    return "local";
  }
  // Prefer X-Real-IP (overwritten by Caddy from {remote_host}) so clients cannot spoof X-Forwarded-For.
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 64);
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (hops.length > 0) {
      return hops[hops.length - 1].slice(0, 64);
    }
  }
  return "unknown";
}
