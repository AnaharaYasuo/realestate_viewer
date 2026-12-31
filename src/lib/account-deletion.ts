export const ACCOUNT_DELETE_CONFIRM_TEXT = '退会する';
export const DEFAULT_REAUTH_MAX_AGE_SECONDS = 300;
const MIN_REAUTH_MAX_AGE_SECONDS = 60;
const MAX_REAUTH_MAX_AGE_SECONDS = 3600;

export interface AccountDeletionSession {
  uid: string;
  email: string;
  role: 'member' | 'owner';
  authenticatedAt?: string;
}

export interface VerifiedFreshToken {
  uid: string;
  authTimeSeconds: number;
}

export interface BackendDeletionResult {
  ok: boolean;
  status?: number;
  message?: string;
}

export interface AccountDeletionDeps {
  verifyFreshIdToken: (idToken: string) => Promise<VerifiedFreshToken | null>;
  deleteBackendUserData: (session: AccountDeletionSession) => Promise<BackendDeletionResult>;
  revokeRefreshTokens: (uid: string) => Promise<void>;
  deleteFirebaseUser: (uid: string) => Promise<void>;
  nowMs?: () => number;
  reauthMaxAgeSeconds?: number;
}

export type AccountDeletionOutcome =
  | {
      ok: true;
      status: 200;
      deletedUid: string;
    }
  | {
      ok: false;
      status: 400 | 401 | 403 | 500 | 502;
      code:
        | 'CONFIRMATION_REQUIRED'
        | 'INVALID_REAUTH_TOKEN'
        | 'UID_MISMATCH'
        | 'REAUTH_REQUIRED'
        | 'BACKEND_DELETE_FAILED'
        | 'FIREBASE_DELETE_FAILED';
      error: string;
    };

export function getReauthMaxAgeSeconds(
  env: Record<string, string | undefined> = process.env
): number {
  const raw = env.ACCOUNT_DELETE_REAUTH_MAX_AGE_SECONDS;
  if (!raw?.trim()) return DEFAULT_REAUTH_MAX_AGE_SECONDS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_REAUTH_MAX_AGE_SECONDS;
  return Math.min(
    MAX_REAUTH_MAX_AGE_SECONDS,
    Math.max(MIN_REAUTH_MAX_AGE_SECONDS, Math.floor(parsed))
  );
}

export function isConfirmTextValid(raw: unknown): boolean {
  return typeof raw === 'string' && raw.trim() === ACCOUNT_DELETE_CONFIRM_TEXT;
}

export function isRecentAuthTimestamp(
  authenticatedAtIso: string | undefined,
  maxAgeSeconds: number,
  nowMs: number = Date.now()
): boolean {
  if (!authenticatedAtIso) return false;
  const authMs = Date.parse(authenticatedAtIso);
  if (!Number.isFinite(authMs)) return false;
  const ageMs = nowMs - authMs;
  return ageMs >= -60_000 && ageMs <= maxAgeSeconds * 1000;
}

function isUserNotFoundError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  return code === 'auth/user-not-found';
}

async function verifyReauthentication(
  session: AccountDeletionSession,
  freshIdToken: string | null | undefined,
  deps: AccountDeletionDeps,
  maxAgeSeconds: number,
  nowMs: number
): Promise<AccountDeletionOutcome | null> {
  if (freshIdToken) {
    const verified = await deps.verifyFreshIdToken(freshIdToken).catch(() => null);
    if (!verified) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_REAUTH_TOKEN',
        error: '再認証トークンの検証に失敗しました。再度ログインしてください。',
      };
    }
    if (verified.uid !== session.uid) {
      return {
        ok: false,
        status: 403,
        code: 'UID_MISMATCH',
        error: '現在ログイン中のアカウントと異なるアカウントで再認証されました。',
      };
    }
    const tokenAgeSeconds = Math.floor(nowMs / 1000) - verified.authTimeSeconds;
    if (tokenAgeSeconds > maxAgeSeconds) {
      return {
        ok: false,
        status: 403,
        code: 'REAUTH_REQUIRED',
        error: '安全のため、退会処理には直近の再認証が必要です。再度ログインしてからお試しください。',
      };
    }
    return null;
  }

  if (!isRecentAuthTimestamp(session.authenticatedAt, maxAgeSeconds, nowMs)) {
    return {
      ok: false,
      status: 403,
      code: 'REAUTH_REQUIRED',
      error: '安全のため、退会処理には直近 5 分以内の再認証が必要です。再認証してから実行してください。',
    };
  }
  return null;
}

export async function executeAccountDeletion(
  input: {
    session: AccountDeletionSession;
    confirmText: unknown;
    freshIdToken?: string | null;
  },
  deps: AccountDeletionDeps
): Promise<AccountDeletionOutcome> {
  if (!isConfirmTextValid(input.confirmText)) {
    return {
      ok: false,
      status: 400,
      code: 'CONFIRMATION_REQUIRED',
      error: `退会を実行するには確認欄に「${ACCOUNT_DELETE_CONFIRM_TEXT}」と入力してください。`,
    };
  }

  const nowMs = (deps.nowMs ?? (() => Date.now()))();
  const maxAgeSeconds = deps.reauthMaxAgeSeconds ?? getReauthMaxAgeSeconds();
  const reauthError = await verifyReauthentication(
    input.session,
    input.freshIdToken,
    deps,
    maxAgeSeconds,
    nowMs
  );
  if (reauthError) return reauthError;

  const backendResult = await deps.deleteBackendUserData(input.session);
  if (!backendResult.ok) {
    return {
      ok: false,
      status: 502,
      code: 'BACKEND_DELETE_FAILED',
      error:
        backendResult.message ||
        '保存データの削除に失敗したため退会処理を中断しました。時間をおいて再度お試しください。',
    };
  }

  try {
    await deps.revokeRefreshTokens(input.session.uid);
  } catch (err) {
    if (!isUserNotFoundError(err)) {
      return {
        ok: false,
        status: 500,
        code: 'FIREBASE_DELETE_FAILED',
        error: '認証セッションの失効処理に失敗しました。時間をおいて再度お試しください。',
      };
    }
  }

  try {
    await deps.deleteFirebaseUser(input.session.uid);
  } catch (err) {
    if (!isUserNotFoundError(err)) {
      return {
        ok: false,
        status: 500,
        code: 'FIREBASE_DELETE_FAILED',
        error: '認証アカウントの削除に失敗しました。管理者へお問い合わせください。',
      };
    }
  }

  return {
    ok: true,
    status: 200,
    deletedUid: input.session.uid,
  };
}
