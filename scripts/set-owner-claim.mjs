#!/usr/bin/env node
/**
 * Assign or revoke EstateScope Firebase Auth Custom Claims (`role: 'owner' | 'member'`).
 *
 * Usage:
 *   node scripts/set-owner-claim.mjs --uid <FIREBASE_UID> --role owner
 *   node scripts/set-owner-claim.mjs --email owner@example.com --role member
 *
 * Uses Application Default Credentials (ADC) or GOOGLE_APPLICATION_CREDENTIALS.
 * On role demotion (`member`), revokes refresh tokens so active session cookies expire immediately.
 */

import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--uid' || key === '--email' || key === '--role' || key === '--project') {
      args[key.slice(2)] = argv[i + 1] || '';
      i += 1;
    }
  }
  return args;
}

async function main() {
  const { uid, email, role = 'owner', project } = parseArgs(process.argv.slice(2));
  if (!uid && !email) {
    console.error('Error: --uid <FIREBASE_UID> or --email <EMAIL> is required.');
    process.exit(1);
  }
  if (role !== 'owner' && role !== 'member') {
    console.error('Error: --role must be "owner" or "member".');
    process.exit(1);
  }

  const projectId = project || process.env.FIREBASE_PROJECT_ID || 'sumifu';
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          credential: applicationDefault(),
          projectId,
        });

  const auth = getAuth(app);
  const userRecord = uid ? await auth.getUser(uid) : await auth.getUserByEmail(email);

  const nextClaims = { ...(userRecord.customClaims || {}), role };
  await auth.setCustomUserClaims(userRecord.uid, nextClaims);

  if (role !== 'owner') {
    await auth.revokeRefreshTokens(userRecord.uid);
    console.log(`Revoked active refresh tokens for demoted user ${userRecord.uid}.`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        projectId,
        uid: userRecord.uid,
        email: userRecord.email || '',
        role,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('Failed to update Firebase custom claims:', err instanceof Error ? err.message : err);
  process.exit(1);
});
