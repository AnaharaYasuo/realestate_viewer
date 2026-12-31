import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  FixedWindowRateLimiter,
  ShortTtlCache,
  buildCanonicalCacheKey,
  buildPublicCacheHeaders,
  buildRateLimitHeaders,
  extractClientIp,
  getPublicCacheRule,
  getPublicRateLimitPolicy,
} from '../../src/lib/public-endpoint-guard.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

test('getPublicCacheRule returns short TTL rules only for GET public feed & market-stats endpoints', () => {
  assert.deepEqual(getPublicCacheRule('GET', 'viewer/properties', {}), { ttlMs: 30_000 });
  assert.deepEqual(getPublicCacheRule('GET', 'viewer/market-stats', {}), { ttlMs: 60_000 });
  assert.equal(getPublicCacheRule('POST', 'viewer/properties', {}), null);
  assert.equal(getPublicCacheRule('GET', 'viewer/me', {}), null);

  assert.deepEqual(
    getPublicCacheRule('GET', 'viewer/properties', { PUBLIC_CACHE_PROPERTIES_TTL_MS: '45000' }),
    { ttlMs: 45_000 }
  );
  assert.equal(
    getPublicCacheRule('GET', 'viewer/properties', { PUBLIC_CACHE_PROPERTIES_TTL_MS: '0' }),
    null
  );
});

test('buildCanonicalCacheKey normalizes query parameter order deterministically', () => {
  const keyA = buildCanonicalCacheKey(
    'get',
    'viewer/properties',
    new URLSearchParams('limit=50&company=kenbiya&tab=all')
  );
  const keyB = buildCanonicalCacheKey(
    'GET',
    'viewer/properties',
    new URLSearchParams('tab=all&limit=50&company=kenbiya')
  );
  assert.equal(keyA, keyB);
  assert.equal(keyA, 'GET:viewer/properties?company=kenbiya&limit=50&tab=all');
});

test('ShortTtlCache supports HIT, TTL expiration, and LRU eviction at maxEntries', () => {
  let now = 1_000;
  const cache = new ShortTtlCache({ maxEntries: 2, nowFn: () => now });

  cache.set('k1', { items: [1] }, 5_000);
  cache.set('k2', { items: [2] }, 5_000);
  assert.deepEqual(cache.get('k1'), { items: [1] }); // refreshes k1 as most recent

  // Inserting k3 should evict k2 (oldest), keeping k1
  cache.set('k3', { items: [3] }, 5_000);
  assert.equal(cache.size, 2);
  assert.equal(cache.get('k2'), null);
  assert.deepEqual(cache.get('k1'), { items: [1] });
  assert.deepEqual(cache.get('k3'), { items: [3] });

  // After TTL expires, get returns null and cleans up
  now += 5_001;
  assert.equal(cache.get('k1'), null);
  assert.equal(cache.get('k3'), null);
  assert.equal(cache.size, 0);
});

test('buildPublicCacheHeaders sets public max-age for HIT/MISS and private no-store for BYPASS', () => {
  assert.deepEqual(buildPublicCacheHeaders('HIT', 30_000), {
    'X-Public-Cache': 'HIT',
    'Cache-Control': 'public, max-age=30, stale-while-revalidate=30',
  });
  assert.deepEqual(buildPublicCacheHeaders('MISS', 60_000), {
    'X-Public-Cache': 'MISS',
    'Cache-Control': 'public, max-age=60, stale-while-revalidate=60',
  });
  assert.deepEqual(buildPublicCacheHeaders('BYPASS'), {
    'X-Public-Cache': 'BYPASS',
    'Cache-Control': 'private, no-store',
  });
});

test('FixedWindowRateLimiter enforces per-window limit, emits Retry-After, and recovers next window', () => {
  let now = 10_000;
  const limiter = new FixedWindowRateLimiter({ maxBuckets: 2, nowFn: () => now });

  const r1 = limiter.consume('guest:viewer/properties:203.0.113.1', 2, 60_000);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);

  const r2 = limiter.consume('guest:viewer/properties:203.0.113.1', 2, 60_000);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  now += 15_000;
  const r3 = limiter.consume('guest:viewer/properties:203.0.113.1', 2, 60_000);
  assert.equal(r3.allowed, false);
  assert.equal(r3.remaining, 0);
  assert.equal(r3.retryAfterSeconds, 45);
  const blockedHeaders = buildRateLimitHeaders(r3);
  assert.equal(blockedHeaders['Retry-After'], '45');
  assert.equal(blockedHeaders['X-RateLimit-Limit'], '2');
  assert.equal(blockedHeaders['X-RateLimit-Remaining'], '0');

  // Window elapses -> allowed again
  now += 45_001;
  const r4 = limiter.consume('guest:viewer/properties:203.0.113.1', 2, 60_000);
  assert.equal(r4.allowed, true);
  assert.equal(r4.remaining, 1);

  // Max buckets eviction prevents unbounded growth
  limiter.consume('ip-b', 5, 60_000);
  limiter.consume('ip-c', 5, 60_000);
  assert.equal(limiter.size, 2);
});

test('extractClientIp and getPublicRateLimitPolicy resolve headers and role tiers', () => {
  assert.equal(
    extractClientIp(new Headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' })),
    '198.51.100.7'
  );
  assert.equal(extractClientIp(new Headers({ 'x-real-ip': '203.0.113.9' })), '203.0.113.9');
  assert.equal(extractClientIp(new Headers()), 'unknown');

  assert.deepEqual(getPublicRateLimitPolicy('guest', {}), { limit: 60, windowMs: 60_000 });
  assert.deepEqual(getPublicRateLimitPolicy('member', {}), { limit: 180, windowMs: 60_000 });
  assert.deepEqual(getPublicRateLimitPolicy('owner', {}), { limit: 180, windowMs: 60_000 });
});

test('backend proxy route integrates guest-only cache bypass for authenticated users and 429 guard', () => {
  const src = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'backend', '[...path]', 'route.ts'),
    'utf8'
  );
  assert.match(src, /enforcePublicRateLimit/);
  assert.match(src, /status:\s*429/);
  assert.match(src, /checkPublicCache/);
  assert.match(src, /callerRole !== 'guest'/);
  assert.match(src, /res\.status === 200/);
  assert.doesNotMatch(src, /X-Goog-IAP-JWT-Assertion/i);
});
