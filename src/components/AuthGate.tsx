'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import type { UserSession } from '@/types/realestate';

export interface AuthConfig {
  iapEnabled: boolean;
  iapAudienceConfigured: boolean;
  googleOAuthConfigured: boolean;
  googleClientId: string;
  previewLoginEnabled: boolean;
  upstreamApiConfigured: boolean;
}

interface AuthGateProps {
  initialConfig?: AuthConfig;
  initialError?: string | null;
  onAuthenticated: (token: string, user: UserSession) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, string | number>
          ) => void;
        };
      };
    };
  }
}

export default function AuthGate({ initialConfig, initialError, onAuthenticated }: AuthGateProps) {
  const [config, setConfig] = useState<AuthConfig | null>(initialConfig ?? null);
  const [emailInput, setEmailInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError ?? null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialConfig) return;
    let active = true;
    fetch('/api/auth/config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data: AuthConfig) => {
        if (active) setConfig(data);
      })
      .catch(() => {
        if (active) {
          setConfig({
            iapEnabled: false,
            iapAudienceConfigured: false,
            googleOAuthConfigured: false,
            googleClientId: '',
            previewLoginEnabled: false,
            upstreamApiConfigured: false,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [initialConfig]);

  useEffect(() => {
    if (!config?.googleOAuthConfigured || !config.googleClientId || !googleBtnRef.current) {
      return;
    }

    const scriptId = 'google-gsi-client';
    const initGsi = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: config.googleClientId,
        callback: async (response) => {
          if (!response.credential) {
            setErrorMsg('Google 認証トークンを取得できませんでした。');
            return;
          }
          setSubmitting(true);
          setErrorMsg(null);
          try {
            const res = await fetch('/api/auth/google', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken: response.credential }),
            });
            const data = await res.json();
            if (!res.ok) {
              setErrorMsg(data.error || 'アクセスが許可されていません。');
              return;
            }
            onAuthenticated(data.token, data.user);
          } catch {
            setErrorMsg('認証サーバーとの通信に失敗しました。');
          } finally {
            setSubmitting(false);
          }
        },
      });

      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 340,
        text: 'signin_with',
        locale: 'ja',
      });
    };

    const existing = document.getElementById(scriptId);
    if (existing) {
      initGsi();
      return;
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.head.appendChild(script);
  }, [config, onAuthenticated]);

  async function handlePreviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/preview-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || '許可されたGoogleアカウントではありません。');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setErrorMsg('認証エンドポイントとの通信に失敗しました。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            EstateScope
          </span>
          <span className="text-xs text-slate-500 whitespace-nowrap truncate">
            AnaharaYasuo/realestate_crawler · 閲覧制限コンソール
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <section className="lg:col-span-6 flex flex-col justify-center space-y-6 pr-0 lg:pr-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#0F4C81] tracking-wide">
                許可Googleアカウント限定アクセス
              </p>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                Cloud SQL 物件データと機械学習・DCF投資評価を一元閲覧
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                既存の VPC 内 Cloud SQL（MySQL 8.4）および{' '}
                <span className="font-mono text-xs text-slate-800">realestate-api</span>{' '}
                と連携し、各社クローラーが収集した物件情報と{' '}
                <span className="font-mono text-xs text-slate-800">PropertyEvaluation</span>{' '}
                の算出指標を横断的に検証できます。
              </p>
            </div>

            <div className="border-t border-slate-200 pt-5 space-y-3 text-sm text-slate-600">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#0F4C81] mt-0.5 shrink-0" />
                <span>
                  全 API ルートでサーバー側認証と許可メールアドレス照合を強制し、未許可アカウントにはデータを返却しません。
                </span>
              </div>
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-[#0F4C81] mt-0.5 shrink-0" />
                <span>
                  認証トークンはメモリ上でのみ保持し、API キーや接続先シークレットはサーバー側環境変数に隔離します。
                </span>
              </div>
            </div>
          </section>

          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-8 flex flex-col justify-between">
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Google アカウントでログイン
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  許可リスト（ALLOWED_GOOGLE_EMAILS）に登録されたアカウントのみ閲覧可能です。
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

              {config === null ? (
                <div className="h-24 flex items-center justify-center text-xs text-slate-500">
                  認証設定を確認しています...
                </div>
              ) : config.googleOAuthConfigured ? (
                <div className="space-y-4">
                  <div ref={googleBtnRef} className="min-h-[44px] flex items-center" />
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Google Identity Services により発行された ID トークンを Next.js
                    サーバー側で検証します。
                  </p>
                </div>
              ) : !config.previewLoginEnabled ? (
                <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-700 leading-relaxed">
                  <p className="font-semibold text-slate-900">
                    Cloud Run IAP（Google 認証）経由でのみアクセス可能です
                  </p>
                  <p>
                    本番環境では簡易ログインを完全に無効化しています。GCP 側で許可（
                    <span className="font-mono">roles/iap.httpsResourceAccessor</span>
                    ）された Google アカウントで IAP の URL からアクセスしてください。
                  </p>
                </div>
              ) : (
                <form onSubmit={handlePreviewSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="google-email-input"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Google メールアドレス（開発プレビュー検証用）
                    </label>
                    <input
                      id="google-email-input"
                      type="email"
                      required
                      autoComplete="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="許可された Google メールアドレスを入力"
                      className="w-full h-11 px-3.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/20 focus:border-[#0F4C81]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 px-4 bg-[#0F4C81] hover:bg-[#0c3d68] disabled:opacity-60 text-white text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <span>{submitting ? 'アカウント検証中...' : '許可リストを検証してログイン'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="pt-3 border-t border-slate-100 space-y-1.5">
                    <p className="text-xs text-slate-500 leading-relaxed">
                      このフォームは開発プレビュー専用です。本番 Cloud Run（
                      <span className="font-mono">NODE_ENV=production</span> / IAP
                      有効時）では自動的に完全無効化され、Google IAP の署名付き JWT（
                      <span className="font-mono">IAP_AUDIENCE</span> 照合必須）のみで認証します。
                    </p>
                  </div>
                </form>
              )}
            </div>

            <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>データソース</span>
              <span className="font-mono text-slate-700">
                {config?.upstreamApiConfigured ? 'realestate-api (接続済)' : 'スキーマ準拠プレビュー'}
              </span>
            </div>
          </section>
        </div>
      </main>

      <footer className="w-full border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between text-xs text-slate-500">
          <span>EstateScope · Next.js App Router</span>
          <span>Cloud SQL MySQL 8.4 / realestate-api 対応</span>
        </div>
      </footer>
    </div>
  );
}
