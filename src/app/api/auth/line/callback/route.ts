import { NextRequest, NextResponse } from 'next/server';
import {
  isOwnerClaimRole,
  isOwnerOnlyAccessMode,
  verifyRequestSession,
} from '@/lib/auth-session';
import { getFirebaseAdminAuth } from '@/lib/firebase-admin';
import {
  LINE_CUSTOM_TOKEN_COOKIE_NAME,
  LINE_CUSTOM_TOKEN_TTL_SECONDS,
  LINE_OAUTH_COOKIE_NAME,
  buildEphemeralCookieOptions,
  exchangeLineAuthCode,
  getLineOAuthConfig,
  sanitizeReturnToPath,
  signCookiePayload,
  verifyCookiePayload,
  verifyLineIdToken,
  type LineCustomTokenPayload,
  type LineOAuthConfig,
  type LineOAuthStatePayload,
  type VerifiedLineProfile,
} from '@/lib/line-auth';
import {
  cleanApiKey,
  getCloudRunIdTokenHeader,
  validateUpstreamBaseUrl,
} from '@/lib/upstream-api';

function buildErrorRedirect(origin: string, returnTo: string, code: string): NextResponse {
  const dest = new URL(sanitizeReturnToPath(returnTo, '/triage'), origin);
  dest.searchParams.set('lineAuthError', code);
  const res = NextResponse.redirect(dest, 302);
  res.cookies.set({ ...buildEphemeralCookieOptions(LINE_OAUTH_COOKIE_NAME, 0), value: '' });
  return res;
}

async function buildBackendHeaders(baseUrl: URL, userId: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Viewer-User-Id': userId,
    'X-Viewer-Role': 'member',
  };
  const apiKey = cleanApiKey(process.env.REALESTATE_API_KEY);
  if (apiKey) headers['X-API-KEY'] = apiKey;
  const gcpAuth = await getCloudRunIdTokenHeader(baseUrl.origin);
  if (gcpAuth) headers['X-Serverless-Authorization'] = gcpAuth;
  return headers;
}

async function resolveIdentityWithBackend(params: {
  profile: VerifiedLineProfile;
  linkToUserId?: string;
}): Promise<{ uid: string; conflict?: boolean }> {
  const rawBase = process.env.REALESTATE_API_BASE_URL?.trim();
  const fallbackUid = `line:${params.profile.sub}`.slice(0, 128);
  if (!rawBase) {
    return { uid: params.linkToUserId || fallbackUid };
  }

  const baseUrl = validateUpstreamBaseUrl(rawBase);
  const endpoint = new URL('/api/viewer/identities/resolve', baseUrl);
  const headers = await buildBackendHeaders(baseUrl, params.linkToUserId || fallbackUid);

  const res = await fetch(endpoint.toString(), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      provider: 'line',
      providerSub: params.profile.sub,
      email: params.profile.email,
      displayName: params.profile.name,
      ...(params.linkToUserId ? { linkToUserId: params.linkToUserId } : {}),
    }),
    cache: 'no-store',
  });

  if (res.status === 409) return { uid: '', conflict: true };
  if (!res.ok) {
    if (params.linkToUserId) throw new Error(`Backend identity link failed: ${res.status}`);
    return { uid: fallbackUid };
  }

  const data = (await res.json().catch(() => ({}))) as { uid?: string };
  return { uid: data.uid?.trim() || params.linkToUserId || fallbackUid };
}

async function isExistingFirebaseOwner(uid: string): Promise<boolean> {
  try {
    const userRecord = await getFirebaseAdminAuth().getUser(uid);
    return isOwnerClaimRole(userRecord.customClaims?.role);
  } catch {
    return false;
  }
}

async function ensureFirebaseUserAndCustomToken(
  canonicalUid: string,
  profile: VerifiedLineProfile
): Promise<string> {
  const adminAuth = getFirebaseAdminAuth();
  try {
    await adminAuth.getUser(canonicalUid);
  } catch {
    await adminAuth.createUser({
      uid: canonicalUid,
      displayName: profile.name || 'LINEユーザー',
      ...(profile.email ? { email: profile.email } : {}),
      ...(profile.picture ? { photoURL: profile.picture } : {}),
    });
  }
  return adminAuth.createCustomToken(canonicalUid, { provider: 'line' });
}

async function handleLinkModeCallback(
  req: NextRequest,
  origin: string,
  oauthState: LineOAuthStatePayload,
  profile: VerifiedLineProfile
): Promise<NextResponse> {
  const session = await verifyRequestSession(req);
  if (!session) {
    return buildErrorRedirect(origin, oauthState.returnTo, 'session_required');
  }
  if (isOwnerOnlyAccessMode() && session.role !== 'admin') {
    return buildErrorRedirect(origin, oauthState.returnTo, 'owner_only_restricted');
  }
  const linked = await resolveIdentityWithBackend({ profile, linkToUserId: session.uid });
  if (linked.conflict) {
    return buildErrorRedirect(origin, oauthState.returnTo, 'already_linked');
  }
  const okUrl = new URL(sanitizeReturnToPath(oauthState.returnTo, '/settings'), origin);
  okUrl.searchParams.set('lineLinked', '1');
  const res = NextResponse.redirect(okUrl, 302);
  res.cookies.set({ ...buildEphemeralCookieOptions(LINE_OAUTH_COOKIE_NAME, 0), value: '' });
  return res;
}

async function handleLoginModeCallback(
  origin: string,
  config: LineOAuthConfig,
  oauthState: LineOAuthStatePayload,
  profile: VerifiedLineProfile
): Promise<NextResponse> {
  const resolved = await resolveIdentityWithBackend({ profile });
  if (isOwnerOnlyAccessMode() && !(await isExistingFirebaseOwner(resolved.uid))) {
    return buildErrorRedirect(origin, oauthState.returnTo, 'owner_only_restricted');
  }
  const customToken = await ensureFirebaseUserAndCustomToken(resolved.uid, profile);

  const completeUrl = new URL('/auth/line-complete', origin);
  completeUrl.searchParams.set('returnTo', sanitizeReturnToPath(oauthState.returnTo, '/triage'));

  const ctPayload: LineCustomTokenPayload = {
    customToken,
    exp: Date.now() + LINE_CUSTOM_TOKEN_TTL_SECONDS * 1000,
  };

  const response = NextResponse.redirect(completeUrl, 302);
  response.cookies.set({ ...buildEphemeralCookieOptions(LINE_OAUTH_COOKIE_NAME, 0), value: '' });
  response.cookies.set({
    ...buildEphemeralCookieOptions(LINE_CUSTOM_TOKEN_COOKIE_NAME, LINE_CUSTOM_TOKEN_TTL_SECONDS),
    value: signCookiePayload(ctPayload, config.channelSecret),
  });
  return response;
}

/**
 * GET /api/auth/line/callback
 * Verifies LINE OAuth callback (state + PKCE + ID token nonce), resolves canonical UID,
 * and hands off Firebase Custom Token via short-lived HttpOnly cookie (never in URL query).
 */
export async function GET(req: NextRequest) {
  const config = getLineOAuthConfig(req.nextUrl.origin);
  const origin = new URL(config.callbackUrl).origin;
  if (!config.configured) {
    return buildErrorRedirect(origin, '/triage', 'not_configured');
  }

  const rawCookie = req.cookies.get(LINE_OAUTH_COOKIE_NAME)?.value;
  const oauthState = verifyCookiePayload<LineOAuthStatePayload>(rawCookie, config.channelSecret);
  if (!oauthState) {
    return buildErrorRedirect(origin, '/triage', 'state_expired');
  }

  const providerError = req.nextUrl.searchParams.get('error');
  const code = req.nextUrl.searchParams.get('code') || '';
  const state = req.nextUrl.searchParams.get('state') || '';
  if (providerError || !code || state !== oauthState.state) {
    return buildErrorRedirect(
      origin,
      oauthState.returnTo,
      providerError ? 'cancelled' : 'state_mismatch'
    );
  }

  try {
    const tokens = await exchangeLineAuthCode({
      code,
      codeVerifier: oauthState.codeVerifier,
      redirectUri: config.callbackUrl,
      channelId: config.channelId,
      channelSecret: config.channelSecret,
    });
    const profile = await verifyLineIdToken({
      idToken: tokens.idToken,
      channelId: config.channelId,
      expectedNonce: oauthState.nonce,
    });
    if (oauthState.mode === 'link') {
      return await handleLinkModeCallback(req, origin, oauthState, profile);
    }
    return await handleLoginModeCallback(origin, config, oauthState, profile);
  } catch (err) {
    console.warn(
      '[LineAuth] Callback processing failed:',
      err instanceof Error ? err.message : String(err)
    );
    return buildErrorRedirect(origin, oauthState.returnTo, 'callback_failed');
  }
}
