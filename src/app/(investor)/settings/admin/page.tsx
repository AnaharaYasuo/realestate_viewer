'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import OwnerOnlyGuard from '@/components/investor/OwnerOnlyGuard';
import AllowlistAdminView from '@/components/AllowlistAdminView';
import RepoIntegrationView from '@/components/RepoIntegrationView';
import { ANOMALY_GUARD_RULES } from '@/lib/domain/anomalyGuard';
import type { PropertiesApiMeta } from '@/types/realestate';

type AdminSection = 'mode_and_anomalies' | 'allowlist' | 'integration';

export default function AdminSettingsPage() {
  const {
    isOwner,
    sessionToken,
    currentUser,
    apiMode,
    setApiMode,
    items,
    syncedAt,
    usedFallbackMock,
    feedNotice,
    initialAuthConfig,
    taxSchemaLive,
  } = useInvestorApp();

  const [section, setSection] = useState<AdminSection>('mode_and_anomalies');

  const quarantinedItems = useMemo(() => items.filter((i) => i.isAnomaly), [items]);

  if (!isOwner) {
    return <OwnerOnlyGuard featureName="システム・管理者設定" />;
  }

  const compatMeta: PropertiesApiMeta = {
    dataSource: apiMode === 'live' && !usedFallbackMock ? 'realestate_api' : 'schema_preview',
    upstreamConfigured: initialAuthConfig.upstreamApiConfigured,
    upstreamError: feedNotice ?? undefined,
    totalCount: items.length,
    lastSyncedAt: syncedAt || new Date().toISOString(),
  };

  return (
    <div className="space-y-4">
      <header className="es-card px-4 lg:px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Link
            href="/settings"
            className="min-h-[44px] px-3.5 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>条件・設定へ戻る</span>
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] lg:text-[20px] font-bold text-[#1a1a1a]">
              システム・管理者設定
            </h1>
            <span className="px-2 py-0.5 rounded bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold">
              OWNER
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 max-w-full overflow-x-auto">
          {(
            [
              { id: 'mode_and_anomalies', label: `APIモード・異常値 (${quarantinedItems.length})` },
              { id: 'allowlist', label: '閲覧アカウント管理' },
              { id: 'integration', label: '既存構成・API連携' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`min-h-[44px] px-3.5 rounded-lg text-[13px] font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                section === t.id
                  ? 'bg-[#5109ad] border-[#5109ad] text-white'
                  : 'bg-white border-[#7f7f7f] text-[#1a1a1a] hover:bg-[#f2f2f2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {section === 'mode_and_anomalies' && (
        <div className="space-y-4">
          <section className="es-card p-5 space-y-4">
            <div>
              <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                API 接続モード切替（Contract-First アダプタ）
              </h2>
              <p className="text-[13px] text-[#4d4d4d] mt-1">
                本番 BFF（/api/backend/[...path]）経由のライブ疎通と、関東投資物件モックデータを切り替えられます。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setApiMode('live')}
                className={`min-h-[44px] px-4 rounded-lg text-[13px] font-bold border cursor-pointer ${
                  apiMode === 'live'
                    ? 'border-[#5109ad] bg-[#5109ad] text-white'
                    : 'border-[#7f7f7f] bg-white text-[#1a1a1a] hover:bg-[#f2f2f2]'
                }`}
              >
                live（本番 realestate-api-prod 疎通）
              </button>
              <button
                type="button"
                onClick={() => setApiMode('mock')}
                className={`min-h-[44px] px-4 rounded-lg text-[13px] font-bold border cursor-pointer ${
                  apiMode === 'mock'
                    ? 'border-[#5109ad] bg-[#5109ad] text-white'
                    : 'border-[#7f7f7f] bg-white text-[#1a1a1a] hover:bg-[#f2f2f2]'
                }`}
              >
                mock（開発モックデータ）
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] pt-3 border-t border-[#949494]">
              <div>
                <p className="text-[#4d4d4d] font-bold">物件一覧データソース</p>
                <p className="font-mono font-bold text-[#1a1a1a] mt-0.5">
                  {apiMode === 'live' && !usedFallbackMock
                    ? 'realestate-api (live)'
                    : 'mockData (local)'}
                </p>
              </div>
              <div>
                <p className="text-[#4d4d4d] font-bold">税務スキーマ API</p>
                <p className="font-mono font-bold text-[#1a1a1a] mt-0.5">
                  {taxSchemaLive ? 'tax-profile/schema (live)' : 'mock schema'}
                </p>
              </div>
              <div>
                <p className="text-[#4d4d4d] font-bold">隔離中異常値</p>
                <p className="es-numeric font-bold text-[#a90000] mt-0.5">
                  {quarantinedItems.length} / {items.length} 件
                </p>
              </div>
            </div>
          </section>

          <section id="anomalies" className="es-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[#949494] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#a90000] shrink-0" aria-hidden="true" />
                <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                  異常値自動隔離ログ（anomalyGuard.ts）
                </h2>
              </div>
              <span className="text-[13px] font-bold es-numeric text-[#a90000] shrink-0">
                {quarantinedItems.length}件隔離
              </span>
            </div>

            <div className="p-4 lg:p-5 bg-[#f7f7f7] border-b border-[#949494] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[14px] font-bold text-[#1a1a1a]">
                  異常値の検出閾値（{ANOMALY_GUARD_RULES.length}ルール）
                </h3>
                <p className="text-[12px] text-[#4d4d4d]">
                  いずれか1つ以上に該当した物件を日次フィードから自動隔離します
                </p>
              </div>

              <div className="hidden sm:block overflow-x-auto bg-white border border-[#949494] rounded-lg">
                <table className="w-full text-left border-collapse min-w-[680px] es-table-dense">
                  <thead>
                    <tr className="border-b border-[#7f7f7f] bg-[#e6e6e6] text-[#1a1a1a]">
                      <th className="py-2 px-3 font-bold">判定項目</th>
                      <th className="py-2 px-3 font-bold">適用対象</th>
                      <th className="py-2 px-3 font-bold">検出閾値（隔離条件）</th>
                      <th className="py-2 px-3 font-bold">目的・検知対象</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#949494]">
                    {ANOMALY_GUARD_RULES.map((rule) => (
                      <tr key={rule.id} className="bg-white hover:bg-[#f8f8f8]">
                        <td className="py-2 px-3 font-bold text-[#1a1a1a] whitespace-nowrap">
                          {rule.metricLabel}
                        </td>
                        <td className="py-2 px-3 text-[#4d4d4d] whitespace-nowrap">
                          {rule.scopeLabel}
                        </td>
                        <td className="py-2 px-3 font-bold es-numeric text-[#a90000]">
                          {rule.thresholdLabel}
                        </td>
                        <td className="py-2 px-3 text-[#4d4d4d]">
                          {rule.description}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <dl className="sm:hidden space-y-2 text-[13px]">
                {ANOMALY_GUARD_RULES.map((rule) => (
                  <div
                    key={rule.id}
                    className="bg-white border border-[#949494] rounded-lg p-3 space-y-1"
                  >
                    <dt className="flex items-center justify-between gap-2 font-bold text-[#1a1a1a]">
                      <span>{rule.metricLabel}</span>
                      <span className="text-[11px] font-normal text-[#4d4d4d] shrink-0">
                        {rule.scopeLabel}
                      </span>
                    </dt>
                    <dd className="font-bold es-numeric text-[#a90000]">
                      {rule.thresholdLabel}
                    </dd>
                    <dd className="text-[12px] text-[#4d4d4d]">{rule.description}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {quarantinedItems.length === 0 ? (
              <p className="p-6 text-[14px] text-[#4d4d4d]">
                現在隔離されている異常値レコードはありません。
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[760px] es-table-dense">
                  <thead>
                    <tr className="border-b border-[#7f7f7f] bg-[#e6e6e6] text-[#1a1a1a]">
                      <th className="py-2.5 px-4 font-bold">物件名</th>
                      <th className="py-2.5 px-3 text-right font-bold">売出(万)</th>
                      <th className="py-2.5 px-3 text-right font-bold">ML予測(万)</th>
                      <th className="py-2.5 px-3 text-right font-bold">DCF(万)</th>
                      <th className="py-2.5 px-3 text-right font-bold">積算比(%)</th>
                      <th className="py-2.5 px-4 font-bold">隔離理由</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#949494]">
                    {quarantinedItems.map((item) => (
                      <tr key={item.id} className="bg-white hover:bg-[#f8f8f8]">
                        <td className="py-2.5 px-4 font-bold text-[#1a1a1a]">
                          {item.propertyName}
                        </td>
                        <td className="py-2.5 px-3 text-right es-numeric font-bold">
                          {item.priceMan.toLocaleString('ja-JP')}
                        </td>
                        <td className="py-2.5 px-3 text-right es-numeric">
                          {item.evaluation.predictedPriceMan?.toLocaleString('ja-JP') ?? '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right es-numeric">
                          {item.evaluation.dcfPriceMan?.toLocaleString('ja-JP') ?? '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right es-numeric">
                          {item.evaluation.sekisanRatioPct?.toFixed(1) ?? '—'}
                        </td>
                        <td className="py-2.5 px-4 text-[#a90000] font-bold">
                          {item.anomalyReason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {section === 'allowlist' && sessionToken && currentUser && (
        <AllowlistAdminView sessionToken={sessionToken} currentUser={currentUser} />
      )}

      {section === 'integration' && (
        <RepoIntegrationView
          meta={compatMeta}
          importedCount={null}
          onImportProperties={() => {}}
          onClearImported={() => {}}
        />
      )}
    </div>
  );
}
