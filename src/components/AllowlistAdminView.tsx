'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { AllowlistEntry, UserSession } from '@/types/realestate';
import { formatDateShort } from '@/lib/formatters';
import { withBlockingLoad } from '@/lib/api/loadingTracker';

interface AllowlistAdminViewProps {
  sessionToken: string;
  currentUser: UserSession;
}

export default function AllowlistAdminView({
  sessionToken,
  currentUser,
}: AllowlistAdminViewProps) {
  const [entries, setEntries] = useState<AllowlistEntry[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [managedBy, setManagedBy] = useState<'gcp_iap' | 'preview_memory'>('preview_memory');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<'viewer' | 'admin'>('viewer');
  const [newNote, setNewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadAllowlist = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await withBlockingLoad('許可リストを読み込み中...', async () => {
        const res = await fetch('/api/admin/allowlist', {
          headers: { Authorization: `Bearer ${sessionToken}` },
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || '許可リストの取得に失敗しました。');
          return;
        }
        setEntries(data.entries || []);
        setCanManage(Boolean(data.canManage));
        setManagedBy(data.managedBy === 'gcp_iap' ? 'gcp_iap' : 'preview_memory');
      });
    } catch {
      setError('サーバーとの通信に失敗しました。');
    } finally {
      setLoading(false);
    }
  }, [sessionToken]);

  useEffect(() => {
    loadAllowlist();
  }, [loadAllowlist]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setStatusMessage(null);
    try {
      await withBlockingLoad('許可アカウントを登録中...', async () => {
        const res = await fetch('/api/admin/allowlist', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({ email: newEmail.trim(), role: newRole, note: newNote.trim() }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'アカウントの追加に失敗しました。');
          return;
        }
        setEntries(data.entries || []);
        setNewEmail('');
        setNewNote('');
        setStatusMessage(`${data.entry.email} を許可リストへ登録しました。`);
      });
    } catch {
      setError('追加リクエストの送信に失敗しました。');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(email: string) {
    setError(null);
    setStatusMessage(null);
    try {
      await withBlockingLoad('許可アカウントを削除中...', async () => {
        const res = await fetch(`/api/admin/allowlist?email=${encodeURIComponent(email)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${sessionToken}` },
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'アカウントの削除に失敗しました。');
          return;
        }
        setEntries(data.entries || []);
        setStatusMessage(`${email} を許可リストから削除しました（既存セッションも即時失効）。`);
      });
    } catch {
      setError('削除リクエストの送信に失敗しました。');
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <section className="bg-white border border-slate-200 rounded-md p-6 space-y-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#0F4C81] mt-0.5 shrink-0" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Google アカウント閲覧制限ポリシー
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              すべての物件データ取得 API（<span className="font-mono">/api/properties</span>）と管理 API
              は、リクエストごとにサーバー側で署名トークンと許可メールアドレス一覧を照合します。許可リストから削除されたアカウントは、有効期限内であっても次の API 呼び出しで即座に遮断されます。
            </p>
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
          <span>
            ログイン中: <strong className="font-mono text-slate-900">{currentUser.email}</strong>
          </span>
          <span>権限: {currentUser.role === 'admin' ? '管理者' : '閲覧者'}</span>
          <span>
            認証方式:{' '}
            {currentUser.authMode === 'iap'
              ? 'Google Cloud IAP（自動検証）'
              : currentUser.authMode === 'google_id_token'
              ? 'Google ID トークン検証'
              : 'プレビュー検証（本番は Cloud Run IAP 自動認証）'}
          </span>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-md px-4 py-3 text-xs text-red-800"
        >
          {error}
        </div>
      )}
      {statusMessage && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-md px-4 py-3 text-xs text-emerald-800">
          {statusMessage}
        </div>
      )}

      {managedBy === 'gcp_iap' ? (
        <section className="bg-slate-50 border border-slate-200 rounded-md p-5 space-y-1.5 text-xs text-slate-700 leading-relaxed">
          <p className="font-semibold text-slate-900">
            GCP Cloud Run IAP（IAM）一元管理モード（読み取り専用）
          </p>
          <p>
            本番 IAP 稼働中は、閲覧アカウントの追加・削除を GCP 側の IAM（
            <span className="font-mono">roles/iap.httpsResourceAccessor</span>）および Terraform の{' '}
            <span className="font-mono">allowed_google_emails</span>{' '}
            で一元管理します。アプリ側は二重チェック専用のため画面上からの変更は無効化されています。
          </p>
        </section>
      ) : (
        canManage && (
          <section className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">許可 Google アカウントを追加</h3>
            <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-5">
                <label htmlFor="allowlist-email" className="sr-only">
                  Google メールアドレス
                </label>
                <input
                  id="allowlist-email"
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="member@gmail.com"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="allowlist-role" className="sr-only">
                  ロール
                </label>
                <select
                  id="allowlist-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'viewer' | 'admin')}
                  className="w-full h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                >
                  <option value="viewer">閲覧者</option>
                  <option value="admin">管理者</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="allowlist-note" className="sr-only">
                  メモ
                </label>
                <input
                  id="allowlist-note"
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="備考（任意）"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10 px-4 bg-[#0F4C81] hover:bg-[#0c3d68] disabled:opacity-60 text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>追加</span>
                </button>
              </div>
            </form>
          </section>
        )
      )}

      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-slate-900">
            登録済み許可アカウント（{entries.length}件）
          </h3>
          <span className="text-xs text-slate-500">
            {managedBy === 'gcp_iap'
              ? 'GCP IAM + ALLOWED_GOOGLE_EMAILS から自動同期（読み取り専用）'
              : '本番時は GCP IAM + ALLOWED_GOOGLE_EMAILS で一元管理'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-5 font-semibold">Google メールアドレス</th>
                <th className="py-2.5 px-4 font-semibold">権限</th>
                <th className="py-2.5 px-4 font-semibold">備考</th>
                <th className="py-2.5 px-4 font-semibold">登録日</th>
                {canManage && <th className="py-2.5 px-5 text-right font-semibold">操作</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    読み込み中...
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.email}>
                    <td className="py-3 px-5 font-mono text-slate-900">{entry.email}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {entry.role === 'admin' ? '管理者' : '閲覧者'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{entry.note}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                      {formatDateShort(entry.addedAt)}
                    </td>
                    {canManage && (
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemove(entry.email)}
                          className="text-slate-500 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>削除</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
