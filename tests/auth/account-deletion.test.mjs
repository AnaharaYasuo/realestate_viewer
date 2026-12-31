import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  ACCOUNT_DELETE_CONFIRM_TEXT,
  executeAccountDeletion,
  getReauthMaxAgeSeconds,
  isConfirmTextValid,
  isRecentAuthTimestamp,
} from '../../src/lib/account-deletion.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

function makeDeps(overrides = {}) {
  const calls = [];
  const deps = {
    verifyFreshIdToken: async () => ({ uid: 'uid-1', authTimeSeconds: 1_000_000 }),
    deleteBackendUserData: async (session) => {
      calls.push(`backend:${session.uid}`);
      return { ok: true, status: 200 };
    },
    revokeRefreshTokens: async (uid) => {
      calls.push(`revoke:${uid}`);
    },
    deleteFirebaseUser: async (uid) => {
      calls.push(`deleteUser:${uid}`);
    },
    nowMs: () => 1_000_050 * 1000,
    reauthMaxAgeSeconds: 300,
    ...overrides,
  };
  return { deps, calls };
}

test('isConfirmTextValid and getReauthMaxAgeSeconds validate input strictly', () => {
  assert.equal(isConfirmTextValid(ACCOUNT_DELETE_CONFIRM_TEXT), true);
  assert.equal(isConfirmTextValid(`  ${ACCOUNT_DELETE_CONFIRM_TEXT}  `), true);
  assert.equal(isConfirmTextValid('delete'), false);
  assert.equal(isConfirmTextValid(''), false);
  assert.equal(isConfirmTextValid(null), false);

  assert.equal(getReauthMaxAgeSeconds({}), 300);
  assert.equal(getReauthMaxAgeSeconds({ ACCOUNT_DELETE_REAUTH_MAX_AGE_SECONDS: '600' }), 600);
  assert.equal(getReauthMaxAgeSeconds({ ACCOUNT_DELETE_REAUTH_MAX_AGE_SECONDS: '10' }), 60);
});

test('isRecentAuthTimestamp accepts recent auth_time and rejects stale sessions', () => {
  const now = Date.parse('2026-12-31T04:00:00.000Z');
  assert.equal(isRecentAuthTimestamp('2026-12-31T03:56:00.000Z', 300, now), true);
  assert.equal(isRecentAuthTimestamp('2026-12-31T03:50:00.000Z', 300, now), false);
  assert.equal(isRecentAuthTimestamp(undefined, 300, now), false);
});

test('executeAccountDeletion rejects missing or mismatched confirmation phrase before touching backend or Firebase', async () => {
  const { deps, calls } = makeDeps();
  const outcome = await executeAccountDeletion(
    {
      session: {
        uid: 'uid-1',
        email: 'user@example.com',
        role: 'member',
        authenticatedAt: new Date(1_000_000 * 1000).toISOString(),
      },
      confirmText: 'やめる',
    },
    deps
  );

  assert.equal(outcome.ok, false);
  assert.equal(outcome.status, 400);
  assert.equal(outcome.code, 'CONFIRMATION_REQUIRED');
  assert.deepEqual(calls, []);
});

test('executeAccountDeletion requires recent re-authentication when session is stale', async () => {
  const { deps, calls } = makeDeps({ nowMs: () => 1_001_000 * 1000 });
  const outcome = await executeAccountDeletion(
    {
      session: {
        uid: 'uid-1',
        email: 'user@example.com',
        role: 'member',
        authenticatedAt: new Date(1_000_000 * 1000).toISOString(),
      },
      confirmText: ACCOUNT_DELETE_CONFIRM_TEXT,
    },
    deps
  );

  assert.equal(outcome.ok, false);
  assert.equal(outcome.status, 403);
  assert.equal(outcome.code, 'REAUTH_REQUIRED');
  assert.deepEqual(calls, []);
});

test('executeAccountDeletion accepts stale session when a fresh matching ID token is supplied', async () => {
  const { deps, calls } = makeDeps({
    nowMs: () => 1_001_000 * 1000,
    verifyFreshIdToken: async () => ({ uid: 'uid-1', authTimeSeconds: 1_000_950 }),
  });

  const outcome = await executeAccountDeletion(
    {
      session: {
        uid: 'uid-1',
        email: 'user@example.com',
        role: 'member',
        authenticatedAt: new Date(1_000_000 * 1000).toISOString(),
      },
      confirmText: ACCOUNT_DELETE_CONFIRM_TEXT,
      freshIdToken: 'fresh-valid-firebase-id-token-12345',
    },
    deps
  );

  assert.deepEqual(outcome, { ok: true, status: 200, deletedUid: 'uid-1' });
  assert.deepEqual(calls, ['backend:uid-1', 'revoke:uid-1', 'deleteUser:uid-1']);
});

test('executeAccountDeletion rejects fresh ID token belonging to a different UID', async () => {
  const { deps, calls } = makeDeps({
    verifyFreshIdToken: async () => ({ uid: 'other-uid', authTimeSeconds: 1_000_040 }),
  });

  const outcome = await executeAccountDeletion(
    {
      session: {
        uid: 'uid-1',
        email: 'user@example.com',
        role: 'member',
        authenticatedAt: new Date(1_000_000 * 1000).toISOString(),
      },
      confirmText: ACCOUNT_DELETE_CONFIRM_TEXT,
      freshIdToken: 'fresh-other-user-token-12345',
    },
    deps
  );

  assert.equal(outcome.ok, false);
  assert.equal(outcome.status, 403);
  assert.equal(outcome.code, 'UID_MISMATCH');
  assert.deepEqual(calls, []);
});

test('executeAccountDeletion aborts before Firebase deletion if backend data deletion fails', async () => {
  const { deps, calls } = makeDeps({
    deleteBackendUserData: async (session) => {
      calls.push(`backend-fail:${session.uid}`);
      return { ok: false, status: 500, message: 'Cloud SQL error' };
    },
  });

  const outcome = await executeAccountDeletion(
    {
      session: {
        uid: 'uid-1',
        email: 'user@example.com',
        role: 'member',
        authenticatedAt: new Date(1_000_000 * 1000).toISOString(),
      },
      confirmText: ACCOUNT_DELETE_CONFIRM_TEXT,
    },
    deps
  );

  assert.equal(outcome.ok, false);
  assert.equal(outcome.status, 502);
  assert.equal(outcome.code, 'BACKEND_DELETE_FAILED');
  assert.deepEqual(calls, ['backend-fail:uid-1']);
});

test('executeAccountDeletion treats auth/user-not-found as idempotent success', async () => {
  const notFound = Object.assign(new Error('not found'), { code: 'auth/user-not-found' });
  const { deps } = makeDeps({
    revokeRefreshTokens: async () => {
      throw notFound;
    },
    deleteFirebaseUser: async () => {
      throw notFound;
    },
  });

  const outcome = await executeAccountDeletion(
    {
      session: {
        uid: 'uid-1',
        email: '',
        role: 'member',
        authenticatedAt: new Date(1_000_000 * 1000).toISOString(),
      },
      confirmText: ACCOUNT_DELETE_CONFIRM_TEXT,
    },
    deps
  );

  assert.deepEqual(outcome, { ok: true, status: 200, deletedUid: 'uid-1' });
});

test('DELETE /api/auth/account route and AccountDeletionCard enforce CSRF, cookie clear, and native <dialog>', () => {
  const routeSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'auth', 'account', 'route.ts'),
    'utf8'
  );
  assert.match(routeSrc, /isSameOriginRequest/);
  assert.match(routeSrc, /verifyRequestSession/);
  assert.match(routeSrc, /\/api\/viewer\/users\/me/);
  assert.match(routeSrc, /buildSessionCookieOptions\(0\)/);

  const cardSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'components', 'investor', 'AccountDeletionCard.tsx'),
    'utf8'
  );
  assert.match(cardSrc, /<dialog\b/);
  assert.match(cardSrc, /showModal\(\)/);
  assert.match(cardSrc, /ACCOUNT_DELETE_CONFIRM_TEXT/);
  assert.match(cardSrc, /REAUTH_REQUIRED/);
  assert.doesNotMatch(cardSrc, /role="dialog"/);
  assert.doesNotMatch(cardSrc, /aria-modal/);
});
