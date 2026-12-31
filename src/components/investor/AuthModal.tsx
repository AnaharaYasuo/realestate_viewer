'use client';

import { useState } from 'react';
import { LogIn, LogOut, MessageCircle, ShieldCheck, X } from 'lucide-react';
import type { UserSession } from '@/types/realestate';
import type { PublicAuthConfig } from '@/lib/auth-session';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import { loginWithGoogleAndCreateSession } from '@/lib/firebase-client';
import { withBlockingLoad } from '@/lib/api/loadingTracker';

interface AuthModalProps {
  open: boolean;
  reason: string | null;
  iapError?: string | null;
  initialConfig: PublicAuthConfig;
  onClose: () => void;
  onAuthenticated: (user: UserSession) => void;
}

function ModalSignInAction({
  configured,
  lineEnabled,
  submitting,
  onLogin,
}: Readonly<{
  configured: boolean;
  lineEnabled: boolean;
  submitting: boolean;
  onLogin: () => void;
}>) {
  if (!configured) {
    return (
      <div className="p-3.5 rounded-lg bg-[#fdeeee] border border-[#ce0000] text-[13px] text-[#a90000] leading-relaxed">
        ＊Firebase Authentication の公開設定（FIREBASE_API_KEY / FIREBASE_PROJECT_ID）が未設定です。管理者へ確認してください。
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      <button
        type="button"
        disabled={submitting}
        onClick={onLogin}
        className="w-full min-h-[48px] px-4 rounded-lg bg-[#00428c] hover:bg-[#00316a] active:bg-[#00234b] text-white text-[15px] font-bold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
      >
        <LogIn className="w-5 h-5 shrink-0" />
        <span>{submitting ? '認証中...' : 'Google アカウントでログイン'}</span>
      </button>

      {lineEnabled && (
        <a
          href="/api/auth/line/start?mode=login&returnTo=/triage"
          className="w-full min-h-[48px] px-4 rounded-lg bg-[#06C755] hover:bg-[#05b34c] active:bg-[#049c42] text-[#111111] border border-[#047a34] text-[15px] font-bold inline-flex items-center justify-center gap-2.5 transition-colors"
        >
          <MessageCircle className="w-5 h-5 shrink-0" />
          <span>LINE アカウントでログイン</span>
        </a>
      )}
    </div>
  );
}

function ModalSignedInSection({
  user,
  disabled,
  onLogout,
}: Readonly<{
  user: UserSession;
  disabled: boolean;
  onLogout: (allDevices: boolean) => void;
}>) {
  const accountLabel = user.email || user.name || user.uid;
  return (
    <div className="p-3.5 rounded-lg bg-[#f8f9fa] border border-[#949494] space-y-2.5">
      <div className="text-[12px] text-[#4d4d4d]">
        <span>現在のログインアカウント: </span>
        <span className="font-mono font-bold text-[#1a1a1a] break-all">{accountLabel}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onLogout(false)}
          className="flex-1 min-h-[44px] px-3.5 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>ログアウト</span>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onLogout(true)}
          className="flex-1 min-h-[44px] px-3.5 rounded-lg border border-[#ce0000] bg-white hover:bg-[#fdeeee] text-[13px] font-bold text-[#a90000] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>全端末からログアウト</span>
        </button>
      </div>
    </div>
  );
}

export default function AuthModal({
  open,
  reason,
  iapError,
  initialConfig,
  onClose,
  onAuthenticated,
}: Readonly<AuthModalProps>) {
  const { currentUser, handleLogout } = useInvestorApp();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const displayError = error || (iapError ? `＊${iapError}` : null);
  const subtitle =
    reason ||
    '外部アカウントでログインすると、マイ条件・お気に入りを端末間で同期できます。オーナー権限アカウントでは全実戦ツールが開放されます。';

  const handleGoogleLogin = async () => {
    setSubmitting(true);
    setError(null);
    const result = await withBlockingLoad('Google アカウントで認証中...', () =>
      loginWithGoogleAndCreateSession<UserSession>(initialConfig.firebase)
    );
    setSubmitting(false);
    if (result.user) {
      onAuthenticated(result.user);
    } else if (result.error) {
      setError(`＊${result.error}`);
    }
  };

  const handleModalLogout = async (allDevices: boolean) => {
    setSubmitting(true);
    setError(null);
    await handleLogout({ allDevices });
    setSubmitting(false);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[460px] bg-white border-2 border-[#4d4d4d] rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="auth-modal-title" className="text-[20px] font-bold text-[#1a1a1a] leading-snug">
              {currentUser ? 'アカウント切替・ログアウト' : 'EstateScope ログイン'}
            </h2>
            <p className="text-[14px] text-[#4d4d4d] mt-1 leading-relaxed">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="es-target rounded-lg border border-[#949494] text-[#1a1a1a] hover:bg-[#f2f2f2] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 pt-2 border-t border-[#949494]">
          {currentUser && (
            <ModalSignedInSection
              user={currentUser}
              disabled={submitting}
              onLogout={(allDevices) => void handleModalLogout(allDevices)}
            />
          )}

          <ModalSignInAction
            configured={initialConfig.firebaseConfigured}
            lineEnabled={initialConfig.providers.line}
            submitting={submitting}
            onLogin={() => void handleGoogleLogin()}
          />

          <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494] text-[12px] text-[#4d4d4d] flex items-start gap-2 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[#00428c] mt-0.5 shrink-0" />
            <span>
              パスワードは一切保存せず、Google / LINE の外部アカウントと Firebase Authentication の HttpOnly セッション Cookie により安全に認証を維持します。
            </span>
          </div>

          {displayError && (
            <p
              role="alert"
              className="text-[14px] font-bold text-[#a90000] bg-[#fdeeee] border border-[#ce0000] rounded-lg px-3 py-2"
            >
              {displayError}
            </p>
          )}

          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[14px] font-bold text-[#1a1a1a] cursor-pointer"
            >
              {currentUser ? '閉じる' : 'ゲストのまま閲覧'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
