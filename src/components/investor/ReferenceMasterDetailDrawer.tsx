'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Database,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';

export interface ReferenceMasterSummary {
  key: string;
  label: string;
  category: string;
  table: string;
  record_count: number | null;
  last_synced_at: string | null;
  schedule: string;
  usage: string;
}

interface MasterColumnDef {
  key: string;
  label: string;
  align: 'left' | 'right';
  format: 'text' | 'int' | 'float' | 'pct' | 'yen' | 'datetime' | 'bool';
}

interface ReferenceMasterDetailResponse {
  master: {
    key: string;
    label: string;
    category: string;
    table: string;
    schedule: string;
    usage: string;
    last_synced_at: string | null;
  };
  columns: MasterColumnDef[];
  search_hint: string;
  total_count: number;
  filtered_count: number;
  limit: number;
  offset: number;
  q: string;
  rows: Array<Record<string, unknown>>;
}

interface ReferenceMasterDetailDrawerProps {
  master: ReferenceMasterSummary | null;
  onClose: () => void;
}

function formatSyncDate(iso: string | null): string {
  if (!iso) return '未記録';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function toSafePrimitiveString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function formatNumericCell(n: number, fmt: 'yen' | 'int' | 'float' | 'pct'): string {
  if (fmt === 'yen') return `${Math.round(n).toLocaleString('ja-JP')}円`;
  if (fmt === 'int') return Math.round(n).toLocaleString('ja-JP');
  if (fmt === 'float') return n.toLocaleString('ja-JP', { maximumFractionDigits: 2 });
  return `${n.toFixed(2)}%`;
}

function formatCellValue(value: unknown, fmt: MasterColumnDef['format']): string {
  if (value === null || value === undefined || value === '') return '—';
  if (fmt === 'bool') {
    return value === true || value === 1 || value === 'true' ? '該当' : 'なし';
  }
  if (fmt === 'datetime') {
    return formatSyncDate(toSafePrimitiveString(value));
  }
  if (fmt === 'yen' || fmt === 'int' || fmt === 'float' || fmt === 'pct') {
    const n = Number(value);
    return Number.isFinite(n) ? formatNumericCell(n, fmt) : toSafePrimitiveString(value);
  }
  return toSafePrimitiveString(value);
}

export default function ReferenceMasterDetailDrawer({
  master,
  onClose,
}: Readonly<ReferenceMasterDetailDrawerProps>) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [limit, setLimit] = useState(50);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReferenceMasterDetailResponse | null>(null);

  // Reset pagination and search when switching to another master
  useEffect(() => {
    setSearchInput('');
    setAppliedQuery('');
    setOffset(0);
    setDetail(null);
    setError(null);
  }, [master?.key]);

  // Close drawer with Escape key
  useEffect(() => {
    if (!master) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [master, onClose]);

  const fetchDetail = useCallback(async () => {
    if (!master) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      });
      if (appliedQuery.trim()) {
        params.set('q', appliedQuery.trim());
      }
      const res = await fetch(
        `/api/backend/viewer/reference-masters/${encodeURIComponent(master.key)}?${params.toString()}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `HTTP ${res.status} で詳細データの取得に失敗しました。`);
      }
      const data = (await res.json()) as ReferenceMasterDetailResponse;
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '詳細データの取得に失敗しました。');
    } finally {
      setLoading(false);
    }
  }, [master, limit, offset, appliedQuery]);

  useEffect(() => {
    if (master) {
      void fetchDetail();
    }
  }, [master, fetchDetail]);

  if (!master) return null;

  const filteredCount = detail?.filtered_count ?? 0;
  const totalCount = detail?.total_count ?? master.record_count ?? 0;
  const startRow = filteredCount === 0 ? 0 : offset + 1;
  const endRow = Math.min(offset + limit, filteredCount);
  const canPrev = offset > 0;
  const canNext = offset + limit < filteredCount;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
    setAppliedQuery(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedQuery('');
    setOffset(0);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="詳細ドロワーの背景を閉じて戻る"
        onClick={onClose}
        className="fixed inset-0 bg-black/50 cursor-default border-0 p-0"
      />
      <dialog
        open
        aria-modal="true"
        aria-labelledby="reference-master-detail-title"
        className="relative z-10 m-0 ml-auto w-full max-w-5xl h-full max-h-none bg-white border-0 border-l-2 border-[#00428c] shadow-2xl flex flex-col overflow-hidden p-0"
      >
        {/* Header */}
        <header className="px-4 lg:px-6 py-4 bg-[#f9fafb] border-b border-[#949494] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-[#f0f9ff] border border-[#0066be] text-[#00428c] text-[11px] font-bold">
                {master.category}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold">
                詳細レコード閲覧
              </span>
              <span className="text-[11px] font-mono text-[#4d4d4d]">table: {master.table}</span>
            </div>
            <h2
              id="reference-master-detail-title"
              className="text-[18px] lg:text-[20px] font-bold text-[#1a1a1a] flex items-center gap-2"
            >
              <Database className="w-5 h-5 text-[#00428c] shrink-0" aria-hidden="true" />
              <span className="truncate">{master.label}</span>
            </h2>
            <p className="text-[12px] text-[#4d4d4d] leading-relaxed">{master.usage}</p>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#4d4d4d] es-numeric pt-0.5">
              <span>
                保有総数: <strong className="text-[#1a1a1a]">{totalCount.toLocaleString('ja-JP')} 件</strong>
              </span>
              <span>
                更新周期: <strong className="text-[#1a1a1a]">{master.schedule}</strong>
              </span>
              <span>
                最終同期:{' '}
                <strong className="text-[#1a1a1a]">
                  {formatSyncDate(detail?.master.last_synced_at ?? master.last_synced_at)}
                </strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="詳細ドロワーを閉じる"
            className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] text-[#1a1a1a] text-[13px] font-bold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>閉じる</span>
          </button>
        </header>

        {/* Search & Controls */}
        <div className="px-4 lg:px-6 py-3 bg-white border-b border-[#d4d4d4] flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
          <form onSubmit={handleSearchSubmit} className="flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#4d4d4d] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={detail?.search_hint || 'キーワードで絞り込み検索'}
                aria-label="マスタレコード検索"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border border-[#7f7f7f] bg-white text-[13px] text-[#1a1a1a] placeholder:text-[#666666]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] px-4 rounded-lg bg-[#00428c] hover:bg-[#00326b] text-white text-[13px] font-bold cursor-pointer shrink-0 disabled:opacity-60"
            >
              検索
            </button>
            {(appliedQuery || searchInput) && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="min-h-[44px] px-3 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#7f7f7f] text-[12px] font-bold text-[#1a1a1a] cursor-pointer shrink-0"
              >
                クリア
              </button>
            )}
          </form>

          <div className="flex items-center gap-2 shrink-0">
            <label className="text-[12px] font-bold text-[#4d4d4d] inline-flex items-center gap-1.5">
              <span>表示件数</span>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setOffset(0);
                }}
                aria-label="1ページあたりの表示件数"
                className="min-h-[44px] px-2.5 rounded-lg border border-[#7f7f7f] bg-white text-[12px] font-bold text-[#1a1a1a] es-numeric"
              >
                <option value={25}>25件</option>
                <option value={50}>50件</option>
                <option value={100}>100件</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => void fetchDetail()}
              disabled={loading}
              aria-label="詳細データを再取得"
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] text-[#1a1a1a] inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-auto px-4 lg:px-6 py-4">
          {error && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-[#fff5f5] border-2 border-[#c91c1c] text-[#8c0f0f] text-[13px] space-y-2"
            >
              <div className="font-bold">＊ 詳細データの取得に失敗しました</div>
              <p className="text-[12px]">{error}</p>
              <button
                type="button"
                onClick={() => void fetchDetail()}
                className="min-h-[44px] px-4 rounded-lg bg-white border border-[#c91c1c] text-[#8c0f0f] text-[12px] font-bold cursor-pointer"
              >
                再試行
              </button>
            </div>
          )}

          {!error && loading && !detail && (
            <div className="py-12 text-center text-[13px] text-[#4d4d4d] font-bold">
              参照マスタの詳細レコードを読み込み中…
            </div>
          )}

          {!error && detail?.rows.length === 0 && (
            <div className="py-12 text-center space-y-2">
              <p className="text-[14px] font-bold text-[#1a1a1a]">該当するレコードがありません</p>
              <p className="text-[12px] text-[#4d4d4d]">
                {appliedQuery
                  ? `検索条件「${appliedQuery}」に一致するデータが見つかりませんでした。`
                  : 'このマスタにはまだレコードが登録されていません。'}
              </p>
            </div>
          )}

          {!error && detail && detail.rows.length > 0 && (
            <div className="overflow-x-auto border border-[#949494] rounded-lg">
              <table className="w-full text-[12px] border-collapse es-numeric">
                <thead className="bg-[#f2f2f2] sticky top-0 z-10">
                  <tr className="border-b-2 border-[#7f7f7f] text-[#1a1a1a]">
                    {detail.columns.map((col) => (
                      <th
                        key={col.key}
                        scope="col"
                        className={`py-2.5 px-3 font-bold whitespace-nowrap ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        }`}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#d4d4d4] bg-white">
                  {detail.rows.map((row, idx) => (
                    <tr key={`${offset}-${idx}`} className="hover:bg-[#f0f9ff]/60">
                      {detail.columns.map((col) => (
                        <td
                          key={col.key}
                          className={`py-2 px-3 whitespace-nowrap ${
                            col.align === 'right'
                              ? 'text-right font-medium text-[#1a1a1a]'
                              : 'text-left text-[#1a1a1a]'
                          }`}
                        >
                          {formatCellValue(row[col.key], col.format)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer Pagination */}
        <footer className="px-4 lg:px-6 py-3 bg-[#f9fafb] border-t border-[#949494] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[12px] text-[#4d4d4d] es-numeric">
            {appliedQuery ? (
              <>
                検索ヒット <strong className="text-[#1a1a1a]">{filteredCount.toLocaleString('ja-JP')} 件</strong>（全{' '}
                {totalCount.toLocaleString('ja-JP')} 件中） / 表示 {startRow.toLocaleString('ja-JP')}〜
                {endRow.toLocaleString('ja-JP')} 件
              </>
            ) : (
              <>
                表示 <strong className="text-[#1a1a1a]">{startRow.toLocaleString('ja-JP')}〜{endRow.toLocaleString('ja-JP')} 件</strong> / 全{' '}
                {filteredCount.toLocaleString('ja-JP')} 件
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canPrev || loading}
              onClick={() => setOffset((prev) => Math.max(0, prev - limit))}
              className="min-h-[44px] px-3.5 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] text-[12px] font-bold text-[#1a1a1a] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>前へ</span>
            </button>
            <button
              type="button"
              disabled={!canNext || loading}
              onClick={() => setOffset((prev) => prev + limit)}
              className="min-h-[44px] px-3.5 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] text-[12px] font-bold text-[#1a1a1a] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>次へ</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </footer>
      </dialog>
    </div>
  );
}
