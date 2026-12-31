import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  buildLineAuthorizeUrl,
  generatePkcePair,
  sanitizeReturnToPath,
  signCookiePayload,
  verifyCookiePayload,
  verifyLineIdToken,
} from '../../src/lib/line-auth.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

test('generatePkcePair produces RFC 7636 S256 challenge matching verifier', () => {
  const { codeVerifier, codeChallenge } = generatePkcePair();
  assert.ok(codeVerifier.length >= 43);
  const expected = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  assert.equal(codeChallenge, expected);
});

test('signCookiePayload and verifyCookiePayload enforce HMAC signature and expiry', () => {
  const secret = 'test-line-channel-secret-0123456789';
  const now = 1_700_000_000_000;
  const token = signCookiePayload({ state: 'st-1', nonce: 'nn-1', exp: now + 60_000 }, secret);

  const ok = verifyCookiePayload(token, secret, now + 10_000);
  assert.equal(ok?.state, 'st-1');
  assert.equal(ok?.nonce, 'nn-1');

  // Expired token rejected
  assert.equal(verifyCookiePayload(token, secret, now + 60_001), null);

  // Wrong secret rejected
  assert.equal(verifyCookiePayload(token, 'wrong-secret', now + 10_000), null);

  // Tampered payload rejected
  const [body, sig] = token.split('.');
  const tamperedBody = Buffer.from(
    JSON.stringify({ state: 'evil', nonce: 'nn-1', exp: now + 60_000 })
  ).toString('base64url');
  assert.equal(verifyCookiePayload(`${tamperedBody}.${sig}`, secret, now + 10_000), null);
  assert.equal(verifyCookiePayload(`${body}.invalid`, secret, now + 10_000), null);
});

test('sanitizeReturnToPath prevents open redirects while allowing safe relative paths', () => {
  assert.equal(sanitizeReturnToPath('/settings?tab=account'), '/settings?tab=account');
  assert.equal(sanitizeReturnToPath('/triage'), '/triage');
  assert.equal(sanitizeReturnToPath('https://evil.example/phish'), '/triage');
  assert.equal(sanitizeReturnToPath('//evil.example/phish'), '/triage');
  assert.equal(sanitizeReturnToPath('/\\evil.example'), '/triage');
  assert.equal(sanitizeReturnToPath('/triage\r\nSet-Cookie: x=1'), '/triage');
});

test('buildLineAuthorizeUrl includes PKCE S256, state, nonce, and openid scope', () => {
  const url = new URL(
    buildLineAuthorizeUrl({
      channelId: '2000123456',
      redirectUri: 'https://app.example.com/api/auth/line/callback',
      state: 'state-abc',
      nonce: 'nonce-xyz',
      codeChallenge: 'challenge-123',
    })
  );
  assert.equal(url.origin, 'https://access.line.me');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), '2000123456');
  assert.equal(url.searchParams.get('state'), 'state-abc');
  assert.equal(url.searchParams.get('nonce'), 'nonce-xyz');
  assert.equal(url.searchParams.get('code_challenge'), 'challenge-123');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('scope'), 'profile openid email');
});

test('verifyLineIdToken allows email-less LINE accounts and rejects nonce or audience mismatch', async () => {
  const okProfile = await verifyLineIdToken({
    idToken: 'fake-id-token',
    channelId: '2000123456',
    expectedNonce: 'nonce-ok',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          sub: 'Uabcdef123456',
          aud: '2000123456',
          nonce: 'nonce-ok',
          name: 'LINE太郎',
        }),
        { status: 200 }
      ),
  });
  assert.equal(okProfile.sub, 'Uabcdef123456');
  assert.equal(okProfile.email, '');
  assert.equal(okProfile.name, 'LINE太郎');

  await assert.rejects(
    () =>
      verifyLineIdToken({
        idToken: 'fake-id-token',
        channelId: '2000123456',
        expectedNonce: 'nonce-expected',
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ sub: 'U1', aud: '2000123456', nonce: 'nonce-different' }),
            { status: 200 }
          ),
      }),
    /nonce mismatch/i
  );

  await assert.rejects(
    () =>
      verifyLineIdToken({
        idToken: 'fake-id-token',
        channelId: '2000123456',
        expectedNonce: 'nonce-ok',
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ sub: 'U1', aud: '999999', nonce: 'nonce-ok' }),
            { status: 200 }
          ),
      }),
    /audience mismatch/i
  );
});

test('LINE callback uses one-time HttpOnly cookie handoff (never puts customToken in URL query)', () => {
  const callbackSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'auth', 'line', 'callback', 'route.ts'),
    'utf8'
  );
  assert.match(callbackSrc, /LINE_CUSTOM_TOKEN_COOKIE_NAME/);
  assert.match(callbackSrc, /\/auth\/line-complete/);
  assert.doesNotMatch(callbackSrc, /searchParams\.set\(['"](customToken|token)['"]/);

  const exchangeSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'auth', 'line', 'exchange', 'route.ts'),
    'utf8'
  );
  assert.match(exchangeSrc, /isSameOriginRequest/);
  assert.match(exchangeSrc, /buildEphemeralCookieOptions\(LINE_CUSTOM_TOKEN_COOKIE_NAME,\s*0\)/);
});
