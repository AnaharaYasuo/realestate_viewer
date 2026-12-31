'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, RefreshCw, Trash2, X } from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import { ACCOUNT_DELETE_CONFIRM_TEXT } from '@/lib/account-deletion';
import { signInWithGoogleFirebase } from '@/lib/firebase-client';
import { withBlockingLoad } from '@/lib/api/loadingTracker';

interface DeleteAccountApiResult {
  ok: boolean;
  code?: string;
  error?: string;
}

const USER_LOCAL_STORAGE_KEYS = [
  'estatescope_v2_profiles',
  'estatescope_v2_favorites',
  'estatescope_v2_triage',
  'estatescope_v2_notes',
  'estatescope_v2_briefs',
];

function clearLocalUserStorage(): void {
  if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
    return;
  }
  for (const key of USER_LOCAL_STORAGE_KEYS) {
    try {
      globalThis.localStorage.removeItem(key);
    } catch {
      // Ignore storage cleanup errors
    }
  }
}

async function requestAccountDeletion(
  confirmText: string,
  freshIdToken?: string | null
): Promise<DeleteAccountApiResult> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Requested-With': 'estatescope-web',
  };
  if (freshIdToken) {
    headers.Authorization = `Bearer ${freshIdToken}`;
  }
  const res = await fetch('/api/auth/account', {
    method: 'DELETE',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify({ confirmText }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    code?: string;
    error?: string;
  };
  if (res.ok && body.ok) {
    return { ok: true };
  }
  return {
    ok: false,
    code: body.code,
    error: body.error || '退会処理に失敗しました。時間をおいて再度お試しください。',
  };
}

function ReauthActionPanel({
  showGoogleReauth,
  showLineReauth,
  submitting,
  onGoogleReauth,
}: Readonly<{
  showGoogleReauth: boolean;
  showLineReauth: boolean;
  submitting: boolean;
  onGoogleReauth: () => void;
}>) {
  return (
    <div className="p-3.5 rounded-lg bg-[#fbf5e0] border border-[#927200] space-y-2.5">
      <p className="text-[13px] font-bold text-[#8b3200] leading-relaxed">
        安全のため直近 5 分以内の再認証が必要です。以下のボタンで再認証すると退会を続行できます。
      </p>
      <div className="flex flex-wrap gap-2">
        {showGoogleReauth && (
          <button
            type="button"
            disabled={submitting}
            onClick={onGoogleReauth}
            className="min-h-[44px] px-3.5 rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Google で再認証して退会する</span>
          </button>
        )}
        {showLineReauth && (
          <a
            href="/api/auth/line/start?mode=login&returnTo=/settings"
            className="min-h-[44px] px-3.5 rounded-lg bg-[#06C755] hover:bg-[#05b34c] text-[#111111] border border-[#047a34] text-[13px] font-bold inline-flex items-center gap-1.5"
          >
            <span>LINE で再ログインする</span>
          </a>
        )}
      </div>
    </div>
  );
}

interface DeletionDialogProps {
  open: boolean;
  confirmText: string;
  submitting: boolean;
  error: string | null;
  needsReauth: boolean;
  showGoogleReauth: boolean;
  showLineReauth: boolean;
  onConfirmTextChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
  onGoogleReauth: () => void;
}

function AccountDeletionDialog(props: Readonly<DeletionDialogProps>) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const inputId = useId();
  const isConfirmMatched = props.confirmText.trim() === ACCOUNT_DELETE_CONFIRM_TEXT;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (props.open && !dialog.open) {
      dialog.showModal();
    } else if (!props.open && dialog.open) {
      dialog.close();
    }
  }, [props.open]);

  const handleNativeClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    props.onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleNativeClose}
      className="m-auto w-[min(480px,calc(100vw-2rem))] rounded-xl border-2 border-[#ce0000] bg-white p-0 text-[#1a1a1a] shadow-none"
    >
      <div className="p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h1 id={titleId} className="text-[18px] font-bold text-[#a90000] leading-snug">
            アカウントを完全に削除しますか？
          </h1>
          <button
            type="button"
            onClick={props.onClose}
            disabled={props.submitting}
            aria-label="閉じる"
            className="es-target rounded-lg border border-[#949494] text-[#1a1a1a] hover:bg-[#f2f2f2] inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-lg bg-[#fdeeee] border border-[#ce0000] text-[13px] text-[#a90000] space-y-1 leading-relaxed">
          <p className="font-bold">以下のデータがすべて削除され、復元できません：</p>
          <ul className="list-disc pl-5 space-y-0.5">
            <li>マイ条件プリセット・保存済み検索条件</li>
            <li>物件トリアージ・メモ・外部アカウント連携情報</li>
            <li>Firebase Authentication のログインアカウント</li>
          </ul>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-[13px] font-bold text-[#1a1a1a]">
            確認のため「{ACCOUNT_DELETE_CONFIRM_TEXT}」と入力してください
          </label>
          <input
            id={inputId}
            type="text"
            value={props.confirmText}
            onChange={(e) => props.onConfirmTextChange(e.target.value)}
            placeholder={ACCOUNT_DELETE_CONFIRM_TEXT}
            autoComplete="off"
            className="w-full min-h-[44px] px-3 rounded-lg border border-[#4d4d4d] bg-white text-[14px] text-[#1a1a1a]"
          />
        </div>

        {props.error && (
          <p
            role="alert"
            className="text-[13px] font-bold text-[#a90000] bg-[#fdeeee] border border-[#ce0000] rounded-lg px-3.5 py-2.5"
          >
            ＊{props.error}
          </p>
        )}

        {props.needsReauth && (
          <ReauthActionPanel
            showGoogleReauth={props.showGoogleReauth}
            showLineReauth={props.showLineReauth}
            submitting={props.submitting}
            onGoogleReauth={props.onGoogleReauth}
          />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#d8d8d8]">
          <button
            type="button"
            autoFocus
            disabled={props.submitting}
            onClick={props.onClose}
            className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[14px] font-bold text-[#1a1a1a] cursor-pointer disabled:opacity-50"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={!isConfirmMatched || props.submitting}
            onClick={props.onSubmit}
            className="min-h-[44px] px-4 rounded-lg bg-[#a90000] hover:bg-[#8a0000] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" />
            <span>{props.submitting ? '削除中...' : '完全に退会する'}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

async function obtainFreshGoogleToken(
  firebaseConfig: Parameters<typeof signInWithGoogleFirebase>[0]
): Promise<{ token?: string; error?: string }> {
  try {
    const token = await signInWithGoogleFirebase(firebaseConfig);
    return { token: token || undefined };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Google の再認証に失敗しました。',
    };
  }
}

export default function AccountDeletionCard() {
  const router = useRouter();
  const { isGuest, currentUser, initialAuthConfig, handleLogout } = useInvestorApp();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  if (isGuest || !currentUser) return null;

  const isLineUser = currentUser.provider === 'line';
  const showGoogleReauth = initialAuthConfig.providers.google && !isLineUser;
  const showLineReauth = initialAuthConfig.providers.line && isLineUser;

  const openDialog = () => {
    setConfirmText('');
    setError(null);
    setNeedsReauth(false);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (!submitting) setDialogOpen(false);
  };

  const runDeletion = async (freshIdToken?: string | null) => {
    setSubmitting(true);
    setError(null);
    const result = await withBlockingLoad('退会・アカウント削除を実行中...', () =>
      requestAccountDeletion(confirmText, freshIdToken)
    );
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error ?? '退会処理に失敗しました。');
      setNeedsReauth(result.code === 'REAUTH_REQUIRED');
      return;
    }

    setDialogOpen(false);
    clearLocalUserStorage();
    await handleLogout();
    router.push('/triage');
  };

  const handleGoogleReauthAndDelete = async () => {
    setSubmitting(true);
    setError(null);
    const reauth = await obtainFreshGoogleToken(initialAuthConfig.firebase);
    if (reauth.error) {
      setSubmitting(false);
      setError(reauth.error);
      return;
    }
    if (!reauth.token) {
      setSubmitting(false);
      return;
    }
    await runDeletion(reauth.token);
  };

  return (
    <section
      className="es-card p-5 space-y-4 mt-6 border-[#ce0000]"
      aria-labelledby="account-deletion-heading"
    >
      <div className="space-y-1.5">
        <h2
          id="account-deletion-heading"
          className="text-[16px] font-bold text-[#a90000] flex items-center gap-2"
        >
          <AlertTriangle className="w-5 h-5 text-[#ce0000] shrink-0" />
          <span>アカウント退会・データ完全削除</span>
        </h2>
        <p className="text-[13px] text-[#4d4d4d] leading-relaxed">
          退会すると、保存済みのマイ条件プリセット・お気に入り・トリアージ履歴・メモ・外部アカウント連携情報および
          Firebase 認証アカウントがすべて削除されます。この操作は取り消せません。
        </p>
      </div>

      <div>
        <button
          type="button"
          onClick={openDialog}
          className="min-h-[44px] px-4 rounded-lg border border-[#ce0000] bg-white hover:bg-[#fdeeee] text-[#a90000] text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          <span>アカウントを退会する</span>
        </button>
      </div>

      <AccountDeletionDialog
        open={dialogOpen}
        confirmText={confirmText}
        submitting={submitting}
        error={error}
        needsReauth={needsReauth}
        showGoogleReauth={showGoogleReauth}
        showLineReauth={showLineReauth}
        onConfirmTextChange={setConfirmText}
        onClose={closeDialog}
        onSubmit={() => void runDeletion()}
        onGoogleReauth={() => void handleGoogleReauthAndDelete()}
      />
    </section>
  );
}
