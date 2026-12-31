export type AccessControlMode = 'public' | 'owner_only';
export type AccessRole = 'guest' | 'member' | 'owner';

export const OWNER_ONLY_ACCESS_ERROR_MESSAGE =
  '現在このシステムは限定アクセスモード（オーナー専用）のため、権限のあるアカウントのみ利用できます。';

export function normalizeAccessControlMode(raw?: string | null): AccessControlMode {
  return (raw ?? '').trim().toLowerCase() === 'owner_only' ? 'owner_only' : 'public';
}

export function getAccessControlMode(
  env: Record<string, string | undefined> = process.env
): AccessControlMode {
  return normalizeAccessControlMode(env.ACCESS_CONTROL_MODE);
}

export function isOwnerOnlyAccessMode(
  env: Record<string, string | undefined> = process.env
): boolean {
  return getAccessControlMode(env) === 'owner_only';
}

export function isOwnerClaimRole(rawRole: unknown): boolean {
  if (typeof rawRole !== 'string') return false;
  const normalized = rawRole.trim().toLowerCase();
  return normalized === 'owner' || normalized === 'admin';
}

export function isRoleAllowedInAccessMode(
  callerRole: AccessRole,
  mode: AccessControlMode
): boolean {
  return mode === 'owner_only' ? callerRole === 'owner' : true;
}

export function resolveEffectiveMinRole(
  routeMinRole: AccessRole,
  mode: AccessControlMode
): AccessRole {
  return mode === 'owner_only' ? 'owner' : routeMinRole;
}

const LINE_AUTH_ERROR_MESSAGES: Record<string, string> = {
  owner_only_restricted: OWNER_ONLY_ACCESS_ERROR_MESSAGE,
  cancelled: 'LINE ログインがキャンセルされました。',
  state_expired: '認証セッションの有効期限が切れました。もう一度お試しください。',
  state_mismatch: '認証状態の検証に失敗しました。もう一度お試しください。',
  not_configured: 'LINE ログインの設定が未構成です。',
  already_linked: 'この LINE アカウントは既に別のアカウントに連携されています。',
  session_required: 'アカウント連携には事前のログインが必要です。',
  callback_failed: 'LINE 認証の処理に失敗しました。時間をおいて再度お試しください。',
};

export function mapLineAuthErrorMessage(code: string | null | undefined): string | null {
  const normalized = (code ?? '').trim();
  if (!normalized) return null;
  return LINE_AUTH_ERROR_MESSAGES[normalized] ?? 'LINE ログインに失敗しました。もう一度お試しください。';
}
