'use client';

import { useState, type FormEvent } from 'react';
import { ShieldCheck, UserCheck, X } from 'lucide-react';
import type { UserSession } from '@/types/realestate';
import type { AuthConfig } from '@/components/AuthGate';

interface AuthModalProps {
  open: boolean;
  reason: string | null;
  initialConfig: AuthConfig;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserSession) => void;
}

export default function AuthModal({
  open,
  reason,
  initialConfig,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const submitPreviewLogin = async (payload: { email?: string; previewRole?: 'owner' | 'member' }) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/preview-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: UserSession;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(`＊${data.error || '認証に失敗しました。'}`);
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('＊認証サーバーとの通信に失敗しました。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setError('＊有効なメールアドレスを入力してください。');
      return;
    }
    void submitPreviewLogin({ email: trimmed });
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
              EstateScope ログイン / ロール切替
            </h2>
            <p className="text-[14px] text-[#4d4d4d] mt-1 leading-relaxed">
              {reason || '会員ログインでマイ条件・お気に入りを保存。オーナー権限で全実戦ツールを開放します。'}
            </p>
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

        {/* Role Quick-Switch Cards in Preview Mode */}
        {initialConfig.previewLoginEnabled && (
          <div className="space-y-2.5">
            <div className="text-[14px] font-bold text-[#1a1a1a]">
              ロールを選んでログイン（プレビュー検証）
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitPreviewLogin({ previewRole: 'member' })}
                className="min-h-[64px] p-3 rounded-lg border-2 border-[#00428c] bg-[#f0f9ff] hover:bg-[#dcf0ff] text-left transition-colors cursor-pointer disabled:opacity-50"
              >
                <div className="flex items-center gap-1.5 text-[14px] font-bold text-[#00428c]">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>一般会員（Member）</span>
                </div>
                <p className="text-[12px] text-[#4d4d4d] mt-1 leading-snug">
                  マイ条件保存・お気に入り同期のみ
                </p>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitPreviewLogin({ previewRole: 'owner' })}
                className="min-h-[64px] p-3 rounded-lg border-2 border-[#5109ad] bg-[#f1eafa] hover:bg-[#e5d8f7] text-left transition-colors cursor-pointer disabled:opacity-50"
              >
                <div className="flex items-center gap-1.5 text-[14px] font-bold text-[#5109ad]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>オーナー（Owner）</span>
                </div>
                <p className="text-[12px] text-[#4d4d4d] mt-1 leading-snug">
                  3択仕分け・税務CF・比較決裁・管理
                </p>
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 pt-2 border-t border-[#949494]">
          <label className="block space-y-1.5">
            <span className="text-[14px] font-bold text-[#1a1a1a] flex items-center gap-1.5">
              <span>Google アカウント（メールアドレス）</span>
              <span className="text-[12px] font-bold text-[#a90000]">※必須</span>
            </span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#4d4d4d] bg-white text-[16px] text-[#1a1a1a]"
            />
          </label>

          {error && (
            <p role="alert" className="text-[14px] font-bold text-[#a90000] bg-[#fdeeee] border border-[#ce0000] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[14px] font-bold text-[#1a1a1a] cursor-pointer"
            >
              ゲストのまま閲覧
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 rounded-lg bg-[#00428c] hover:bg-[#00316a] active:bg-[#00234b] text-white text-[14px] font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? '認証中...' : 'ログインする'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
