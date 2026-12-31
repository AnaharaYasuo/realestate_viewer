import { NextRequest, NextResponse } from 'next/server';
import { verifyRequestSession } from '@/lib/auth-session';
import {
  LINE_OAUTH_COOKIE_NAME,
  LINE_OAUTH_TTL_SECONDS,
  buildEphemeralCookieOptions,
  buildLineAuthorizeUrl,
  generatePkcePair,
  generateRandomToken,
  getLineOAuthConfig,
  sanitizeReturnToPath,
  signCookiePayload,
  type LineOAuthStatePayload,
} from '@/lib/line-auth';

/**
 * GET /api/auth/line/start
 * Starts LINE Login OAuth 2.0 + OIDC + PKCE flow for login or explicit account linking.
 */
export async function GET(req: NextRequest) {
  const modeParam = req.nextUrl.searchParams.get('mode');
  const mode: 'login' | 'link' = modeParam === 'link' ? 'link' : 'login';
  const returnTo = sanitizeReturnToPath(
    req.nextUrl.searchParams.get('returnTo'),
    mode === 'link' ? '/settings' : '/triage'
  );

  const config = getLineOAuthConfig(req.nextUrl.origin);
  if (!config.configured) {
    return NextResponse.json(
      { error: 'LINE Login が未構成です（LINE_CHANNEL_ID / LINE_CHANNEL_SECRET を設定してください）。' },
      { status: 503 }
    );
  }

  if (mode === 'link') {
    const session = await verifyRequestSession(req);
    if (!session) {
      return NextResponse.json(
        { error: 'アカウント連携にはログインが必要です。' },
        { status: 401 }
      );
    }
  }

  const state = generateRandomToken(24);
  const nonce = generateRandomToken(24);
  const { codeVerifier, codeChallenge } = generatePkcePair();

  const payload: LineOAuthStatePayload = {
    state,
    nonce,
    codeVerifier,
    mode,
    returnTo,
    exp: Date.now() + LINE_OAUTH_TTL_SECONDS * 1000,
  };

  const authorizeUrl = buildLineAuthorizeUrl({
    channelId: config.channelId,
    redirectUri: config.callbackUrl,
    state,
    nonce,
    codeChallenge,
  });

  const response = NextResponse.redirect(authorizeUrl, 302);
  response.cookies.set({
    ...buildEphemeralCookieOptions(LINE_OAUTH_COOKIE_NAME, LINE_OAUTH_TTL_SECONDS),
    value: signCookiePayload(payload, config.channelSecret),
  });
  return response;
}
