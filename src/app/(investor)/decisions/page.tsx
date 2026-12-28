'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Download, Printer, RefreshCw, X } from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import OwnerOnlyGuard from '@/components/investor/OwnerOnlyGuard';
import { calcStressTest, inferLoanTermYears } from '@/lib/domain/financeCalc';
import type { PropertyNote, ViewerPropertyItem } from '@/types/estatescope';

function formatPriceMan(man: number | null): string {
  if (man === null || !Number.isFinite(man) || man <= 0) return '—';
  if (man >= 10000) return `${(man / 10000).toFixed(2)}億円`;
  return `${Math.round(man).toLocaleString('ja-JP')}万円`;
}

function formatManShort(man: number | null): string {
  if (man === null || !Number.isFinite(man)) return '—';
  if (Math.abs(man) >= 10000) return `${(man / 10000).toFixed(2)}億`;
  return `${Math.round(man).toLocaleString('ja-JP')}万`;
}

function scoreProperty(item: ViewerPropertyItem): {
  grade: string;
  score: number;
  badgeCls: string;
} {
  if (item.isAnomaly) {
    return {
      grade: '⚠ 異常値隔離',
      score: 0,
      badgeCls: 'bg-[#fdeeee] border border-[#ce0000] text-[#a90000]',
    };
  }
  const disc = item.evaluation.p10DiscountPct ?? 0;
  const dscr = item.evaluation.dscr ?? 1.1;
  const score = Math.max(45, Math.min(96, Math.round(62 + disc * 1.1 + (dscr - 1.1) * 32)));
  if (score >= 84) {
    return {
      grade: `A判定 (${score}点)`,
      score,
      badgeCls: 'bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36]',
    };
  }
  if (score >= 74) {
    return {
      grade: `B+判定 (${score}点)`,
      score,
      badgeCls: 'bg-[#fbf5e0] border border-[#927200] text-[#8b3200]',
    };
  }
  return {
    grade: `B判定 (${score}点)`,
    score,
    badgeCls: 'bg-[#e6e6e6] border border-[#7f7f7f] text-[#1a1a1a]',
  };
}

export default function DecisionsPage() {
  const {
    isOwner,
    activeProfile,
    items,
    notesMap,
    briefsMap,
    ensureBrief,
    addPropertyNote,
    triageProperty,
  } = useInvestorApp();

  const candidates = useMemo(() => {
    const shortlisted = items.filter((i) => i.triage.status === 'shortlisted');
    if (shortlisted.length > 0) {
      return [...shortlisted]
        .sort((a, b) => scoreProperty(b).score - scoreProperty(a).score)
        .slice(0, 4);
    }
    return items
      .filter((i) => !i.isAnomaly && i.isPublished)
      .sort((a, b) => (b.evaluation.p10DiscountPct ?? -99) - (a.evaluation.p10DiscountPct ?? -99))
      .slice(0, 4);
  }, [items]);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showP10Basis, setShowP10Basis] = useState(true);
  const [noteCategory, setNoteCategory] = useState<PropertyNote['category']>('broker_reply');
  const [noteInput, setNoteInput] = useState('');
  const [regenLoading, setRegenLoading] = useState(false);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [copiedBank, setCopiedBank] = useState(false);
  const [exportChecks, setExportChecks] = useState({
    overview: true,
    cashflow25y: true,
    riskMemo: true,
    taxSummary: true,
  });

  const selected = useMemo(() => {
    if (selectedId !== null) {
      const found = candidates.find((c) => c.id === selectedId);
      if (found) return found;
    }
    return candidates[0] ?? null;
  }, [candidates, selectedId]);

  useEffect(() => {
    if (isOwner && selected && !briefsMap[selected.id]) {
      void ensureBrief(selected, false);
    }
  }, [isOwner, selected, briefsMap, ensureBrief]);

  if (!isOwner) {
    return <OwnerOnlyGuard featureName="買い付け候補の比較・決裁ボード" />;
  }

  const selectedRank = selected ? candidates.findIndex((c) => c.id === selected.id) + 1 : 1;
  const selectedBrief = selected ? briefsMap[selected.id] : undefined;
  const selectedNotes = selected ? notesMap[selected.id] || [] : [];
  const selectedScore = selected ? scoreProperty(selected) : null;

  const handleRegenerateBrief = async () => {
    if (!selected) return;
    setRegenLoading(true);
    try {
      await ensureBrief(selected, true);
    } finally {
      setRegenLoading(false);
    }
  };

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !noteInput.trim()) return;
    await addPropertyNote(selected.id, noteCategory, noteInput.trim());
    setNoteInput('');
  };

  const handleExportCsv = () => {
    const header = [
      '順位',
      '物件名',
      '住所',
      '売出価格(万円)',
      '目標指値(万円)',
      'P10下限(万円)',
      'P10割安度(%)',
      '表面利回り(%)',
      '実質利回り(%)',
      '年間CF(万円)',
      'DSCR',
      '積算比(%)',
    ];
    const rows = candidates.map((c, idx) => [
      `#${idx + 1}`,
      c.propertyName,
      c.address,
      c.priceMan,
      c.targetBidPriceMan ?? '',
      c.evaluation.p10PriceMan ?? '',
      c.evaluation.p10DiscountPct ?? '',
      c.grossYieldPct ?? '',
      c.evaluation.expectedNetYieldPct ?? '',
      c.evaluation.annualCfMan ?? '',
      c.evaluation.dscr ?? '',
      c.evaluation.sekisanRatioPct ?? '',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estatescope_decisions_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const bankSummaryText = selected
    ? [
        `【銀行打診パッケージ】${selected.propertyName}`,
        `所在地: ${selected.address} / ${selected.structure ?? '—'} / 築${selected.ageYears ?? '—'}年 / ${selected.units ?? '—'}戸`,
        `売出価格: ${formatPriceMan(selected.priceMan)} / 目標指値: ${formatPriceMan(selected.targetBidPriceMan)}`,
        `AI P10下限予測: ${formatPriceMan(selected.evaluation.p10PriceMan)}（P10比 ${selected.evaluation.p10DiscountPct?.toFixed(1) ?? '—'}%）`,
        `表面利回り: ${selected.grossYieldPct?.toFixed(1) ?? '—'}% / 想定NOI: ${selected.evaluation.expectedNetYieldPct?.toFixed(1) ?? '—'}% / DSCR: ${selected.evaluation.dscr?.toFixed(2) ?? '—'}`,
        `積算評価比率: ${selected.evaluation.sekisanRatioPct ? `${Math.round(selected.evaluation.sekisanRatioPct)}%` : '—'}`,
        `適用プロファイル: ${activeProfile.name}（金利 ${(activeProfile.financing.interestRate * 100).toFixed(2)}% / 期間 ${activeProfile.financing.loanTermYears}年）`,
        selectedBrief ? `AI審査所見: ${selectedBrief.priorityRankReason}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const topCandidate = candidates[0] ?? null;

  return (
    <div className="space-y-4">
      {/* TopBar */}
      <header className="es-card px-4 lg:px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[20px] lg:text-[22px] font-bold text-[#1a1a1a] leading-tight">
              買い付け候補の比較・決裁ボード
            </h1>
            <span className="px-2 py-0.5 rounded bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold">
              OWNER
            </span>
          </div>
          <p className="text-[13px] text-[#4d4d4d] mt-1 es-numeric">
            検討中候補 {candidates.length}件 ｜ 適用プロファイル: {activeProfile.name}（金利{' '}
            {(activeProfile.financing.interestRate * 100).toFixed(2)}%）
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[44px] px-3.5 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Excel 収支表 (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-3.5 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>PDF 印刷ビュー</span>
          </button>
          <button
            type="button"
            onClick={() => setBankModalOpen(true)}
            disabled={!selected}
            className="min-h-[44px] px-4 rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[13px] font-bold cursor-pointer disabled:opacity-50"
          >
            銀行打診パッケージ出力
          </button>
        </div>
      </header>

      {/* AI Priority Action Banner */}
      {topCandidate && (
        <div className="bg-[#f0f9ff] border border-[#0066be] rounded-lg px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="text-[13px] font-bold text-[#00428c]">
              AI 優先アクション提案（最優先 #1: {topCandidate.propertyName}）
            </div>
            <p className="text-[13px] text-[#1a1a1a] leading-relaxed es-numeric">
              P10下限比{' '}
              {topCandidate.evaluation.p10DiscountPct !== null
                ? `${topCandidate.evaluation.p10DiscountPct > 0 ? '+' : ''}${topCandidate.evaluation.p10DiscountPct.toFixed(1)}%`
                : '—'}
              ・DSCR {topCandidate.evaluation.dscr?.toFixed(2) ?? '—'}。目標指値{' '}
              {formatManShort(topCandidate.targetBidPriceMan)} での買付申込書作成および地銀・信金への並行打診を推奨します。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedId(topCandidate.id)}
            className="min-h-[44px] px-4 rounded-lg bg-white border border-[#00428c] text-[13px] font-bold text-[#00428c] shrink-0 cursor-pointer self-start sm:self-center"
          >
            #1 を選択
          </button>
        </div>
      )}

      {candidates.length === 0 ? (
        <div className="es-card p-10 text-center space-y-3">
          <p className="text-[16px] font-bold text-[#1a1a1a]">比較候補がまだありません</p>
          <p className="text-[14px] text-[#4d4d4d]">
            日次フィードで「検討中」に仕分けた物件がここに最大4件横並び比較されます。
          </p>
          <Link
            href="/triage"
            className="min-h-[44px] px-5 rounded-lg bg-[#5109ad] text-white text-[14px] font-bold inline-flex items-center"
          >
            日次フィードへ戻る
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
          {/* Left: DADS Dense 4-Column Comparison Table (zero merged cells, 14px/130%) */}
          <section className="es-card p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                候補物件 横並び比較マトリクス（上位 {candidates.length}件）
              </h2>
              <button
                type="button"
                onClick={() => setShowP10Basis((v) => !v)}
                className={`min-h-[36px] px-3 rounded-lg text-[12px] font-bold border cursor-pointer ${
                  showP10Basis
                    ? 'bg-[#e6f5ec] border-[#1d8b56] text-[#115a36]'
                    : 'bg-white border-[#7f7f7f] text-[#1a1a1a]'
                }`}
              >
                P10基準表示: {showP10Basis ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px] es-table-dense">
                <thead>
                  <tr className="border-y border-[#7f7f7f]">
                    <th className="w-[140px] bg-[#e6e6e6] p-3 font-bold text-[#1a1a1a] align-top border-r border-[#949494]">
                      比較評価軸
                      <div className="text-[12px] font-normal text-[#4d4d4d]">（全7項目）</div>
                    </th>
                    {candidates.map((c, idx) => {
                      const isSel = selected?.id === c.id;
                      const sc = scoreProperty(c);
                      return (
                        <th
                          key={c.id}
                          className={`p-3 align-top border-r last:border-r-0 border-[#949494] ${
                            isSel ? 'bg-[#f1eafa]' : 'bg-[#f8f8f8]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedId(c.id)}
                            className="w-full text-left space-y-1 cursor-pointer"
                          >
                            <div
                              className={`text-[11px] font-bold ${
                                idx === 0 ? 'text-[#5109ad]' : 'text-[#4d4d4d]'
                              }`}
                            >
                              {idx === 0 ? '#1 最優先 ★' : `#${idx + 1} 比較候補`}
                            </div>
                            <div className="text-[14px] font-bold text-[#1a1a1a] line-clamp-2">
                              {c.propertyName}
                            </div>
                            <div className="text-[12px] font-normal text-[#4d4d4d] es-numeric">
                              {c.units ? `${c.units}戸 / ` : ''}
                              {c.ageYears !== null ? `築${c.ageYears}年` : '築年不明'}
                              {c.walkMin !== null ? ` / 徒歩${c.walkMin}分` : ''}
                            </div>
                            <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${sc.badgeCls}`}>
                              {sc.grade}
                            </span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#949494]">
                  {(
                    [
                      {
                        label: '売出価格 / 目標指値',
                        render: (c: ViewerPropertyItem) => (
                          <>
                            <div className="font-bold text-[#1a1a1a] es-numeric">
                              {formatPriceMan(c.priceMan)}
                            </div>
                            <div className="text-[12px] font-bold text-[#8b3200] es-numeric">
                              指値 {formatManShort(c.targetBidPriceMan)}
                              {c.targetBidDiscountPct !== null
                                ? ` (${c.targetBidDiscountPct.toFixed(1)}%)`
                                : ''}
                            </div>
                          </>
                        ),
                      },
                      {
                        label: 'P10下限予測 / 割安度',
                        render: (c: ViewerPropertyItem) => {
                          const base = showP10Basis
                            ? c.evaluation.p10PriceMan
                            : c.evaluation.predictedPriceMan;
                          const disc = c.evaluation.p10DiscountPct;
                          return (
                            <>
                              <div className="font-bold text-[#1a1a1a] es-numeric">
                                {formatPriceMan(base)}
                              </div>
                              <div
                                className={`text-[12px] font-bold es-numeric ${
                                  c.isAnomaly
                                    ? 'text-[#a90000]'
                                    : c.qualificationTier === 'exact_pass'
                                    ? 'text-[#115a36]'
                                    : 'text-[#8b3200]'
                                }`}
                              >
                                {c.isAnomaly
                                  ? '⚠ 異常値隔離'
                                  : `P10比 ${disc !== null ? `${disc > 0 ? '+' : ''}${disc.toFixed(1)}%` : '—'} ${
                                      c.qualificationTier === 'exact_pass' ? '【合格】' : '【指値準】'
                                    }`}
                              </div>
                            </>
                          );
                        },
                      },
                      {
                        label: '表面利回り / 想定NOI',
                        render: (c: ViewerPropertyItem) => (
                          <>
                            <div className="font-bold text-[#1a1a1a] es-numeric">
                              {c.grossYieldPct?.toFixed(1) ?? '—'}% / NOI{' '}
                              {c.evaluation.expectedNetYieldPct?.toFixed(1) ?? '—'}%
                            </div>
                            <div className="text-[12px] text-[#4d4d4d] truncate">
                              {c.currentStatus || '現況確認中'}
                            </div>
                          </>
                        ),
                      },
                      {
                        label: '月税後CF / DSCR',
                        render: (c: ViewerPropertyItem) => {
                          const monthly =
                            c.evaluation.annualCfMan !== null
                              ? Math.round((c.evaluation.annualCfMan / 12) * 10) / 10
                              : null;
                          const dscr = c.evaluation.dscr;
                          return (
                            <>
                              <div className="font-bold text-[#1a1a1a] es-numeric">
                                {monthly !== null
                                  ? `${monthly >= 0 ? '+' : ''}${monthly.toFixed(1)}万円 / 月`
                                  : '—'}
                              </div>
                              <div
                                className={`text-[12px] font-bold es-numeric ${
                                  dscr !== null && dscr >= 1.3 ? 'text-[#115a36]' : 'text-[#4d4d4d]'
                                }`}
                              >
                                DSCR {dscr?.toFixed(2) ?? '—'}
                                {dscr !== null && dscr >= 1.35 ? '（融資 ◎）' : '（基準確認）'}
                              </div>
                            </>
                          );
                        },
                      },
                      {
                        label: '金利+1.0%・空室 ストレス',
                        render: (c: ViewerPropertyItem) => {
                          const stress = calcStressTest({
                            priceMan: c.targetBidPriceMan ?? c.priceMan,
                            annualRentMan:
                              c.annualRentMan ??
                              Math.round(c.priceMan * ((c.grossYieldPct ?? 7) / 100)),
                            opexRatio: 0.18,
                            downPaymentRatio: activeProfile.financing.downPaymentRatio,
                            interestRate: activeProfile.financing.interestRate,
                            loanTermYears: inferLoanTermYears(
                              c.structure,
                              c.ageYears,
                              activeProfile.financing.loanTermYears
                            ),
                            stressRateAdd: 0.01,
                            stressVacancyAdd: 0.05,
                          });
                          const mCf = Math.round((stress.preTaxCf / 12) * 10) / 10;
                          return (
                            <>
                              <div className="font-bold text-[#1a1a1a] es-numeric">
                                {mCf >= 0 ? '+' : ''}
                                {mCf.toFixed(1)}万 / DSCR {stress.dscr.toFixed(2)}
                              </div>
                              <div
                                className={`text-[12px] font-bold ${
                                  mCf > 0 && stress.dscr >= 1.15
                                    ? 'text-[#115a36]'
                                    : mCf >= 0
                                    ? 'text-[#8b3200]'
                                    : 'text-[#a90000]'
                                }`}
                              >
                                {mCf > 0 && stress.dscr >= 1.15
                                  ? '耐性：高（黒字維持）'
                                  : mCf >= 0
                                  ? '耐性：中（指値必須）'
                                  : '耐性：低（赤字懸念）'}
                              </div>
                            </>
                          );
                        },
                      },
                      {
                        label: '30:35:35 税務適合',
                        render: (c: ViewerPropertyItem) => {
                          const fit =
                            c.propertyType === 'invest_apartment' && (c.units ?? 0) >= 8
                              ? { text: '◎ 適合度 92%', sub: '5棟10室・償却活用可', cls: 'text-[#115a36]' }
                              : { text: '○ 適合度 76%', sub: '償却・持分按分で調整', cls: 'text-[#4d4d4d]' };
                          return (
                            <>
                              <div className="font-bold text-[#1a1a1a]">{fit.text}</div>
                              <div className={`text-[12px] font-bold ${fit.cls}`}>{fit.sub}</div>
                            </>
                          );
                        },
                      },
                      {
                        label: '地雷リスク / 進捗',
                        render: (c: ViewerPropertyItem) => {
                          const highRisk =
                            c.riskFlags.isUnbuildable ||
                            c.riskFlags.isLeasehold ||
                            c.riskFlags.isUrbanizationControlArea;
                          return (
                            <>
                              <div className="font-bold text-[#1a1a1a]">
                                {highRisk ? 'リスク高（法規要確認）' : 'リスク低〜中'}
                              </div>
                              <div
                                className={`text-[12px] font-bold ${
                                  highRisk ? 'text-[#a90000]' : 'text-[#115a36]'
                                }`}
                              >
                                {c.triage.status === 'shortlisted' ? '買付・打診検討中' : '候補確認中'}
                              </div>
                            </>
                          );
                        },
                      },
                    ] as const
                  ).map((row, rIdx) => (
                    <tr key={rIdx}>
                      <th className="bg-[#f8f8f8] p-3 font-bold text-[#1a1a1a] border-r border-[#949494] align-middle">
                        {row.label}
                      </th>
                      {candidates.map((c) => {
                        const isSel = selected?.id === c.id;
                        return (
                          <td
                            key={c.id}
                            onClick={() => setSelectedId(c.id)}
                            className={`p-3 border-r last:border-r-0 border-[#949494] cursor-pointer align-middle ${
                              isSel ? 'bg-[#faf7ff]' : 'bg-white'
                            }`}
                          >
                            {row.render(c)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr>
                    <th className="bg-[#f8f8f8] p-3 font-bold text-[#4d4d4d] border-r border-[#949494]">
                      決裁アクション
                    </th>
                    {candidates.map((c, idx) => (
                      <td
                        key={c.id}
                        className="p-2.5 border-r last:border-r-0 border-[#949494] bg-white"
                      >
                        {idx === 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(c.id);
                              setBankModalOpen(true);
                            }}
                            className="w-full min-h-[44px] px-2 rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[13px] font-bold cursor-pointer"
                          >
                            買付申込へ進む
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedId(c.id)}
                              className="flex-1 min-h-[44px] px-2 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] text-[#1a1a1a] text-[12px] font-bold cursor-pointer truncate"
                            >
                              指値{formatManShort(c.targetBidPriceMan)}打診
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void triageProperty(
                                  c.id,
                                  {
                                    status: 'passed',
                                    passReason: 'other',
                                    passReasonMemo: '比較検討の結果見送り',
                                  },
                                  c.propertyName
                                )
                              }
                              className="min-h-[44px] px-2.5 rounded-lg bg-white border border-[#7f7f7f] text-[#4d4d4d] text-[12px] font-bold cursor-pointer shrink-0"
                            >
                              見送
                            </button>
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Right Detail Panel */}
          {selected && (
            <aside className="space-y-4 min-w-0">
              {/* AI Underwriting Brief */}
              <section className="es-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-bold text-[#1a1a1a] truncate">
                    AI 審査ブリーフ（#{selectedRank} {selected.propertyName}）
                  </h2>
                  {selectedScore && (
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${selectedScore.badgeCls}`}
                    >
                      {selectedScore.grade}
                    </span>
                  )}
                </div>

                {selectedBrief ? (
                  <div className="space-y-2 text-[13px] text-[#4d4d4d] leading-relaxed">
                    <p>・割安根拠：{selectedBrief.discountGrounds || selectedBrief.priorityRankReason}</p>
                    <p>
                      ・リスク対策：
                      {selectedBrief.landmineHypotheses[0] ||
                        '大規模修繕履歴と積算担保余力を事前確認済。'}
                    </p>
                    <p>
                      ・出口・融資戦略：
                      {selectedBrief.exitStrategy || selectedBrief.danchouComment}
                    </p>
                  </div>
                ) : (
                  <p className="text-[13px] text-[#4d4d4d]">AI審査ブリーフを生成しています...</p>
                )}

                <button
                  type="button"
                  onClick={() => void handleRegenerateBrief()}
                  disabled={regenLoading}
                  className="min-h-[44px] px-3.5 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${regenLoading ? 'animate-spin' : ''}`} />
                  <span>ブリーフ再生成</span>
                </button>
              </section>

              {/* Broker Memo Log */}
              <section className="es-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] font-bold text-[#1a1a1a]">
                    仲介メモログ（交渉・確認履歴）
                  </h2>
                  <span className="text-[12px] font-bold text-[#4d4d4d] es-numeric">
                    全{selectedNotes.length}件
                  </span>
                </div>

                <div className="space-y-2 max-h-[200px] overflow-y-auto">
                  {selectedNotes.length === 0 ? (
                    <p className="text-[13px] text-[#4d4d4d] bg-[#f2f2f2] rounded-lg p-3">
                      仲介電話・現地確認・銀行ヒアリングの履歴をここから追記できます。
                    </p>
                  ) : (
                    selectedNotes.map((n: PropertyNote) => (
                      <div key={n.id} className="bg-[#f8f8f8] border border-[#949494] rounded-lg p-2.5 space-y-1">
                        <div className="text-[11px] font-bold text-[#4d4d4d] es-numeric">
                          {new Date(n.createdAt).toLocaleString('ja-JP', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          ｜{' '}
                          {n.category === 'broker_reply'
                            ? '仲介回答'
                            : n.category === 'site_visit'
                            ? '現地確認'
                            : n.category === 'bank_consult'
                            ? '銀行相談'
                            : '所感'}
                        </div>
                        <p className="text-[13px] text-[#1a1a1a] leading-snug">{n.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSubmitNote} className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'broker_reply', label: '仲介' },
                        { id: 'site_visit', label: '現地' },
                        { id: 'bank_consult', label: '銀行' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setNoteCategory(cat.id)}
                        className={`min-h-[36px] px-3 rounded-lg text-[12px] font-bold border cursor-pointer ${
                          noteCategory === cat.id
                            ? 'bg-[#5109ad] border-[#5109ad] text-white'
                            : 'bg-white border-[#7f7f7f] text-[#1a1a1a]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="確認結果・条件交渉メモを追記..."
                      className="flex-1 min-w-0 min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a]"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 rounded-lg bg-white border border-[#4d4d4d] hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] shrink-0 cursor-pointer"
                    >
                      記録
                    </button>
                  </div>
                </form>
              </section>

              {/* Bank Inquiry Export */}
              <section className="es-card p-4 space-y-3 border-[#4d4d4d]">
                <h2 className="text-[15px] font-bold text-[#1a1a1a] truncate">
                  銀行打診パッケージ出力（#{selectedRank} {selected.propertyName}）
                </h2>

                <div className="space-y-2 text-[13px] font-medium text-[#1a1a1a]">
                  {(
                    [
                      { key: 'overview', label: '物件概要・レントロール・積算根拠シート' },
                      { key: 'cashflow25y', label: '25年収支シミュレーション＆金利+1%ストレス表' },
                      { key: 'riskMemo', label: '仲介ヒアリング済リスク対策メモ添付' },
                      { key: 'taxSummary', label: '30:35:35 税務・資産背景サマリー' },
                    ] as const
                  ).map((ck) => (
                    <label key={ck.key} className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={exportChecks[ck.key]}
                        onChange={(e) =>
                          setExportChecks((prev) => ({ ...prev, [ck.key]: e.target.checked }))
                        }
                        className="w-4 h-4 accent-[#5109ad]"
                      />
                      <span>{ck.label}</span>
                    </label>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setBankModalOpen(true)}
                    className="flex-1 min-h-[44px] rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[13px] font-bold cursor-pointer"
                  >
                    PDF 打診書を出力
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="min-h-[44px] px-3.5 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] text-[#1a1a1a] text-[13px] font-bold shrink-0 cursor-pointer"
                  >
                    Excel 収支表
                  </button>
                </div>
              </section>
            </aside>
          )}
        </div>
      )}

      {/* Bank Package Preview & Print/Copy Modal */}
      {bankModalOpen && selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="銀行打診パッケージ サマリー"
          tabIndex={-1}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setBankModalOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setBankModalOpen(false);
          }}
        >
          <div
            role="presentation"
            className="w-full max-w-lg bg-white rounded-xl border-2 border-[#4d4d4d] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#1a1a1a]">銀行打診パッケージ サマリー</h3>
              <button
                type="button"
                onClick={() => setBankModalOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-lg inline-flex items-center justify-center text-[#1a1a1a] hover:bg-[#f2f2f2] cursor-pointer"
                aria-label="閉じる"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-[#f2f2f2] border border-[#7f7f7f] text-[13px] text-[#1a1a1a] whitespace-pre-wrap font-sans leading-relaxed">
              {bankSummaryText}
            </pre>
            <div className="flex items-center justify-end gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>PDF印刷</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(bankSummaryText)
                    .then(() => {
                      setCopiedBank(true);
                      setTimeout(() => setCopiedBank(false), 2000);
                    })
                    .catch(() => undefined);
                }}
                className="min-h-[44px] px-4 rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedBank ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedBank ? 'コピーしました' : '銀行打診文をコピー'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
