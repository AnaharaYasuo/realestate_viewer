import { NextRequest, NextResponse } from 'next/server';
import {
  executeAccountDeletion,
  type AccountDeletionSession,
  type BackendDeletionResult,
  type VerifiedFreshToken,
} from '@/lib/account-deletion';
import {
  buildSessionCookieOptions,
  extractBearerToken,
  isSameOriginRequest,
  resolveSessionRole,
  verifyRequestSession,
} from '@/lib/auth-session';
import { getFirebaseAdminAuth } from '@/lib/firebase-admin';
import {
  cleanApiKey,
  getCloudRunIdTokenHeader,
  validateUpstreamBaseUrl,
} from '@/lib/upstream-api';

async function verifyFreshFirebaseIdToken(idToken: string): Promise<VerifiedFreshToken | null> {
  const adminAuth = getFirebaseAdminAuth();
  const decoded = await adminAuth.verifyIdToken(idToken, true);
  const authTime = typeof decoded.auth_time === 'number' ? decoded.auth_time : 0;
  return { uid: decoded.uid, authTimeSeconds: authTime };
}

async function deleteBackendUserData(
  session: AccountDeletionSession
): Promise<BackendDeletionResult> {
  const rawBase = process.env.REALESTATE_API_BASE_URL?.trim();
  if (!rawBase) {
    return { ok: true };
  }

  try {
    const baseUrl = validateUpstreamBaseUrl(rawBase);
    const endpoint = new URL('/api/viewer/users/me', baseUrl);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Viewer-User-Id': session.uid,
      'X-Viewer-Role': session.role,
    };
    if (session.email) {
      headers['X-Viewer-User-Email'] = session.email;
    }
    const apiKey = cleanApiKey(process.env.REALESTATE_API_KEY);
    if (apiKey) headers['X-API-KEY'] = apiKey;

    const gcpAuth = await getCloudRunIdTokenHeader(baseUrl.origin);
    if (gcpAuth) headers['X-Serverless-Authorization'] = gcpAuth;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(endpoint.toString(), {
        method: 'DELETE',
        headers,
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          message: `バックエンドのデータ削除に失敗しました（HTTP ${res.status}）。`,
        };
      }
      return { ok: true, status: res.status };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'バックエンドとの通信に失敗したため退会処理を中断しました。',
    };
  }
}

async function parseDeleteBody(req: NextRequest): Promise<{
  confirmText?: unknown;
  idToken?: string | null;
}> {
  const bearer = extractBearerToken(req);
  try {
    const raw = (await req.json()) as { confirmText?: unknown; idToken?: unknown };
    const bodyToken =
      typeof raw.idToken === 'string' && raw.idToken.trim().length >= 20
        ? raw.idToken.trim()
        : null;
    return {
      confirmText: raw.confirmText,
      idToken: bearer || bodyToken,
    };
  } catch {
    return { idToken: bearer };
  }
}

/**
 * DELETE /api/auth/account
 * Atomically deletes user data in Cloud SQL, revokes & deletes Firebase Auth user,
 * and clears the es_session HttpOnly cookie (App Store 5.1.1(v) compliant).
 */
export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: '不正なオリジンからのリクエストです（CSRF 検証エラー）。' },
      { status: 403 }
    );
  }

  const session = await verifyRequestSession(req);
  if (!session) {
    return NextResponse.json(
      { error: 'ログインが必要です。再度ログインしてからお試しください。' },
      { status: 401 }
    );
  }

  const { confirmText, idToken } = await parseDeleteBody(req);
  const callerRole = resolveSessionRole(session);
  const adminAuth = getFirebaseAdminAuth();

  const outcome = await executeAccountDeletion(
    {
      session: {
        uid: session.uid,
        email: session.email,
        role: callerRole === 'owner' ? 'owner' : 'member',
        authenticatedAt: session.authenticatedAt,
      },
      confirmText,
      freshIdToken: idToken,
    },
    {
      verifyFreshIdToken: verifyFreshFirebaseIdToken,
      deleteBackendUserData,
      revokeRefreshTokens: (uid) => adminAuth.revokeRefreshTokens(uid),
      deleteFirebaseUser: (uid) => adminAuth.deleteUser(uid),
    }
  );

  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.error, code: outcome.code },
      { status: outcome.status }
    );
  }

  const response = NextResponse.json(
    { ok: true, deletedUid: outcome.deletedUid },
    { status: 200 }
  );
  response.cookies.set({
    ...buildSessionCookieOptions(0),
    value: '',
  });
  return response;
}
