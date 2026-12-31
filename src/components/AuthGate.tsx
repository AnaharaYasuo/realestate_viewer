'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Lock, LogIn, MessageCircle, ShieldCheck } from 'lucide-react';
import type { UserSession } from '@/types/realestate';
import type { PublicAuthConfig } from '@/lib/auth-session';
import { loginWithGoogleAndCreateSession } from '@/lib/firebase-client';

export type AuthConfig = PublicAuthConfig;

interface AuthGateProps {
  initialConfig?: PublicAuthConfig;
  initialError?: string | null;
  onAuthenticated: (user: UserSession) => void;
}

const EMPTY_AUTH_CONFIG: PublicAuthConfig = {
  firebaseConfigured: false,
  firebase: { apiKey: '', authDomain: '', projectId: '', appId: '' },
  providers: { google: false, line: false, apple: false },
  upstreamApiConfigured: false,
  accessMode: 'public',
};

async function fetchPublicAuthConfigSafe(): Promise<PublicAuthConfig> {
  try {
    const res = await fetch('/api/auth/config', { cache: 'no-store' });
    return (await res.json()) as PublicAuthConfig;
  } catch {
    return EMPTY_AUTH_CONFIG;
  }
}

function AuthGateAction({
  config,
  submitting,
  onSignIn,
}: Readonly<{
  config: PublicAuthConfig | null;
  submitting: boolean;
  onSignIn: () => void;
}>) {
  if (config === null) {
    return (
      <div className="h-24 flex items-center justify-center text-xs text-slate-500">
        認証設定を確認しています...
      </div>
    );
  }
  if (!config.firebaseConfigured) {
    return (
      <div className="p-4 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
        Firebase Authentication の設定（FIREBASE_API_KEY / FIREBASE_PROJECT_ID）が未構成です。
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      <button
        type="button"
        disabled={submitting}
        onClick={onSignIn}
        className="w-full h-11 px-4 bg-[#0F4C81] hover:bg-[#0c3d68] disabled:opacity-60 text-white text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
      >
        <LogIn className="w-4 h-4" />
        <span>{submitting ? '認証中...' : 'Google アカウントでログイン'}</span>
      </button>

      {config.providers.line && (
        <a
          href="/api/auth/line/start?mode=login&returnTo=/triage"
          className="w-full h-11 px-4 bg-[#06C755] hover:bg-[#05b34c] text-[#111111] border border-[#047a34] text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <MessageCircle className="w-4 h-4" />
          <span>LINE アカウントでログイン</span>
        </a>
      )}
    </div>
  );
}

export default function AuthGate({
  initialConfig,
  initialError,
  onAuthenticated,
}: Readonly<AuthGateProps>) {
  const [config, setConfig] = useState<PublicAuthConfig | null>(initialConfig ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError ?? null);

  useEffect(() => {
    if (initialError) {
      setErrorMsg(initialError);
    }
  }, [initialError]);

  useEffect(() => {
    if (initialConfig) return;
    let active = true;
    void fetchPublicAuthConfigSafe().then((data) => {
      if (active) setConfig(data);
    });
    return () => {
      active = false;
    };
  }, [initialConfig]);

  async function handleGoogleSignIn() {
    if (!config?.firebaseConfigured) return;
    setSubmitting(true);
    setErrorMsg(null);
    const result = await loginWithGoogleAndCreateSession<UserSession>(config.firebase);
    setSubmitting(false);
    if (result.user) {
      onAuthenticated(result.user);
    } else if (result.error) {
      setErrorMsg(result.error);
    }
  }

  const isOwnerOnly = config?.accessMode === 'owner_only';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            EstateScope
          </span>
          <span className="text-xs text-slate-500 whitespace-nowrap truncate">
            {isOwnerOnly
              ? '限定アクセスモード（オーナー専用） · Firebase Auth'
              : 'AnaharaYasuo/realestate_crawler · Firebase Auth コンソール'}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <section className="lg:col-span-6 flex flex-col justify-center space-y-6 pr-0 lg:pr-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#0F4C81] tracking-wide">
                {isOwnerOnly
                  ? '限定アクセスモード（オーナー専用）'
                  : 'Firebase Authentication（外部アカウント専用）'}
              </p>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                Cloud SQL 物件データと機械学習・DCF投資評価を一元閲覧
              </h1>
            </div>

            <div className="border-t border-slate-200 pt-5 space-y-3 text-sm text-slate-600">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#0F4C81] mt-0.5 shrink-0" />
                <span>
                  Firebase Authentication の HttpOnly Session Cookie を全 API ルートで検証します。
                </span>
              </div>
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-[#0F4C81] mt-0.5 shrink-0" />
                <span>
                  パスワードは一切保持せず、ロール権限は Firebase Custom Claims で一元管理します。
                </span>
              </div>
            </div>
          </section>

          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-8 flex flex-col justify-between">
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {isOwnerOnly ? 'オーナーアカウントでログイン' : '外部アカウントでログイン'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {isOwnerOnly
                    ? '現在は限定公開モードです。権限のある Google または連携済み LINE アカウントでログインしてください。'
                    : 'Google または LINE アカウントで認証します。'}
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <AuthGateAction
                config={config}
                submitting={submitting}
                onSignIn={() => void handleGoogleSignIn()}
              />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
