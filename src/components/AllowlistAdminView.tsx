'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { AllowlistEntry, UserSession } from '@/types/realestate';
import { formatDateShort } from '@/lib/formatters';
import { withBlockingLoad } from '@/lib/api/loadingTracker';

interface AllowlistAdminViewProps {
  currentUser: UserSession;
}

async function fetchAllowlistEntries(): Promise<{ entries?: AllowlistEntry[]; error?: string }> {
  const res = await fetch('/api/admin/allowlist', {
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'estatescope-web' },
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    entries?: AllowlistEntry[];
    error?: string;
  };
  if (!res.ok) {
    return { error: data.error || 'アカウント一覧の取得に失敗しました。' };
  }
  return { entries: data.entries || [] };
}

function AllowlistTableRows({
  loading,
  entries,
}: Readonly<{
  loading: boolean;
  entries: AllowlistEntry[];
}>) {
  if (loading) {
    return (
      <tr>
        <td colSpan={4} className="px-3.5 py-6 text-center text-[#4d4d4d]">
          読み込み中...
        </td>
      </tr>
    );
  }
  if (entries.length === 0) {
    return (
      <tr>
        <td colSpan={4} className="px-3.5 py-6 text-center text-[#4d4d4d]">
          登録アカウントが見つかりませんでした。
        </td>
      </tr>
    );
  }
  return (
    <>
      {entries.map((entry) => {
        const isOwner = entry.role === 'admin';
        const badgeClass = isOwner
          ? 'bg-[#f1eafa] border-[#6f23d0] text-[#5109ad]'
          : 'bg-[#f0f9ff] border-[#00428c] text-[#00428c]';
        return (
          <tr key={entry.email} className="bg-white">
            <td className="px-3.5 py-2.5 font-mono text-[12px] text-[#1a1a1a]">{entry.email}</td>
            <td className="px-3.5 py-2.5">
              <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${badgeClass}`}>
                {isOwner ? 'OWNER' : 'MEMBER'}
              </span>
            </td>
            <td className="px-3.5 py-2.5 text-[#4d4d4d]">{entry.note}</td>
            <td className="px-3.5 py-2.5 text-[#4d4d4d] tabular-nums">
              {formatDateShort(entry.addedAt)}
            </td>
          </tr>
        );
      })}
    </>
  );
}

export default function AllowlistAdminView({ currentUser }: Readonly<AllowlistAdminViewProps>) {
  const [entries, setEntries] = useState<AllowlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await withBlockingLoad(
        'Firebase 認証アカウント一覧を読み込み中...',
        fetchAllowlistEntries
      );
      if (result.error) {
        setError(result.error);
      } else {
        setEntries(result.entries || []);
      }
    } catch {
      setError('サーバーとの通信に失敗しました。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  return (
    <div className="space-y-4">
      <section className="es-card p-5 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="space-y-1">
            <h2 className="text-[16px] font-bold text-[#1a1a1a] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#00428c]" />
              <span>Firebase Authentication アカウント・ロール管理</span>
            </h2>
            <p className="text-[13px] text-[#4d4d4d] leading-relaxed">
              インメモリ許可リストは廃止され、認証は Firebase Authentication（外部アカウント専用・HttpOnly Session Cookie）、ロール（owner / member）は Firebase Custom Claims で一元管理しています。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] cursor-pointer"
          >
            再読み込み
          </button>
        </div>

        <div className="p-3.5 rounded-lg bg-[#f0f9ff] border border-[#00428c] text-[13px] text-[#1a1a1a] space-y-1">
          <p className="font-bold text-[#00428c]">オーナー権限の付与・変更手順</p>
          <p className="text-[#4d4d4d] font-mono text-[12px] break-all">
            node scripts/set-owner-claim.mjs --uid &lt;FIREBASE_UID&gt; --role owner|member
          </p>
          <p className="text-[12px] text-[#4d4d4d]">
            現在ログイン中: {currentUser.email || currentUser.uid}（UID: {currentUser.uid}）
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="text-[13px] font-bold text-[#a90000] bg-[#fdeeee] border border-[#ce0000] rounded-lg px-3 py-2"
          >
            ＊{error}
          </p>
        )}

        <div className="overflow-x-auto border border-[#949494] rounded-lg">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-[#f2f2f2] border-b border-[#949494] text-[#1a1a1a]">
              <tr>
                <th className="px-3.5 py-2.5 font-bold">アカウント</th>
                <th className="px-3.5 py-2.5 font-bold">ロール</th>
                <th className="px-3.5 py-2.5 font-bold">詳細</th>
                <th className="px-3.5 py-2.5 font-bold">作成日</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d8d8d8]">
              <AllowlistTableRows loading={loading} entries={entries} />
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
