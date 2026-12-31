'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { PublicAuthConfig } from '@/lib/auth-session';
import { signInWithCustomTokenAndCreateSession } from '@/lib/firebase-client';

function getSafeReturnTo(): string {
  if (typeof globalThis === 'undefined' || !('location' in globalThis)) return '/triage';
  const raw = new URLSearchParams(globalThis.location.search).get('returnTo') || '/triage';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('://')) return '/triage';
  return raw;
}

async function completeLineSignIn(): Promise<{ ok: boolean; error?: string }> {
  const cfgRes = await fetch('/api/auth/config', { cache: 'no-store' });
  const cfg = (await cfgRes.json().catch(() => null)) as PublicAuthConfig | null;
  if (!cfg?.firebaseConfigured) {
    return { ok: false, error: 'Firebase 公開設定の読み込みに失敗しました。' };
  }

  const exchangeRes = await fetch('/api/auth/line/exchange', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'estatescope-web',
    },
  });
  const exchangeData = (await exchangeRes.json().catch(() => ({}))) as {
    customToken?: string;
    error?: string;
  };
  if (!exchangeRes.ok || !exchangeData.customToken) {
    return {
      ok: false,
      error: exchangeData.error || 'LINE 認証トークンの取得に失敗しました。再度お試しください。',
    };
  }

  const result = await signInWithCustomTokenAndCreateSession(cfg.firebase, exchangeData.customToken);
  if (result.error) {
    return { ok: false, error: result.error };
  }
  return { ok: true };
}

export default function LineCompletePage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const target = getSafeReturnTo();
    void completeLineSignIn().then((res) => {
      if (!active) return;
      if (res.ok) {
        router.replace(target);
      } else {
        setError(res.error || 'LINE ログインの完了に失敗しました。');
      }
    });
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="min-h-screen bg-[#f2f2f2] flex items-center justify-center p-6">
      <div className="w-full max-w-[440px] bg-white border-2 border-[#4d4d4d] rounded-xl p-6 space-y-4 text-center">
        <h1 className="text-[18px] font-bold text-[#1a1a1a]">LINE ログインを完了しています</h1>
        {error ? (
          <>
            <p
              role="alert"
              className="text-[14px] font-bold text-[#a90000] bg-[#fdeeee] border border-[#ce0000] rounded-lg px-3 py-2 text-left"
            >
              ＊{error}
            </p>
            <Link
              href="/triage"
              className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-lg bg-[#00428c] text-white text-[14px] font-bold"
            >
              トップへ戻る
            </Link>
          </>
        ) : (
          <p className="text-[14px] text-[#4d4d4d]">
            Firebase セッションを確立しています。数秒お待ちください...
          </p>
        )}
      </div>
    </main>
  );
}
