import type { NextRequest } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  getAccessControlMode,
  isOwnerClaimRole,
  type AccessControlMode,
} from '@/lib/access-control';
import { getFirebaseAdminAuth, getFirebaseProjectId } from '@/lib/firebase-admin';
import type { FirebasePublicConfig } from '@/lib/firebase-client';
import type { UserSession } from '@/types/realestate';
export { isSameOriginRequest } from './csrf';
export {
  OWNER_ONLY_ACCESS_ERROR_MESSAGE,
  getAccessControlMode,
  isOwnerClaimRole,
  isOwnerOnlyAccessMode,
  isRoleAllowedInAccessMode,
  resolveEffectiveMinRole,
  type AccessControlMode,
} from './access-control';

export const SESSION_COOKIE_NAME = 'es_session';
const DEFAULT_SESSION_MAX_AGE_DAYS = 5;
const MIN_SESSION_MAX_AGE_DAYS = 1;
const MAX_SESSION_MAX_AGE_DAYS = 14;

export interface PublicAuthConfig {
  firebaseConfigured: boolean;
  firebase: FirebasePublicConfig;
  providers: {
    google: boolean;
    line: boolean;
    apple: boolean;
  };
  upstreamApiConfigured: boolean;
  accessMode: AccessControlMode;
}

export function getSessionMaxAgeMs(): number {
  const raw = Number(process.env.FIREBASE_SESSION_MAX_AGE_DAYS ?? DEFAULT_SESSION_MAX_AGE_DAYS);
  const days = Number.isFinite(raw)
    ? Math.min(MAX_SESSION_MAX_AGE_DAYS, Math.max(MIN_SESSION_MAX_AGE_DAYS, Math.floor(raw)))
    : DEFAULT_SESSION_MAX_AGE_DAYS;
  return days * 24 * 60 * 60 * 1000;
}

export function getPublicAuthConfig(): PublicAuthConfig {
  const apiKey = (
    process.env.FIREBASE_API_KEY ||
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
    ''
  ).trim();
  const projectId = getFirebaseProjectId();
  const authDomain = (
    process.env.FIREBASE_AUTH_DOMAIN ||
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
    `${projectId}.firebaseapp.com`
  ).trim();
  const appId = (
    process.env.FIREBASE_APP_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID ||
    ''
  ).trim();
  const emulatorHost = (
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    ''
  ).trim();

  const firebase: FirebasePublicConfig = {
    apiKey,
    authDomain,
    projectId,
    appId,
    ...(emulatorHost ? { emulatorHost } : {}),
  };

  return {
    firebaseConfigured: Boolean(apiKey && projectId),
    firebase,
    providers: {
      google: Boolean(apiKey && projectId),
      line: Boolean(process.env.LINE_CHANNEL_ID?.trim() && process.env.LINE_CHANNEL_SECRET?.trim()),
      apple: false,
    },
    upstreamApiConfigured: Boolean(process.env.REALESTATE_API_BASE_URL?.trim()),
    accessMode: getAccessControlMode(),
  };
}

export function buildSessionCookieOptions(maxAgeSeconds: number) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
  };
}

export function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get('authorization');
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function extractSessionCookie(req: NextRequest): string | null {
  return req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim() || null;
}

function resolveProvider(decoded: DecodedIdToken): UserSession['provider'] {
  const customProvider = (decoded as Record<string, unknown>).provider;
  const fallbackProvider = typeof customProvider === 'string' ? customProvider : '';
  const raw = String(decoded.firebase?.sign_in_provider || fallbackProvider).toLowerCase();
  if (raw.includes('google')) return 'google';
  if (raw.includes('line')) return 'line';
  if (raw.includes('apple')) return 'apple';
  return 'unknown';
}

export function mapDecodedTokenToUserSession(decoded: DecodedIdToken): UserSession {
  const isOwner = isOwnerClaimRole((decoded as Record<string, unknown>).role);
  const email = typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '';
  const name =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    (email ? email.split('@')[0] : `user-${decoded.uid.slice(0, 6)}`);

  return {
    uid: decoded.uid,
    email,
    name,
    role: isOwner ? 'admin' : 'viewer',
    authMode: 'firebase_session',
    provider: resolveProvider(decoded),
    authenticatedAt: new Date((decoded.auth_time || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
  };
}

export async function createSessionFromIdToken(idToken: string): Promise<{
  cookieValue: string;
  maxAgeSeconds: number;
  user: UserSession;
  providerSub: string;
}> {
  const adminAuth = getFirebaseAdminAuth();
  const decoded = await adminAuth.verifyIdToken(idToken, true);
  const expiresInMs = getSessionMaxAgeMs();
  const cookieValue = await adminAuth.createSessionCookie(idToken, { expiresIn: expiresInMs });

  const identities = decoded.firebase?.identities as Record<string, unknown> | undefined;
  const provider = resolveProvider(decoded);
  let providerSub = decoded.uid;
  if (provider === 'google' && Array.isArray(identities?.['google.com']) && identities['google.com'][0]) {
    providerSub = String(identities['google.com'][0]);
  }

  return {
    cookieValue,
    maxAgeSeconds: Math.floor(expiresInMs / 1000),
    user: mapDecodedTokenToUserSession(decoded),
    providerSub,
  };
}

export async function verifyRequestSession(req: NextRequest): Promise<UserSession | null> {
  const cookie = extractSessionCookie(req);
  if (!cookie) return null;

  try {
    const adminAuth = getFirebaseAdminAuth();
    // checkRevoked=true guarantees immediate rejection after revokeRefreshTokens(uid)
    const decoded = await adminAuth.verifySessionCookie(cookie, true);
    return mapDecodedTokenToUserSession(decoded);
  } catch (err) {
    console.warn(
      '[FirebaseAuth] Session cookie verification failed:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

export async function revokeUserSessions(uid: string): Promise<void> {
  const adminAuth = getFirebaseAdminAuth();
  await adminAuth.revokeRefreshTokens(uid);
}

export function resolveSessionRole(session: UserSession | null): 'guest' | 'member' | 'owner' {
  if (!session) return 'guest';
  return session.role === 'admin' ? 'owner' : 'member';
}
