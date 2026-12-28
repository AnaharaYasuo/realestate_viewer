import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { OAuth2Client } from 'google-auth-library';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

function signEs256Jwt({ privateKey, kid, payload }) {
  const header = Buffer.from(
    JSON.stringify({ alg: 'ES256', typ: 'JWT', kid })
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${header}.${body}`;
  const sig = crypto
    .sign('sha256', Buffer.from(signingInput), {
      key: privateKey,
      dsaEncoding: 'ieee-p1363',
    })
    .toString('base64url');
  return `${signingInput}.${sig}`;
}

test('auth-server uses Google IAP PEM public_key endpoint (not public_key-jwk)', () => {
  const src = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'lib', 'auth-server.ts'),
    'utf8'
  );
  assert.match(
    src,
    /https:\/\/www\.gstatic\.com\/iap\/verify\/public_key['"]/,
    'auth-server.ts must fetch the PEM map endpoint https://www.gstatic.com/iap/verify/public_key'
  );
  assert.doesNotMatch(
    src,
    /public_key-jwk/,
    'auth-server.ts must not pass public_key-jwk ({ keys: [...] }) to verifySignedJwtWithCertsAsync'
  );
});

test('ES256 IAP JWT verifies against PEM public key map and rejects mismatched audience/JWK wrapper', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const kid = 'iap-test-kid';
  const aud =
    '/projects/634731722260/locations/asia-northeast1/services/realestate-web-prod';
  const now = Math.floor(Date.now() / 1000);

  const jwt = signEs256Jwt({
    privateKey,
    kid,
    payload: {
      iss: 'https://cloud.google.com/iap',
      aud,
      email: 'wearemusiclover@gmail.com',
      sub: 'accounts.google.com:1234567890',
      iat: now,
      exp: now + 600,
    },
  });

  const client = new OAuth2Client();
  const ticket = await client.verifySignedJwtWithCertsAsync(
    jwt,
    { [kid]: pubPem },
    aud,
    ['https://cloud.google.com/iap']
  );
  assert.equal(ticket.getPayload()?.email, 'wearemusiclover@gmail.com');

  await assert.rejects(
    () =>
      client.verifySignedJwtWithCertsAsync(
        jwt,
        { [kid]: pubPem },
        '/projects/000/locations/asia-northeast1/services/other',
        ['https://cloud.google.com/iap']
      ),
    /Wrong recipient/i
  );

  await assert.rejects(
    () =>
      client.verifySignedJwtWithCertsAsync(
        jwt,
        { keys: [{ kid, kty: 'EC' }] },
        aud,
        ['https://cloud.google.com/iap']
      ),
    /No pem found for envelope/i
  );
});

test('AuthModal hides preview login form when previewLoginEnabled is false', () => {
  const src = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'components', 'investor', 'AuthModal.tsx'),
    'utf8'
  );
  assert.match(src, /initialConfig\.previewLoginEnabled\s*\?/);
  assert.match(src, /\/api\/auth\/session/);
  assert.match(src, /iapError/);
});
