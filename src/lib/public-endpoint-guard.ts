export type CallerRole = 'guest' | 'member' | 'owner';

export interface PublicCacheRule {
  ttlMs: number;
}

export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export interface HeaderMapLike {
  get(name: string): string | null;
}

const DEFAULT_PROPERTIES_CACHE_TTL_MS = 30_000;
const DEFAULT_MARKET_STATS_CACHE_TTL_MS = 60_000;
const MAX_PUBLIC_CACHE_TTL_MS = 300_000;
const MIN_PUBLIC_CACHE_TTL_MS = 1_000;
const DEFAULT_CACHE_MAX_ENTRIES = 200;

const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_RATE_LIMIT_MAX_GUEST = 60;
const DEFAULT_RATE_LIMIT_MAX_AUTH = 180;
const DEFAULT_RATE_LIMIT_MAX_BUCKETS = 5_000;

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  const floored = Math.floor(parsed);
  if (floored <= 0 && min === 0) return 0;
  return Math.min(max, Math.max(min, floored));
}

export function getPublicCacheRule(
  method: string,
  routePath: string,
  env: Record<string, string | undefined> = process.env
): PublicCacheRule | null {
  if (method.toUpperCase() !== 'GET') return null;

  if (routePath === 'viewer/properties') {
    const ttlMs = parseBoundedInt(
      env.PUBLIC_CACHE_PROPERTIES_TTL_MS,
      DEFAULT_PROPERTIES_CACHE_TTL_MS,
      0,
      MAX_PUBLIC_CACHE_TTL_MS
    );
    return ttlMs >= MIN_PUBLIC_CACHE_TTL_MS ? { ttlMs } : null;
  }

  if (routePath === 'viewer/market-stats') {
    const ttlMs = parseBoundedInt(
      env.PUBLIC_CACHE_MARKET_STATS_TTL_MS,
      DEFAULT_MARKET_STATS_CACHE_TTL_MS,
      0,
      MAX_PUBLIC_CACHE_TTL_MS
    );
    return ttlMs >= MIN_PUBLIC_CACHE_TTL_MS ? { ttlMs } : null;
  }

  return null;
}

export function buildCanonicalCacheKey(
  method: string,
  routePath: string,
  searchParams: URLSearchParams
): string {
  const entries = Array.from(searchParams.entries()).sort(([ka, va], [kb, vb]) => {
    const keyCmp = ka.localeCompare(kb);
    return keyCmp === 0 ? va.localeCompare(vb) : keyCmp;
  });
  const normalizedQuery = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${method.toUpperCase()}:${routePath}?${normalizedQuery}`;
}

export function buildPublicCacheHeaders(
  status: 'HIT' | 'MISS' | 'BYPASS',
  ttlMs?: number
): Record<string, string> {
  if (status === 'BYPASS' || !ttlMs || ttlMs <= 0) {
    return {
      'X-Public-Cache': 'BYPASS',
      'Cache-Control': 'private, no-store',
    };
  }
  const ttlSec = Math.max(1, Math.floor(ttlMs / 1000));
  return {
    'X-Public-Cache': status,
    'Cache-Control': `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec}`,
  };
}

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

export class ShortTtlCache<T = unknown> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly nowFn: () => number;

  constructor(options?: { maxEntries?: number; nowFn?: () => number }) {
    this.maxEntries = Math.max(1, options?.maxEntries ?? DEFAULT_CACHE_MAX_ENTRIES);
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  get(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs <= this.nowFn()) {
      this.store.delete(key);
      return null;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number): void {
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) return;
    const now = this.nowFn();
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      this.evictExpiredOrOldest(now);
    }
    this.store.set(key, { value, expiresAtMs: now + ttlMs });
  }

  private evictExpiredOrOldest(now: number): void {
    for (const [k, entry] of this.store.entries()) {
      if (entry.expiresAtMs <= now) {
        this.store.delete(k);
      }
    }
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
  }
}

export function extractClientIp(headers: HeaderMapLike): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 128);
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 128);
  return 'unknown';
}

export function getPublicRateLimitPolicy(
  role: CallerRole,
  env: Record<string, string | undefined> = process.env
): RateLimitPolicy {
  const windowMs = parseBoundedInt(
    env.PUBLIC_RATE_LIMIT_WINDOW_MS,
    DEFAULT_RATE_LIMIT_WINDOW_MS,
    1_000,
    3_600_000
  );
  const limit =
    role === 'guest'
      ? parseBoundedInt(env.PUBLIC_RATE_LIMIT_MAX_GUEST, DEFAULT_RATE_LIMIT_MAX_GUEST, 1, 10_000)
      : parseBoundedInt(env.PUBLIC_RATE_LIMIT_MAX_AUTH, DEFAULT_RATE_LIMIT_MAX_AUTH, 1, 10_000);
  return { limit, windowMs };
}

export function buildRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAtMs / 1000)),
  };
  if (!result.allowed) {
    headers['Retry-After'] = String(Math.max(1, result.retryAfterSeconds));
  }
  return headers;
}

interface RateBucket {
  count: number;
  resetAtMs: number;
}

export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly maxBuckets: number;
  private readonly nowFn: () => number;

  constructor(options?: { maxBuckets?: number; nowFn?: () => number }) {
    this.maxBuckets = Math.max(1, options?.maxBuckets ?? DEFAULT_RATE_LIMIT_MAX_BUCKETS);
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  get size(): number {
    return this.buckets.size;
  }

  clear(): void {
    this.buckets.clear();
  }

  consume(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = this.nowFn();
    const safeLimit = Math.max(1, Math.floor(limit));
    const safeWindow = Math.max(1_000, Math.floor(windowMs));

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAtMs <= now) {
      if (!existing && this.buckets.size >= this.maxBuckets) {
        this.sweep(now);
      }
      const resetAtMs = now + safeWindow;
      this.buckets.set(key, { count: 1, resetAtMs });
      return {
        allowed: true,
        limit: safeLimit,
        remaining: Math.max(0, safeLimit - 1),
        resetAtMs,
        retryAfterSeconds: 0,
      };
    }

    if (existing.count >= safeLimit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
      return {
        allowed: false,
        limit: safeLimit,
        remaining: 0,
        resetAtMs: existing.resetAtMs,
        retryAfterSeconds,
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      limit: safeLimit,
      remaining: Math.max(0, safeLimit - existing.count),
      resetAtMs: existing.resetAtMs,
      retryAfterSeconds: 0,
    };
  }

  private sweep(now: number): void {
    for (const [k, bucket] of this.buckets.entries()) {
      if (bucket.resetAtMs <= now) {
        this.buckets.delete(k);
      }
    }
    if (this.buckets.size >= this.maxBuckets) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) {
        this.buckets.delete(oldestKey);
      }
    }
  }
}

const globalForPublicGuard = globalThis as unknown as {
  __estateScopePublicCache?: ShortTtlCache<unknown>;
  __estateScopePublicRateLimiter?: FixedWindowRateLimiter;
};

export function getSharedPublicResponseCache(): ShortTtlCache<unknown> {
  if (!globalForPublicGuard.__estateScopePublicCache) {
    globalForPublicGuard.__estateScopePublicCache = new ShortTtlCache<unknown>();
  }
  return globalForPublicGuard.__estateScopePublicCache;
}

export function getSharedPublicRateLimiter(): FixedWindowRateLimiter {
  if (!globalForPublicGuard.__estateScopePublicRateLimiter) {
    globalForPublicGuard.__estateScopePublicRateLimiter = new FixedWindowRateLimiter();
  }
  return globalForPublicGuard.__estateScopePublicRateLimiter;
}
