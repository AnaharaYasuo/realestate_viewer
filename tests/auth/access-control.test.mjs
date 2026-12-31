import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  OWNER_ONLY_ACCESS_ERROR_MESSAGE,
  getAccessControlMode,
  isOwnerClaimRole,
  isOwnerOnlyAccessMode,
  isRoleAllowedInAccessMode,
  mapLineAuthErrorMessage,
  normalizeAccessControlMode,
  resolveEffectiveMinRole,
} from '../../src/lib/access-control.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

test('normalizeAccessControlMode defaults to public and recognizes owner_only case-insensitively', () => {
  assert.equal(normalizeAccessControlMode(undefined), 'public');
  assert.equal(normalizeAccessControlMode(''), 'public');
  assert.equal(normalizeAccessControlMode('public'), 'public');
  assert.equal(normalizeAccessControlMode('invalid'), 'public');
  assert.equal(normalizeAccessControlMode('owner_only'), 'owner_only');
  assert.equal(normalizeAccessControlMode(' OWNER_ONLY '), 'owner_only');
});

test('getAccessControlMode and isOwnerOnlyAccessMode read ACCESS_CONTROL_MODE from env', () => {
  assert.equal(getAccessControlMode({}), 'public');
  assert.equal(isOwnerOnlyAccessMode({}), false);
  assert.equal(getAccessControlMode({ ACCESS_CONTROL_MODE: 'owner_only' }), 'owner_only');
  assert.equal(isOwnerOnlyAccessMode({ ACCESS_CONTROL_MODE: 'owner_only' }), true);
  assert.equal(isOwnerOnlyAccessMode({ ACCESS_CONTROL_MODE: 'public' }), false);
});

test('isOwnerClaimRole accepts owner/admin claims and rejects member/viewer/empty', () => {
  assert.equal(isOwnerClaimRole('owner'), true);
  assert.equal(isOwnerClaimRole('ADMIN'), true);
  assert.equal(isOwnerClaimRole(' owner '), true);
  assert.equal(isOwnerClaimRole('member'), false);
  assert.equal(isOwnerClaimRole('viewer'), false);
  assert.equal(isOwnerClaimRole(undefined), false);
  assert.equal(isOwnerClaimRole(null), false);
  assert.equal(isOwnerClaimRole(123), false);
});

test('resolveEffectiveMinRole forces owner on every route in owner_only mode', () => {
  assert.equal(resolveEffectiveMinRole('guest', 'public'), 'guest');
  assert.equal(resolveEffectiveMinRole('member', 'public'), 'member');
  assert.equal(resolveEffectiveMinRole('owner', 'public'), 'owner');

  assert.equal(resolveEffectiveMinRole('guest', 'owner_only'), 'owner');
  assert.equal(resolveEffectiveMinRole('member', 'owner_only'), 'owner');
  assert.equal(resolveEffectiveMinRole('owner', 'owner_only'), 'owner');
});

test('isRoleAllowedInAccessMode permits only owner in owner_only mode', () => {
  assert.equal(isRoleAllowedInAccessMode('guest', 'public'), true);
  assert.equal(isRoleAllowedInAccessMode('member', 'public'), true);
  assert.equal(isRoleAllowedInAccessMode('owner', 'public'), true);

  assert.equal(isRoleAllowedInAccessMode('guest', 'owner_only'), false);
  assert.equal(isRoleAllowedInAccessMode('member', 'owner_only'), false);
  assert.equal(isRoleAllowedInAccessMode('owner', 'owner_only'), true);
});

test('mapLineAuthErrorMessage returns localized Japanese guidance for owner_only_restricted and other codes', () => {
  assert.equal(mapLineAuthErrorMessage(null), null);
  assert.equal(mapLineAuthErrorMessage(''), null);
  assert.equal(
    mapLineAuthErrorMessage('owner_only_restricted'),
    OWNER_ONLY_ACCESS_ERROR_MESSAGE
  );
  assert.match(mapLineAuthErrorMessage('cancelled') ?? '', /キャンセル/);
  assert.match(mapLineAuthErrorMessage('state_expired') ?? '', /有効期限/);
  assert.match(mapLineAuthErrorMessage('unknown_code') ?? '', /LINE ログインに失敗/);
});

test('server API routes and layout enforce owner_only access mode consistently', () => {
  const sessionRoute = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'auth', 'session', 'route.ts'),
    'utf8'
  );
  assert.match(sessionRoute, /isOwnerOnlyAccessMode/);
  assert.match(sessionRoute, /OWNER_ONLY_ACCESS/);

  const backendRoute = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'backend', '[...path]', 'route.ts'),
    'utf8'
  );
  assert.match(backendRoute, /resolveEffectiveMinRole/);
  assert.match(backendRoute, /getAccessControlMode/);

  const lineCallbackRoute = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'auth', 'line', 'callback', 'route.ts'),
    'utf8'
  );
  assert.match(lineCallbackRoute, /isOwnerOnlyAccessMode/);
  assert.match(lineCallbackRoute, /owner_only_restricted/);
  assert.match(lineCallbackRoute, /isExistingFirebaseOwner/);

  const propertiesRoute = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', 'api', 'properties', 'route.ts'),
    'utf8'
  );
  assert.match(propertiesRoute, /isOwnerOnlyAccessMode/);

  const investorLayout = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'app', '(investor)', 'layout.tsx'),
    'utf8'
  );
  assert.match(investorLayout, /OwnerAccessGuard/);
});
