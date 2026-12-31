import crypto from 'node:crypto';

export const LINE_OAUTH_COOKIE_NAME = 'es_line_oauth';
export const LINE_CUSTOM_TOKEN_COOKIE_NAME = 'es_line_ct';
export const LINE_OAUTH_TTL_SECONDS = 300;
export const LINE_CUSTOM_TOKEN_TTL_SECONDS = 60;

export const LINE_AUTHORIZE_URL = 'https://access.line.me/oauth2/v2.1/authorize';
export const LINE_TOKEN_URL = 'https://api.line.me/oauth2/v2.1/token';
export const LINE_VERIFY_URL = 'https://api.line.me/oauth2/v2.1/verify';

export interface LineOAuthConfig {
  channelId: string;
  channelSecret: string;
  callbackUrl: string;
  configured: boolean;
}

export interface LineOAuthStatePayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  mode: 'login' | 'link';
  returnTo: string;
  exp: number;
}

export interface LineCustomTokenPayload {
  customToken: string;
  exp: number;
}

export interface VerifiedLineProfile {
  sub: string;
  name: string;
  email: string;
  picture: string;
}

export function getLineOAuthConfig(fallbackOrigin?: string): LineOAuthConfig {
  const channelId = (process.env.LINE_CHANNEL_ID || '').trim();
  const channelSecret = (process.env.LINE_CHANNEL_SECRET || '').trim();
  const appOrigin = (process.env.APP_ORIGIN || fallbackOrigin || 'http://localhost:3000')
    .trim()
    .replace(/\/+$/, '');
  const callbackUrl = `${appOrigin}/api/auth/line/callback`;
  return {
    channelId,
    channelSecret,
    callbackUrl,
    configured: Boolean(channelId && channelSecret),
  };
}

export function sanitizeReturnToPath(raw: string | null | undefined, fallback = '/triage'): string {
  const value = (raw || '').trim();
  if (!value.startsWith('/')) return fallback;
  if (value.startsWith('//') || value.includes('\\') || value.includes('://')) return fallback;
  if (/[\r\n\t]/.test(value)) return fallback;
  return value;
}

export function generateRandomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = generateRandomToken(32);
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function signCookiePayload(payload: object, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyCookiePayload<T extends { exp: number }>(
  token: string | null | undefined,
  secret: string,
  nowMs = Date.now()
): T | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, providedSig] = parts;
  if (!body || !providedSig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    if (typeof parsed?.exp !== 'number' || nowMs > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildLineAuthorizeUrl(params: {
  channelId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const url = new URL(LINE_AUTHORIZE_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.channelId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('state', params.state);
  url.searchParams.set('scope', 'profile openid email');
  url.searchParams.set('nonce', params.nonce);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

export function buildEphemeralCookieOptions(name: string, maxAgeSeconds: number) {
  return {
    name,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
  };
}

export async function exchangeLineAuthCode(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  channelId: string;
  channelSecret: string;
  fetchImpl?: typeof fetch;
}): Promise<{ idToken: string; accessToken: string }> {
  const fetcher = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: params.channelId,
    client_secret: params.channelSecret,
    code_verifier: params.codeVerifier,
  });

  const res = await fetcher(LINE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    id_token?: string;
    access_token?: string;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !data.id_token) {
    throw new Error(data.error_description || data.error || 'LINE token exchange failed.');
  }
  return {
    idToken: data.id_token,
    accessToken: data.access_token || '',
  };
}

interface RawLineVerifyResponse {
  sub?: string;
  aud?: string;
  nonce?: string;
  name?: string;
  email?: string;
  picture?: string;
  error_description?: string;
  error?: string;
}

function parseVerifiedLineProfile(
  ok: boolean,
  data: RawLineVerifyResponse,
  channelId: string,
  expectedNonce: string
): VerifiedLineProfile {
  if (!ok || !data.sub) {
    throw new Error(data.error_description || data.error || 'LINE ID token verification failed.');
  }
  if (data.aud && data.aud !== channelId) {
    throw new Error('LINE ID token audience mismatch.');
  }
  if (data.nonce && data.nonce !== expectedNonce) {
    throw new Error('LINE ID token nonce mismatch.');
  }
  return {
    sub: String(data.sub).trim(),
    name: typeof data.name === 'string' ? data.name.trim() : '',
    email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
    picture: typeof data.picture === 'string' ? data.picture.trim() : '',
  };
}

export async function verifyLineIdToken(params: {
  idToken: string;
  channelId: string;
  expectedNonce: string;
  fetchImpl?: typeof fetch;
}): Promise<VerifiedLineProfile> {
  const fetcher = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    id_token: params.idToken,
    client_id: params.channelId,
    nonce: params.expectedNonce,
  });

  const res = await fetcher(LINE_VERIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as RawLineVerifyResponse;
  return parseVerifiedLineProfile(res.ok, data, params.channelId, params.expectedNonce);
}
