import { NextRequest, NextResponse } from 'next/server';
import { isSameOriginRequest } from '@/lib/auth-session';
import {
  LINE_CUSTOM_TOKEN_COOKIE_NAME,
  buildEphemeralCookieOptions,
  getLineOAuthConfig,
  verifyCookiePayload,
  type LineCustomTokenPayload,
} from '@/lib/line-auth';

/**
 * POST /api/auth/line/exchange
 * Consumes the short-lived HttpOnly Custom Token cookie once and immediately deletes it.
 */
export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: '不正なオリジンからのリクエストです（CSRF 検証エラー）。' },
      { status: 403 }
    );
  }

  const config = getLineOAuthConfig(req.nextUrl.origin);
  if (!config.configured) {
    return NextResponse.json({ error: 'LINE Login が未構成です。' }, { status: 503 });
  }

  const rawCookie = req.cookies.get(LINE_CUSTOM_TOKEN_COOKIE_NAME)?.value;
  const parsed = verifyCookiePayload<LineCustomTokenPayload>(rawCookie, config.channelSecret);

  if (!parsed?.customToken) {
    const failRes = NextResponse.json(
      { error: 'LINE 認証トークンの有効期限が切れました。再度ログインしてください。' },
      { status: 401 }
    );
    failRes.cookies.set({ ...buildEphemeralCookieOptions(LINE_CUSTOM_TOKEN_COOKIE_NAME, 0), value: '' });
    return failRes;
  }

  const response = NextResponse.json({ customToken: parsed.customToken }, { status: 200 });
  response.cookies.set({ ...buildEphemeralCookieOptions(LINE_CUSTOM_TOKEN_COOKIE_NAME, 0), value: '' });
  return response;
}
