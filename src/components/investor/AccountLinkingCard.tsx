'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link2, LogOut, MessageCircle, Unlink } from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';

interface LinkedIdentity {
  provider: string;
  providerSub: string;
  email: string | null;
  linkedAt: string | null;
}

interface ViewerMeResponse {
  uid: string;
  role: string;
  email: string;
  displayName: string;
  identities: LinkedIdentity[];
}

const LINE_ERROR_MESSAGES: Record<string, string> = {
  already_linked: 'この LINE アカウントは既に別のユーザーへ連携されています。',
  cancelled: 'LINE アカウント連携がキャンセルされました。',
  state_expired: '連携セッションの有効期限が切れました。再度お試しください。',
  state_mismatch: 'セキュリティ検証に失敗しました。再度お試しください。',
  session_required: 'ログイン状態を確認できませんでした。再ログイン後にお試しください。',
  not_configured: 'LINE Login のチャネル設定が未構成です。',
  callback_failed: 'LINE アカウント連携中にエラーが発生しました。',
};

function readLineCallbackBanner(): { notice: string | null; error: string | null } {
  if (typeof globalThis === 'undefined' || !('location' in globalThis)) {
    return { notice: null, error: null };
  }
  const params = new URLSearchParams(globalThis.location.search);
  const linked = params.get('lineLinked') === '1';
  const errCode = params.get('lineAuthError') || '';
  return {
    notice: linked
      ? 'LINE アカウントの連携が完了しました。次回から LINE でも同じアカウントでログインできます。'
      : null,
    error: errCode ? LINE_ERROR_MESSAGES[errCode] || 'LINE アカウント連携に失敗しました。' : null,
  };
}

function providerLabel(provider: string): string {
  if (provider === 'google') return 'Google';
  if (provider === 'line') return 'LINE';
  if (provider === 'apple') return 'Apple';
  return provider;
}

async function fetchViewerMeSafe(): Promise<ViewerMeResponse | null> {
  try {
    const res = await fetch('/api/backend/viewer/me', {
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'estatescope-web' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as ViewerMeResponse;
  } catch {
    return null;
  }
}

async function unlinkProviderRequest(provider: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/backend/viewer/identities/${provider}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'estatescope-web' },
  });
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  return { ok: false, error: body.error || body.message || '連携解除に失敗しました。' };
}

function IdentityList({
  identities,
  busyProvider,
  onUnlink,
}: Readonly<{
  identities: LinkedIdentity[];
  busyProvider: string | null;
  onUnlink: (provider: string) => void;
}>) {
  const canUnlink = identities.length > 1;
  if (identities.length === 0) {
    return (
      <p className="text-[13px] text-[#4d4d4d]">
        現在のセッションで認証済みです（連携プロバイダ情報は次回同期時に表示されます）。
      </p>
    );
  }
  return (
    <ul className="divide-y divide-[#d8d8d8] border border-[#949494] rounded-lg overflow-hidden">
      {identities.map((ident) => (
        <li
          key={`${ident.provider}:${ident.providerSub}`}
          className="px-4 py-3 bg-white flex items-center justify-between gap-3 flex-wrap"
        >
          <div>
            <p className="text-[14px] font-bold text-[#1a1a1a]">
              {providerLabel(ident.provider)}
            </p>
            <p className="text-[12px] text-[#4d4d4d] font-mono">
              {ident.email || `ID: ${ident.providerSub}`}
            </p>
          </div>
          {canUnlink && (
            <button
              type="button"
              disabled={busyProvider === ident.provider}
              onClick={() => onUnlink(ident.provider)}
              className="min-h-[44px] px-3.5 rounded-lg border border-[#ce0000] text-[#a90000] hover:bg-[#fdeeee] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Unlink className="w-4 h-4" />
              <span>連携解除</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function AccountLinkingBanners({
  notice,
  error,
}: Readonly<{ notice: string | null; error: string | null }>) {
  return (
    <>
      {notice && (
        <output className="block text-[13px] font-bold text-[#00428c] bg-[#f0f9ff] border border-[#00428c] rounded-lg px-3.5 py-2.5">
          {notice}
        </output>
      )}
      {error && (
        <p
          role="alert"
          className="text-[13px] font-bold text-[#a90000] bg-[#fdeeee] border border-[#ce0000] rounded-lg px-3.5 py-2.5"
        >
          ＊{error}
        </p>
      )}
    </>
  );
}

function SessionLogoutSection({
  accountLabel,
  onLogout,
}: Readonly<{
  accountLabel: string;
  onLogout: (allDevices: boolean) => void;
}>) {
  return (
    <div className="pt-4 border-t border-[#d8d8d8] space-y-2.5">
      <div className="text-[12px] text-[#4d4d4d]">
        <span>現在のログインアカウント: </span>
        <span className="font-mono font-bold text-[#1a1a1a] break-all">{accountLabel}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onLogout(false)}
          className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>ログアウト</span>
        </button>
        <button
          type="button"
          onClick={() => onLogout(true)}
          className="min-h-[44px] px-4 rounded-lg border border-[#ce0000] bg-white hover:bg-[#fdeeee] text-[13px] font-bold text-[#a90000] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>全端末からログアウト</span>
        </button>
      </div>
    </div>
  );
}

export default function AccountLinkingCard() {
  const { isGuest, currentUser, initialAuthConfig, handleLogout } = useInvestorApp();
  const [profile, setProfile] = useState<ViewerMeResponse | null>(null);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    const data = await fetchViewerMeSafe();
    if (data) setProfile(data);
  }, []);

  useEffect(() => {
    if (isGuest) return;
    const banner = readLineCallbackBanner();
    setNotice(banner.notice);
    setError(banner.error);
    void loadProfile();
  }, [isGuest, loadProfile]);

  if (isGuest) return null;

  const identities = profile?.identities || [];
  const hasLine = identities.some((item) => item.provider === 'line');
  const showLineLinkButton = initialAuthConfig.providers.line && !hasLine;
  const accountLabel =
    currentUser?.email || currentUser?.name || profile?.email || currentUser?.uid || 'ログイン中';

  const handleUnlink = async (provider: string) => {
    setBusyProvider(provider);
    setError(null);
    setNotice(null);
    const result = await unlinkProviderRequest(provider);
    setBusyProvider(null);
    if (!result.ok) {
      setError(result.error || '連携解除に失敗しました。');
      return;
    }
    setNotice(`${providerLabel(provider)} の連携を解除しました。`);
    await loadProfile();
  };

  return (
    <section className="es-card p-5 space-y-4 mt-6" aria-labelledby="account-linking-heading">
      <div className="space-y-1">
        <h2
          id="account-linking-heading"
          className="text-[16px] font-bold text-[#1a1a1a] flex items-center gap-2"
        >
          <Link2 className="w-5 h-5 text-[#00428c]" />
          <span>外部アカウント連携（Google / LINE）</span>
        </h2>
        <p className="text-[13px] text-[#4d4d4d] leading-relaxed">
          セキュリティのためメールアドレス一致による自動統合は行わず、ログイン済みアカウントから明示的に LINE アカウントを連携できます。
        </p>
      </div>

      <AccountLinkingBanners notice={notice} error={error} />

      <IdentityList
        identities={identities}
        busyProvider={busyProvider}
        onUnlink={(provider) => void handleUnlink(provider)}
      />

      {showLineLinkButton && (
        <div>
          <a
            href="/api/auth/line/start?mode=link&returnTo=/settings"
            className="min-h-[44px] px-4 rounded-lg bg-[#06C755] hover:bg-[#05b34c] text-[#111111] border border-[#047a34] text-[14px] font-bold inline-flex items-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>LINE アカウントを連携する</span>
          </a>
        </div>
      )}

      <SessionLogoutSection
        accountLabel={accountLabel}
        onLogout={(allDevices) => void handleLogout({ allDevices })}
      />
    </section>
  );
}
