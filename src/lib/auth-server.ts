import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import type { NextRequest } from 'next/server';
import type { AllowlistEntry, UserSession } from '@/types/realestate';

const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const DEFAULT_PREVIEW_OWNER_EMAIL = 'owner@estatescope.jp';
const DEFAULT_PREVIEW_MEMBER_EMAIL = 'member@estatescope.jp';
const IAP_PUBLIC_KEYS_URL = 'https://www.gstatic.com/iap/verify/public_key';
const IAP_ISSUER = 'https://cloud.google.com/iap';

interface AuthGlobalState {
  sessionSecret: string;
  allowlist: AllowlistEntry[];
  revokedTokens: Set<string>;
}

const globalForAuth = globalThis as unknown as { __estateScopeAuth?: AuthGlobalState };

function parseInitialAllowlist(): AllowlistEntry[] {
  const isProd = process.env.NODE_ENV === 'production';
  const raw =
    process.env.ALLOWED_GOOGLE_EMAILS?.trim() || (isProd ? '' : DEFAULT_PREVIEW_OWNER_EMAIL);
  const emails = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'));

  if (!isProd && emails.length === 0) {
    emails.push(DEFAULT_PREVIEW_OWNER_EMAIL);
  }
  if (!isProd && !emails.includes(DEFAULT_PREVIEW_MEMBER_EMAIL)) {
    emails.push(DEFAULT_PREVIEW_MEMBER_EMAIL);
  }

  const now = new Date().toISOString();
  return Array.from(new Set(emails)).map((email, index) => ({
    email,
    role:
      email === DEFAULT_PREVIEW_MEMBER_EMAIL
        ? 'viewer'
        : index === 0
        ? 'admin'
        : 'viewer',
    note:
      email === DEFAULT_PREVIEW_MEMBER_EMAIL
        ? '一般会員（Member プレビュー検証用）'
        : index === 0
        ? 'オーナー（ALLOWED_GOOGLE_EMAILS）'
        : '一般会員（GCP IAM / 環境変数より許可）',
    addedAt: now,
    addedBy: 'system',
  }));
}

function getAuthState(): AuthGlobalState {
  if (!globalForAuth.__estateScopeAuth) {
    globalForAuth.__estateScopeAuth = {
      sessionSecret:
        process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
          ? process.env.SESSION_SECRET
          : crypto.randomBytes(32).toString('hex'),
      allowlist: parseInitialAllowlist(),
      revokedTokens: new Set<string>(),
    };
  }
  return globalForAuth.__estateScopeAuth;
}

export function isIapEnabled(): boolean {
  if (process.env.IAP_ENABLED?.trim().toLowerCase() !== 'true') {
    return false;
  }
  // In local/AI Studio `next dev`, no Google Cloud IAP proxy exists in front of the dev server.
  // Production (`NODE_ENV=production`) always enforces strict IAP JWT + IAP_AUDIENCE verification.
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.FORCE_IAP_IN_DEV?.trim().toLowerCase() === 'true'
  );
}

export function isIapAudienceConfigured(): boolean {
  return Boolean(process.env.IAP_AUDIENCE?.trim());
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID.trim().length > 0);
}

/**
 * Preview email login is strictly restricted to non-production dev environments
 * when neither Cloud Run IAP nor Google OAuth is configured (fail-closed in production).
 */
export function isPreviewLoginEnabled(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    !isIapEnabled() &&
    !isGoogleOAuthConfigured()
  );
}

export function getPublicGoogleClientId(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '').trim();
}

export function getAllowlist(): AllowlistEntry[] {
  return [...getAuthState().allowlist];
}

export function findAllowlistEntry(email: string): AllowlistEntry | undefined {
  const normalized = email.trim().toLowerCase();
  return getAuthState().allowlist.find((entry) => entry.email === normalized);
}

export function addAllowlistEntry(
  email: string,
  role: 'admin' | 'viewer',
  note: string,
  addedBy: string
): AllowlistEntry {
  const normalized = email.trim().toLowerCase();
  const state = getAuthState();
  const existingIndex = state.allowlist.findIndex((e) => e.email === normalized);
  const entry: AllowlistEntry = {
    email: normalized,
    role,
    note: note.trim() || '管理者より追加',
    addedAt: new Date().toISOString(),
    addedBy,
  };
  if (existingIndex >= 0) {
    state.allowlist[existingIndex] = entry;
  } else {
    state.allowlist.push(entry);
  }
  return entry;
}

export function removeAllowlistEntry(email: string): { removed: boolean; reason?: string } {
  const normalized = email.trim().toLowerCase();
  const state = getAuthState();
  const target = state.allowlist.find((e) => e.email === normalized);
  if (!target) {
    return { removed: false, reason: '指定されたメールアドレスは許可リストに存在しません。' };
  }
  const remainingAdmins = state.allowlist.filter(
    (e) => e.role === 'admin' && e.email !== normalized
  );
  if (target.role === 'admin' && remainingAdmins.length === 0) {
    return { removed: false, reason: '管理者は最低1名以上残す必要があります。' };
  }
  state.allowlist = state.allowlist.filter((e) => e.email !== normalized);
  return { removed: true };
}

interface SignedPayload {
  email: string;
  name: string;
  role: 'admin' | 'viewer';
  authMode: 'iap' | 'google_id_token' | 'preview_verified';
  iat: number;
  exp: number;
  jti: string;
}

export function issueSessionToken(session: Omit<UserSession, 'authenticatedAt'>): {
  token: string;
  user: UserSession;
} {
  const now = Date.now();
  const payload: SignedPayload = {
    email: session.email.toLowerCase(),
    name: session.name,
    role: session.role,
    authMode: session.authMode,
    iat: now,
    exp: now + SESSION_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getAuthState().sessionSecret)
    .update(encodedPayload)
    .digest('base64url');

  return {
    token: `${encodedPayload}.${signature}`,
    user: {
      email: payload.email,
      name: payload.name,
      role: payload.role,
      authMode: payload.authMode,
      authenticatedAt: new Date(now).toISOString(),
    },
  };
}

export function verifySessionToken(token: string): UserSession | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getAuthState().sessionSecret)
    .update(encodedPayload)
    .digest('base64url');

  const sigBufA = Buffer.from(providedSig, 'utf8');
  const sigBufB = Buffer.from(expectedSig, 'utf8');
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SignedPayload;

    if (Date.now() > payload.exp) return null;
    if (getAuthState().revokedTokens.has(payload.jti)) return null;

    const liveEntry = findAllowlistEntry(payload.email);
    if (!liveEntry) return null;

    return {
      email: liveEntry.email,
      name: payload.name,
      role: liveEntry.role,
      authMode: payload.authMode,
      authenticatedAt: new Date(payload.iat).toISOString(),
    };
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string): void {
  if (!token || !token.includes('.')) return;
  const [encodedPayload] = token.split('.');
  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SignedPayload;
    if (payload.jti) {
      getAuthState().revokedTokens.add(payload.jti);
    }
  } catch {
    // Ignore malformed tokens on logout
  }
}

export function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export async function fetchIapPublicKeys(): Promise<Record<string, string> | null> {
  const certsRes = await fetch(IAP_PUBLIC_KEYS_URL, { next: { revalidate: 3600 } });
  if (!certsRes.ok) {
    console.error(`[IAP] Failed to fetch public keys: HTTP ${certsRes.status}`);
    return null;
  }
  const pubkeys = (await certsRes.json()) as unknown;
  if (!pubkeys || typeof pubkeys !== 'object' || Array.isArray(pubkeys)) {
    console.error('[IAP] Unexpected public key payload format');
    return null;
  }
  return pubkeys as Record<string, string>;
}

/**
 * Verifies Google Cloud IAP headers when IAP_ENABLED=true.
 * Strictly requires IAP_AUDIENCE and cryptographically validates X-Goog-IAP-JWT-Assertion
 * against Google's IAP PEM public keys (no unsigned header fallback).
 */
export async function verifyIapHeaders(
  req: NextRequest,
  getPublicKeys: () => Promise<Record<string, string> | null> = fetchIapPublicKeys
): Promise<
  | { status: 'disabled' }
  | { status: 'misconfigured' }
  | { status: 'unauthenticated' }
  | { status: 'forbidden'; email: string }
  | { status: 'ok'; user: UserSession }
> {
  if (!isIapEnabled()) {
    return { status: 'disabled' };
  }

  const iapAudience = process.env.IAP_AUDIENCE?.trim();
  if (!iapAudience) {
    return { status: 'misconfigured' };
  }

  const iapJwt = req.headers.get('x-goog-iap-jwt-assertion')?.trim();
  if (!iapJwt) {
    console.error('[IAP] Missing X-Goog-IAP-JWT-Assertion header');
    return { status: 'unauthenticated' };
  }

  let verifiedEmail = '';
  try {
    const pubkeys = await getPublicKeys();
    if (!pubkeys) {
      return { status: 'unauthenticated' };
    }
    const client = new OAuth2Client();
    const ticket = await client.verifySignedJwtWithCertsAsync(
      iapJwt,
      pubkeys,
      iapAudience,
      [IAP_ISSUER]
    );
    const payload = ticket.getPayload();
    if (!payload?.email) {
      console.error('[IAP] Verified JWT payload is missing email claim');
      return { status: 'unauthenticated' };
    }
    verifiedEmail = payload.email.toLowerCase();
  } catch (err) {
    console.error(
      '[IAP] JWT verification failed:',
      err instanceof Error ? err.message : String(err)
    );
    return { status: 'unauthenticated' };
  }

  const entry = findAllowlistEntry(verifiedEmail);
  if (!entry) {
    return { status: 'forbidden', email: verifiedEmail };
  }

  return {
    status: 'ok',
    user: {
      email: entry.email,
      name: entry.email.split('@')[0],
      role: entry.role,
      authMode: 'iap',
      authenticatedAt: new Date().toISOString(),
    },
  };
}

export async function requireAuthorizedSession(req: NextRequest): Promise<UserSession | null> {
  const token = extractBearerToken(req);
  if (token) {
    const verified = verifySessionToken(token);
    if (verified) return verified;
  }

  if (isIapEnabled()) {
    const iap = await verifyIapHeaders(req);
    if (iap.status === 'ok') {
      return iap.user;
    }
  }

  return null;
}

export function resolveSessionRole(session: UserSession | null): 'guest' | 'member' | 'owner' {
  if (!session) return 'guest';
  return session.role === 'admin' ? 'owner' : 'member';
}

export async function verifyGoogleIdToken(idToken: string): Promise<{
  email: string;
  name: string;
}> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID がサーバーに設定されていません。');
  }

  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: clientId,
  });

  const payload = ticket.getPayload();
  if (!payload || !payload.email || !payload.email_verified) {
    throw new Error('Google アカウントのメール認証が確認できませんでした。');
  }

  return {
    email: payload.email.toLowerCase(),
    name: payload.name || payload.email.split('@')[0],
  };
}
