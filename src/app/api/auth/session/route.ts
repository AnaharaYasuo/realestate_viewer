import { NextRequest, NextResponse } from 'next/server';
import {
  OWNER_ONLY_ACCESS_ERROR_MESSAGE,
  buildSessionCookieOptions,
  createSessionFromIdToken,
  extractBearerToken,
  isOwnerOnlyAccessMode,
  isSameOriginRequest,
  resolveSessionRole,
  verifyRequestSession,
} from '@/lib/auth-session';
import {
  cleanApiKey,
  getCloudRunIdTokenHeader,
  validateUpstreamBaseUrl,
} from '@/lib/upstream-api';

async function syncUserToBackendBestEffort(params: {
  uid: string;
  email: string;
  name: string;
  role: 'member' | 'owner';
  provider: string;
  providerSub: string;
}): Promise<void> {
  const rawBase = process.env.REALESTATE_API_BASE_URL?.trim();
  if (!rawBase) return;
  try {
    const baseUrl = validateUpstreamBaseUrl(rawBase);
    const endpoint = new URL('/api/viewer/users/sync', baseUrl);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Viewer-User-Id': params.uid,
      'X-Viewer-Role': params.role,
    };
    if (params.email) {
      headers['X-Viewer-User-Email'] = params.email;
    }
    const apiKey = cleanApiKey(process.env.REALESTATE_API_KEY);
    if (apiKey) {
      headers['X-API-KEY'] = apiKey;
    }
    const gcpAuth = await getCloudRunIdTokenHeader(baseUrl.origin);
    if (gcpAuth) {
      headers['X-Serverless-Authorization'] = gcpAuth;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      await fetch(endpoint.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: params.email,
          displayName: params.name,
          provider: params.provider === 'unknown' ? '' : params.provider,
          providerSub: params.providerSub,
        }),
        cache: 'no-store',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    console.warn(
      '[FirebaseAuth] Best-effort backend user sync failed:',
      err instanceof Error ? err.message : String(err)
    );
  }
}

/**
 * GET /api/auth/session
 * Verifies the HttpOnly Firebase session cookie and returns current user state.
 */
export async function GET(req: NextRequest) {
  const user = await verifyRequestSession(req);
  if (!user) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 200 });
  }
  if (isOwnerOnlyAccessMode() && user.role !== 'admin') {
    const res = NextResponse.json(
      { authenticated: false, user: null, restricted: true },
      { status: 200 }
    );
    res.cookies.set({ ...buildSessionCookieOptions(0), value: '' });
    return res;
  }
  return NextResponse.json({ authenticated: true, user }, { status: 200 });
}

async function extractIdTokenFromRequest(req: NextRequest): Promise<string | null> {
  const bearer = extractBearerToken(req);
  if (bearer && bearer.length >= 20) return bearer;
  try {
    const body = (await req.json()) as { idToken?: unknown };
    const candidate = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    return candidate.length >= 20 ? candidate : null;
  } catch {
    return null;
  }
}

/**
 * POST /api/auth/session
 * Exchanges a verified Firebase ID Token for an HttpOnly, Secure, SameSite=Lax Firebase Session Cookie.
 */
export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: '不正なオリジンからのリクエストです（CSRF 検証エラー）。' },
      { status: 403 }
    );
  }

  const idToken = await extractIdTokenFromRequest(req);
  if (!idToken) {
    return NextResponse.json(
      { error: '有効な Firebase ID トークンが指定されていません。' },
      { status: 400 }
    );
  }

  try {
    const issued = await createSessionFromIdToken(idToken);
    const callerRole = resolveSessionRole(issued.user);

    if (isOwnerOnlyAccessMode() && callerRole !== 'owner') {
      const denied = NextResponse.json(
        { error: OWNER_ONLY_ACCESS_ERROR_MESSAGE, code: 'OWNER_ONLY_ACCESS' },
        { status: 403 }
      );
      denied.cookies.set({ ...buildSessionCookieOptions(0), value: '' });
      return denied;
    }

    await syncUserToBackendBestEffort({
      uid: issued.user.uid,
      email: issued.user.email,
      name: issued.user.name,
      role: callerRole === 'owner' ? 'owner' : 'member',
      provider: issued.user.provider || 'unknown',
      providerSub: issued.providerSub,
    });

    const response = NextResponse.json(
      { authenticated: true, user: issued.user },
      { status: 200 }
    );
    response.cookies.set({
      ...buildSessionCookieOptions(issued.maxAgeSeconds),
      value: issued.cookieValue,
    });
    return response;
  } catch (err) {
    console.warn(
      '[FirebaseAuth] Failed to create session cookie:',
      err instanceof Error ? err.message : String(err)
    );
    return NextResponse.json(
      { error: 'Firebase 認証トークンの検証に失敗しました。再度ログインしてください。' },
      { status: 401 }
    );
  }
}
