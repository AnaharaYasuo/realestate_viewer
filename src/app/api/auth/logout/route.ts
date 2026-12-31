import { NextRequest, NextResponse } from 'next/server';
import {
  buildSessionCookieOptions,
  isSameOriginRequest,
  revokeUserSessions,
  verifyRequestSession,
} from '@/lib/auth-session';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: '不正なオリジンからのリクエストです（CSRF 検証エラー）。' },
      { status: 403 }
    );
  }

  const revokeAll = req.nextUrl.searchParams.get('all') === 'true';
  if (revokeAll) {
    const session = await verifyRequestSession(req);
    if (session?.uid) {
      await revokeUserSessions(session.uid).catch((err) => {
        console.warn(
          '[FirebaseAuth] revokeRefreshTokens failed on logout:',
          err instanceof Error ? err.message : String(err)
        );
      });
    }
  }

  const res = NextResponse.json({ ok: true, revokedAll: revokeAll }, { status: 200 });
  res.cookies.set({
    ...buildSessionCookieOptions(0),
    value: '',
  });
  return res;
}
