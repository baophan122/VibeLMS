interface Bucket {
  timestamps: number[];
  windowMs: number;
}

type BucketPoolName = "auth" | "email" | "general";

interface RateLimitStore {
  pools: Record<BucketPoolName, Map<string, Bucket>>;
  lastPrune: Record<BucketPoolName, number>;
}

const MAX_BUCKETS_PER_POOL = 10_000;

const globalForRateLimit = globalThis as unknown as {
  __vibelmsRateLimitStore?: RateLimitStore;
};

function getRateLimitStore(): RateLimitStore {
  if (!globalForRateLimit.__vibelmsRateLimitStore) {
    globalForRateLimit.__vibelmsRateLimitStore = {
      pools: {
        auth: new Map<string, Bucket>(),
        email: new Map<string, Bucket>(),
        general: new Map<string, Bucket>(),
      },
      lastPrune: {
        auth: Date.now(),
        email: Date.now(),
        general: Date.now(),
      },
    };
  }
  return globalForRateLimit.__vibelmsRateLimitStore;
}

const AUTH_BUCKET_PREFIX_RE =
  /^(?:login|register|setup|forgot-ip|reset-pw|verify-email|resend-verify|change-pw):/;
const EMAIL_BUCKET_PREFIX_RE = /^(?:forgot|login|resend-verify)-email:/;

function resolvePoolName(key: string): BucketPoolName {
  if (EMAIL_BUCKET_PREFIX_RE.test(key)) {
    return "email";
  }
  if (AUTH_BUCKET_PREFIX_RE.test(key)) {
    return "auth";
  }
  return "general";
}

function pruneOldBuckets(
  store: RateLimitStore,
  poolName: BucketPoolName,
  now: number,
  incomingKey: string,
) {
  const buckets = store.pools[poolName];
  if (now - store.lastPrune[poolName] >= 60_000) {
    store.lastPrune[poolName] = now;
    for (const [k, b] of buckets.entries()) {
      const alive = b.timestamps.filter((t) => now - t < b.windowMs);
      if (alive.length === 0) buckets.delete(k);
      else b.timestamps = alive;
    }
  }
  const maxBeforeInsert = buckets.has(incomingKey)
    ? MAX_BUCKETS_PER_POOL
    : MAX_BUCKETS_PER_POOL - 1;
  while (buckets.size > maxBeforeInsert) {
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
 * Each bucket tracks its own windowMs and auth/email/general keys live in
 * isolated pools anchored on globalThis so short-window endpoints or
 * unauthenticated email-key floods cannot collapse or evict auth windows.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const store = getRateLimitStore();
  const poolName = resolvePoolName(key);
  const buckets = store.pools[poolName];

  pruneOldBuckets(store, poolName, now, key);

  const existing = buckets.get(key);
  const effectiveWindowMs = Math.max(1, windowMs);
  const bucket: Bucket = existing
    ? {
        timestamps: existing.timestamps.filter((t) => now - t < effectiveWindowMs),
        windowMs: effectiveWindowMs,
      }
    : { timestamps: [], windowMs: effectiveWindowMs };

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((effectiveWindowMs - (now - oldest)) / 1000));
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
  const store = getRateLimitStore();
  store.pools.auth.clear();
  store.pools.email.clear();
  store.pools.general.clear();
  store.lastPrune.auth = 0;
  store.lastPrune.email = 0;
  store.lastPrune.general = 0;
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
