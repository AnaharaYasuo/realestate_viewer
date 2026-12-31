import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { createSessionFetcher } from '../../src/lib/api/sessionFetch.ts';
import { isSameOriginRequest } from '../../src/lib/csrf.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

function makeRequest({ method = 'POST', url = 'https://app.example.com/api/backend/viewer/triage', headers = {} }) {
  const normalized = new Headers(headers);
  return {
    method,
    url,
    nextUrl: { origin: new URL(url).origin },
    headers: normalized,
  };
}

test('createSessionFetcher deduplicates concurrent 401 refreshes (Single-Flight) and retries once', async () => {
  let refreshCount = 0;
  let expiredCount = 0;
  let refreshed = false;
  const seenCalls = [];

  const mockFetch = async (input, init) => {
    const url = String(input);
    seenCalls.push({
      url,
      credentials: init?.credentials,
      xRequestedWith: new Headers(init?.headers).get('X-Requested-With'),
    });
    if (!refreshed) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
    }
    return new Response(JSON.stringify({ ok: true, url }), { status: 200 });
  };

  const fetcher = createSessionFetcher({
    fetchImpl: mockFetch,
    refreshSession: async () => {
      refreshCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      refreshed = true;
      return true;
    },
    onSessionExpired: () => {
      expiredCount += 1;
    },
  });

  const [r1, r2, r3] = await Promise.all([
    fetcher('/api/backend/viewer/a'),
    fetcher('/api/backend/viewer/b'),
    fetcher('/api/backend/viewer/c'),
  ]);

  assert.equal(refreshCount, 1, '3 concurrent 401s must share exactly 1 refreshSession call');
  assert.equal(expiredCount, 0);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r3.status, 200);
  assert.equal(seenCalls.length, 6);
  for (const call of seenCalls) {
    assert.equal(call.credentials, 'same-origin');
    assert.equal(call.xRequestedWith, 'estatescope-web');
  }
});

test('createSessionFetcher calls onSessionExpired and does not retry when refresh fails', async () => {
  let fetchCount = 0;
  let expiredCount = 0;

  const fetcher = createSessionFetcher({
    fetchImpl: async () => {
      fetchCount += 1;
      return new Response(JSON.stringify({ error: 'expired' }), { status: 401 });
    },
    refreshSession: async () => false,
    onSessionExpired: () => {
      expiredCount += 1;
    },
  });

  const res = await fetcher('/api/backend/viewer/search-profiles', { method: 'POST' });
  assert.equal(res.status, 401);
  assert.equal(fetchCount, 1);
  assert.equal(expiredCount, 1);
});

test('createSessionFetcher triggers onSessionExpired if retried request still returns 401', async () => {
  let fetchCount = 0;
  let expiredCount = 0;

  const fetcher = createSessionFetcher({
    fetchImpl: async () => {
      fetchCount += 1;
      return new Response(JSON.stringify({ error: 'revoked' }), { status: 401 });
    },
    refreshSession: async () => true,
    onSessionExpired: () => {
      expiredCount += 1;
    },
  });

  const res = await fetcher('/api/backend/viewer/triage');
  assert.equal(res.status, 401);
  assert.equal(fetchCount, 2, 'must retry at most once to avoid infinite loops');
  assert.equal(expiredCount, 1);
});

test('isSameOriginRequest allows GET unconditionally and blocks cross-origin state-changing requests', () => {
  assert.equal(
    isSameOriginRequest(
      makeRequest({ method: 'GET', headers: { origin: 'https://evil.example' } }),
      { appOrigin: 'https://app.example.com', nodeEnv: 'production' }
    ),
    true
  );

  assert.equal(
    isSameOriginRequest(
      makeRequest({ method: 'POST', headers: { origin: 'https://app.example.com' } }),
      { appOrigin: 'https://app.example.com', nodeEnv: 'production' }
    ),
    true
  );

  assert.equal(
    isSameOriginRequest(
      makeRequest({ method: 'POST', headers: { origin: 'https://evil.example' } }),
      { appOrigin: 'https://app.example.com', nodeEnv: 'production' }
    ),
    false
  );

  assert.equal(
    isSameOriginRequest(
      makeRequest({ method: 'DELETE', headers: { referer: 'https://evil.example/attack' } }),
      { appOrigin: 'https://app.example.com', nodeEnv: 'production' }
    ),
    false
  );

  assert.equal(
    isSameOriginRequest(
      makeRequest({ method: 'PATCH', headers: { 'x-requested-with': 'estatescope-web' } }),
      { appOrigin: 'https://app.example.com', nodeEnv: 'production' }
    ),
    true
  );

  assert.equal(
    isSameOriginRequest(
      makeRequest({ method: 'POST', headers: {} }),
      { appOrigin: 'https://app.example.com', nodeEnv: 'production' }
    ),
    false
  );
});

test('legacy custom HMAC auth, preview-login, and app-level IAP JWT forwarding are removed', () => {
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, 'src', 'lib', 'auth-server.ts')),
    false,
    'legacy auth-server.ts must be deleted'
  );
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, 'src', 'app', 'api', 'auth', 'preview-login', 'route.ts')),
    false,
    'preview-login route must be deleted'
  );
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, 'src', 'app', 'api', 'auth', 'google', 'route.ts')),
    false,
    'legacy google route must be deleted'
  );

  const bffSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'backend', '[...path]', 'route.ts'),
    'utf8'
  );
  assert.doesNotMatch(
    bffSrc,
    /X-Goog-IAP-JWT-Assertion/i,
    'BFF proxy must NOT forward X-Goog-IAP-JWT-Assertion to backend'
  );
  assert.match(bffSrc, /verifyRequestSession/);
  assert.match(bffSrc, /isSameOriginRequest/);
  assert.match(bffSrc, /X-Viewer-User-Id/);

  const sessionSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'lib', 'auth-session.ts'),
    'utf8'
  );
  assert.match(sessionSrc, /verifySessionCookie\(cookie,\s*true\)/);
  assert.match(sessionSrc, /httpOnly:\s*true/);
  assert.match(sessionSrc, /sameSite:\s*'lax'/);
});

test('AuthModal uses Firebase external-account login with no password or preview login form', () => {
  const modalSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'components', 'investor', 'AuthModal.tsx'),
    'utf8'
  );
  assert.match(modalSrc, /Google アカウントでログイン/);
  assert.match(modalSrc, /handleLogout/);
  assert.match(modalSrc, /全端末からログアウト/);
  assert.doesNotMatch(modalSrc, /preview-login/);
  assert.doesNotMatch(modalSrc, /type="password"/);

  const linkingSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'components', 'investor', 'AccountLinkingCard.tsx'),
    'utf8'
  );
  assert.match(linkingSrc, /handleLogout/);
  assert.match(linkingSrc, /ログアウト/);
  assert.match(linkingSrc, /全端末からログアウト/);
});
