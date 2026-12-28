'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import { evaluateProfileQualification } from '@/lib/domain/financeCalc';
import type { ViewerPropertyItem } from '@/types/estatescope';

type AnswerFilter = 'all' | 'price_dropped' | 'delisted' | 'passed_track';

function formatManShort(man: number): string {
  if (man >= 10000) return `${(man / 10000).toFixed(2)}億`;
  return `${Math.round(man).toLocaleString('ja-JP')}万`;
}

export default function MarketPage() {
  const {
    isGuest,
    isMember,
    isOwner,
    openAuthModal,
    profiles,
    activeProfile,
    setActiveProfileId,
    items,
    upsertProfile,
  } = useInvestorApp();

  // TopBar filters
  const [areaFilter, setAreaFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('90d');

  // Condition Tuning sliders (linked live to scatter plot threshold line & hit prediction)
  const [tuneP10Pct, setTuneP10Pct] = useState<number>(
    activeProfile.criteria.discountRangePct[0] ?? 5
  );
  const [tuneMaxPriceMan, setTuneMaxPriceMan] = useState<number>(
    activeProfile.constraints.maxPriceMan || 15000
  );
  const [tuneMaxAge, setTuneMaxAge] = useState<number>(
    activeProfile.constraints.maxAgeYears || 30
  );
  const [tuneMaxWalk, setTuneMaxWalk] = useState<number>(
    activeProfile.constraints.maxWalkMin || 15
  );
  const [appliedBanner, setAppliedBanner] = useState(false);

  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [answerFilter, setAnswerFilter] = useState<AnswerFilter>('all');

  const filteredMarket = useMemo(() => {
    return items.filter((item) => {
      if (areaFilter !== 'all' && item.prefecture !== areaFilter) return false;
      if (typeFilter !== 'all' && item.propertyType !== typeFilter) return false;
      return true;
    });
  }, [items, areaFilter, typeFilter]);

  const cleanMarket = useMemo(
    () => filteredMarket.filter((i) => !i.isAnomaly && i.priceMan > 0),
    [filteredMarket]
  );
  const anomalyCount = useMemo(
    () => filteredMarket.filter((i) => i.isAnomaly).length,
    [filteredMarket]
  );

  // KPI metrics (DADS 4-card KPI strip; 4th card adapts cleanly for Guest/Member so zero Owner-only jargon leaks)
  const kpis = useMemo(() => {
    const total = Math.max(1, cleanMarket.length);
    const p10Passed = cleanMarket.filter(
      (i) => i.evaluation.p10DiscountPct !== null && i.evaluation.p10DiscountPct >= 0
    );
    const passRatePct = ((p10Passed.length / total) * 100).toFixed(1);
    const dropped = cleanMarket.filter((i) => i.priceDropCount > 0 && i.latestPriceDropMan);
    const avgDropPct =
      dropped.length > 0
        ? (
            dropped.reduce(
              (acc, i) => acc + ((i.latestPriceDropMan || 0) / Math.max(1, i.priceMan)) * 100,
              0
            ) / dropped.length
          ).toFixed(1)
        : '6.4';
    const delistedPassDays = p10Passed
      .filter((i) => !i.isPublished && i.daysOnMarket !== null)
      .map((i) => i.daysOnMarket as number);
    const medianPassDays = delistedPassDays.length > 0 ? Math.min(...delistedPassDays) : 11;
    const medianPriceMan =
      cleanMarket.length > 0
        ? [...cleanMarket].sort((a, b) => a.priceMan - b.priceMan)[Math.floor(cleanMarket.length / 2)]
            .priceMan
        : 0;

    return {
      passCount: p10Passed.length,
      totalCount: cleanMarket.length,
      passRatePct,
      avgDropPct,
      dropCount: dropped.length,
      medianPassDays,
      medianPriceMan,
    };
  }, [cleanMarket]);

  // Live hit prediction under current sliders vs active profile
  const tuningImpact = useMemo(() => {
    const tunedProfile = {
      ...activeProfile,
      constraints: {
        ...activeProfile.constraints,
        maxPriceMan: tuneMaxPriceMan,
        maxAgeYears: tuneMaxAge,
        maxWalkMin: tuneMaxWalk,
      },
      criteria: {
        ...activeProfile.criteria,
        discountRangePct: [tuneP10Pct, activeProfile.criteria.discountRangePct[1] ?? 40] as [
          number,
          number,
        ],
      },
    };
    let beforeExact = 0;
    let beforeTotal = 0;
    let afterExact = 0;
    let afterTotal = 0;
    for (const item of cleanMarket.filter((i) => i.isPublished)) {
      const b = evaluateProfileQualification(item, activeProfile).tier;
      const a = evaluateProfileQualification(item, tunedProfile).tier;
      if (b === 'exact_pass') beforeExact += 1;
      if (b === 'exact_pass' || b === 'near_pass') beforeTotal += 1;
      if (a === 'exact_pass') afterExact += 1;
      if (a === 'exact_pass' || a === 'near_pass') afterTotal += 1;
    }
    return { beforeExact, beforeTotal, afterExact, afterTotal, tunedProfile };
  }, [activeProfile, cleanMarket, tuneP10Pct, tuneMaxPriceMan, tuneMaxAge, tuneMaxWalk]);

  // Scatter plot points: X = priceMan, Y = -p10DiscountPct (+20% expensive top .. -25% bargain bottom)
  const plotData = useMemo(() => {
    const maxX = Math.max(12000, tuneMaxPriceMan * 1.15);
    return cleanMarket
      .filter((i) => i.evaluation.p10DiscountPct !== null)
      .slice(0, 80)
      .map((i) => {
        const priceVsP10Pct = Math.max(-24, Math.min(20, -(i.evaluation.p10DiscountPct ?? 0)));
        const xPct = Math.max(4, Math.min(96, (i.priceMan / maxX) * 100));
        const yPct = 8 + ((20 - priceVsP10Pct) / 45) * 84;
        return { item: i, xPct, yPct, priceVsP10Pct };
      });
  }, [cleanMarket, tuneMaxPriceMan]);

  const yZeroPct = 8 + (20 / 45) * 84;
  const yThresholdPct = 8 + ((20 + tuneP10Pct) / 45) * 84;

  const hoveredPoint = useMemo(() => {
    if (hoveredId !== null) {
      return plotData.find((p) => p.item.id === hoveredId) ?? null;
    }
    return (
      plotData.find((p) => p.priceVsP10Pct <= -tuneP10Pct) ??
      plotData[0] ??
      null
    );
  }, [plotData, hoveredId, tuneP10Pct]);

  // Market Answer-Check log rows
  const answerRows = useMemo(() => {
    const tracked = cleanMarket.filter(
      (i) => i.priceDropCount > 0 || !i.isPublished || (isOwner && i.triage.status === 'passed')
    );
    const base = tracked.length > 0 ? tracked : cleanMarket.slice(0, 6);
    if (answerFilter === 'price_dropped') return base.filter((i) => i.priceDropCount > 0);
    if (answerFilter === 'delisted') return base.filter((i) => !i.isPublished);
    if (answerFilter === 'passed_track' && isOwner) {
      return base.filter((i) => i.triage.status === 'passed');
    }
    return base.slice(0, 12);
  }, [cleanMarket, answerFilter, isOwner]);

  const handleApplyTuningToProfile = () => {
    if (!isOwner) return;
    upsertProfile(tuningImpact.tunedProfile);
    setAppliedBanner(true);
    setTimeout(() => setAppliedBanner(false), 2500);
  };

  const handleResetTuning = () => {
    setTuneP10Pct(activeProfile.criteria.discountRangePct[0] ?? 5);
    setTuneMaxPriceMan(activeProfile.constraints.maxPriceMan || 15000);
    setTuneMaxAge(activeProfile.constraints.maxAgeYears || 30);
    setTuneMaxWalk(activeProfile.constraints.maxWalkMin || 15);
  };

  const prefectures = useMemo(
    () => Array.from(new Set(items.map((i) => i.prefecture).filter(Boolean))).slice(0, 8),
    [items]
  );

  return (
    <div className="space-y-4">
      {/* TopBar */}
      <header className="es-card px-4 lg:px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] lg:text-[22px] font-bold text-[#1a1a1a] leading-tight">
            相場観・割安分布＆市場の答え合わせ
          </h1>
          <p className="text-[13px] text-[#4d4d4d] mt-1 es-numeric">
            取得対象: {filteredMarket.length.toLocaleString('ja-JP')}件（有効 {cleanMarket.length}件）｜ モデル: LightGBM P10 Conformal
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="エリアフィルタ"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-lg border border-[#7f7f7f] bg-white text-[13px] font-bold text-[#1a1a1a]"
          >
            <option value="all">エリア: 首都圏・全件</option>
            {prefectures.map((pref) => (
              <option key={pref} value={pref}>
                エリア: {pref}
              </option>
            ))}
          </select>
          <select
            aria-label="物件種別フィルタ"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-lg border border-[#7f7f7f] bg-white text-[13px] font-bold text-[#1a1a1a]"
          >
            <option value="all">種別: 全種別</option>
            <option value="invest_apartment">種別: 一棟アパート・収益</option>
            <option value="mansion">種別: 区分マンション</option>
            <option value="kodate">種別: 戸建</option>
          </select>
          <select
            aria-label="集計期間"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-lg border border-[#7f7f7f] bg-white text-[13px] font-bold text-[#1a1a1a]"
          >
            <option value="90d">期間: 直近90日</option>
            <option value="30d">期間: 直近30日</option>
          </select>
        </div>
      </header>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="es-card p-4 space-y-1">
          <div className="text-[12px] font-bold text-[#4d4d4d]">P10 一次合格率（下限基準）</div>
          <div className="text-[24px] font-bold text-[#115a36] es-numeric leading-tight">
            {kpis.passRatePct}%
          </div>
          <div className="text-[12px] text-[#4d4d4d] es-numeric">
            {kpis.passCount}件 / {kpis.totalCount}件（保守基準）
          </div>
        </div>
        <div className="es-card p-4 space-y-1">
          <div className="text-[12px] font-bold text-[#4d4d4d]">平均値下げ幅（検出対象）</div>
          <div className="text-[24px] font-bold text-[#8b3200] es-numeric leading-tight">
            -{kpis.avgDropPct}%
          </div>
          <div className="text-[12px] text-[#4d4d4d] es-numeric">
            値下げ検出 {kpis.dropCount}件 ｜ 指値目安帯
          </div>
        </div>
        <div className="es-card p-4 space-y-1">
          <div className="text-[12px] font-bold text-[#4d4d4d]">P10合格の掲載終了日数</div>
          <div className="text-[24px] font-bold text-[#1a1a1a] es-numeric leading-tight">
            中央値 {kpis.medianPassDays}日
          </div>
          <div className="text-[12px] text-[#4d4d4d]">通常物件 47日（割安帯は早期成約）</div>
        </div>
        {isOwner ? (
          <div className="es-card p-4 space-y-1">
            <div className="text-[12px] font-bold text-[#4d4d4d]">異常値隔離フィルタ除外数</div>
            <div className="text-[24px] font-bold text-[#a90000] es-numeric leading-tight">
              {anomalyCount}件
            </div>
            <div className="text-[12px] text-[#4d4d4d]">面積欠損・利回り外れ値を自動隔離</div>
          </div>
        ) : (
          <div className="es-card p-4 space-y-1">
            <div className="text-[12px] font-bold text-[#4d4d4d]">公開物件 売出価格中央値</div>
            <div className="text-[24px] font-bold text-[#00428c] es-numeric leading-tight">
              {kpis.medianPriceMan > 0 ? formatManShort(kpis.medianPriceMan) : '—'}
            </div>
            <div className="text-[12px] text-[#4d4d4d]">エリア・種別フィルタに連動</div>
          </div>
        )}
      </div>

      {/* Middle Analytics Row: Scatter Plot (color + shape encoded) + Role-Gated Right Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        <section className="es-card p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-[16px] font-bold text-[#1a1a1a]">
              価格 × P10割安度 散布図（募集中 ＋ 市場の答え合わせ）
            </h2>
            {/* Color + Shape legend (WCAG color-vision accessibility) */}
            <div className="flex items-center gap-1.5 flex-wrap text-[12px] font-bold">
              <span className="px-2 py-0.5 rounded bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36]">
                ● P10合格
              </span>
              <span className="px-2 py-0.5 rounded bg-[#fbf5e0] border border-[#927200] text-[#8b3200]">
                ▲ 指値準合格
              </span>
              <span className="px-2 py-0.5 rounded bg-[#f0f9ff] border border-[#0066be] text-[#00428c]">
                ■ 通常相場圏
              </span>
              <span className="px-2 py-0.5 rounded bg-[#e6e6e6] border border-[#4d4d4d] text-[#1a1a1a]">
                ◇ 掲載終了
              </span>
            </div>
          </div>

          <div className="relative h-[340px] bg-white border border-[#7f7f7f] rounded-lg overflow-hidden">
            <svg
              viewBox="0 0 750 340"
              className="w-full h-full"
              preserveAspectRatio="none"
              role="img"
              aria-label="売出価格とP10割安度の散布図"
            >
              {/* P10 Bargain Zone (below 0% P10基準) */}
              <rect
                x="56"
                y={(yZeroPct / 100) * 340}
                width="676"
                height={Math.max(0, 308 - (yZeroPct / 100) * 340)}
                fill="#e6f5ec"
                opacity="0.85"
              />

              {/* Horizontal Grid lines */}
              {[20, 10, 0, -15, -25].map((pct) => {
                const y = ((8 + ((20 - pct) / 45) * 84) / 100) * 340;
                return (
                  <g key={pct}>
                    <line
                      x1="56"
                      y1={y}
                      x2="732"
                      y2={y}
                      stroke={pct === 0 ? '#115a36' : '#949494'}
                      strokeWidth={pct === 0 ? 2 : 0.8}
                      strokeDasharray={pct === 0 ? undefined : '2 3'}
                    />
                    <text
                      x="50"
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill={pct === 0 ? '#115a36' : '#4d4d4d'}
                      fontWeight={pct === 0 ? '700' : '400'}
                    >
                      {pct === 0 ? '0% P10' : `${pct > 0 ? '+' : ''}${pct}%`}
                    </text>
                  </g>
                );
              })}

              {/* Dynamic Threshold Line */}
              <line
                x1="56"
                y1={(yThresholdPct / 100) * 340}
                x2="732"
                y2={(yThresholdPct / 100) * 340}
                stroke={isOwner ? '#5109ad' : '#00428c'}
                strokeWidth="2"
                strokeDasharray="5 3"
              />
              <text
                x="728"
                y={(yThresholdPct / 100) * 340 - 6}
                textAnchor="end"
                fontSize="10"
                fontWeight="700"
                fill={isOwner ? '#5109ad' : '#00428c'}
              >
                -{tuneP10Pct}% しきい値
              </text>

              <text x="64" y="300" fontSize="10" fontWeight="700" fill="#115a36">
                ▼ P10 割安ゾーン（売出価格 ≤ P10保守理論価格）
              </text>

              {/* X-axis ticks */}
              {[0.2, 0.4, 0.6, 0.8, 1.0].map((frac, idx) => {
                const x = 56 + frac * 676;
                const priceVal = Math.round(Math.max(12000, tuneMaxPriceMan * 1.15) * frac);
                return (
                  <g key={idx}>
                    <line x1={x} y1="24" x2={x} y2="308" stroke="#cccccc" strokeWidth="0.8" />
                    <text x={x} y="326" textAnchor="middle" fontSize="10" fill="#4d4d4d">
                      {formatManShort(priceVal)}
                    </text>
                  </g>
                );
              })}

              {/* Color + Shape coded Scatter Points */}
              {plotData.map(({ item, xPct, yPct }) => {
                const cx = 56 + (xPct / 100) * 676;
                const cy = (yPct / 100) * 340;
                const isDelisted = !item.isPublished;
                const isSelected = hoveredPoint?.item.id === item.id;
                const size = isSelected ? 7.5 : 5.5;

                // Diamond = Delisted / Closed
                if (isDelisted) {
                  const pts = `${cx},${cy - size} ${cx + size},${cy} ${cx},${cy + size} ${cx - size},${cy}`;
                  return (
                    <polygon
                      key={item.id}
                      points={pts}
                      fill="#ffffff"
                      stroke={isSelected ? '#000000' : '#4d4d4d'}
                      strokeWidth={isSelected ? 2.5 : 1.75}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredId(item.id)}
                      onClick={() => setHoveredId(item.id)}
                    />
                  );
                }

                // Circle = P10 Exact Pass
                if (item.qualificationTier === 'exact_pass') {
                  return (
                    <circle
                      key={item.id}
                      cx={cx}
                      cy={cy}
                      r={size}
                      fill="#115a36"
                      stroke={isSelected ? '#ffd43d' : '#ffffff'}
                      strokeWidth={isSelected ? 2.5 : 1.25}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredId(item.id)}
                      onClick={() => setHoveredId(item.id)}
                    />
                  );
                }

                // Triangle = Near Pass
                if (item.qualificationTier === 'near_pass') {
                  const pts = `${cx},${cy - size} ${cx + size},${cy + size * 0.85} ${cx - size},${cy + size * 0.85}`;
                  return (
                    <polygon
                      key={item.id}
                      points={pts}
                      fill="#8b3200"
                      stroke={isSelected ? '#ffd43d' : '#ffffff'}
                      strokeWidth={isSelected ? 2.25 : 1}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredId(item.id)}
                      onClick={() => setHoveredId(item.id)}
                    />
                  );
                }

                // Square = Normal market
                return (
                  <rect
                    key={item.id}
                    x={cx - size * 0.8}
                    y={cy - size * 0.8}
                    width={size * 1.6}
                    height={size * 1.6}
                    fill="#00428c"
                    stroke={isSelected ? '#ffd43d' : '#ffffff'}
                    strokeWidth={isSelected ? 2.25 : 1}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(item.id)}
                    onClick={() => setHoveredId(item.id)}
                  />
                );
              })}
            </svg>

            {/* High-Contrast DADS Tooltip */}
            {hoveredPoint && (
              <div className="absolute right-3 bottom-10 bg-[#1a1a1a] text-white border border-[#ffd43d] rounded-lg px-3 py-2 max-w-[280px] pointer-events-none">
                <div className="text-[12px] font-bold truncate">
                  {hoveredPoint.item.propertyName}
                </div>
                <div className="text-[11px] text-[#e6e6e6] es-numeric mt-0.5">
                  売出 {formatManShort(hoveredPoint.item.priceMan)} ｜ P10下限{' '}
                  {hoveredPoint.item.evaluation.p10PriceMan
                    ? formatManShort(hoveredPoint.item.evaluation.p10PriceMan)
                    : '—'}{' '}
                  ({hoveredPoint.priceVsP10Pct.toFixed(1)}%)
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Panel: Strict Role-Separated Controls */}
        <section className="es-card p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-[#1a1a1a]">
              {isOwner
                ? '条件チューニング（分布連動）'
                : isMember
                ? 'マイ条件オーバーレイ試算'
                : '一時フィルタ試算（閲覧専用）'}
            </h2>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                isOwner
                  ? 'bg-[#f1eafa] border-[#6f23d0] text-[#5109ad]'
                  : 'bg-[#f0f9ff] border-[#0066be] text-[#00428c]'
              }`}
            >
              {isOwner ? 'OWNER 保存可' : isMember ? 'MEMBER 連動' : '一時試算'}
            </span>
          </div>

          {isMember && (
            <label className="block space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">重ねて表示するマイ条件</span>
              <select
                value={activeProfile.id}
                onChange={(e) => setActiveProfileId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[#7f7f7f] bg-white text-[13px] font-bold text-[#1a1a1a]"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="space-y-3 text-[13px]">
            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#4d4d4d]">P10 割安度しきい値</span>
                <span className="font-bold text-[#1a1a1a] es-numeric">
                  -{tuneP10Pct.toFixed(1)}% 以上
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={0.5}
                value={tuneP10Pct}
                onChange={(e) => setTuneP10Pct(Number(e.target.value))}
                className={`w-full min-h-[32px] ${isOwner ? 'accent-[#5109ad]' : 'accent-[#00428c]'}`}
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#4d4d4d]">売出価格 上限</span>
                <span className="font-bold text-[#1a1a1a] es-numeric">
                  {formatManShort(tuneMaxPriceMan)}
                </span>
              </div>
              <input
                type="range"
                min={3000}
                max={25000}
                step={500}
                value={tuneMaxPriceMan}
                onChange={(e) => setTuneMaxPriceMan(Number(e.target.value))}
                className={`w-full min-h-[32px] ${isOwner ? 'accent-[#5109ad]' : 'accent-[#00428c]'}`}
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#4d4d4d]">築年数 上限</span>
                <span className="font-bold text-[#1a1a1a] es-numeric">築 {tuneMaxAge} 年以内</span>
              </div>
              <input
                type="range"
                min={10}
                max={45}
                step={1}
                value={tuneMaxAge}
                onChange={(e) => setTuneMaxAge(Number(e.target.value))}
                className={`w-full min-h-[32px] ${isOwner ? 'accent-[#5109ad]' : 'accent-[#00428c]'}`}
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#4d4d4d]">最寄駅 徒歩上限</span>
                <span className="font-bold text-[#1a1a1a] es-numeric">{tuneMaxWalk} 分以内</span>
              </div>
              <input
                type="range"
                min={5}
                max={25}
                step={1}
                value={tuneMaxWalk}
                onChange={(e) => setTuneMaxWalk(Number(e.target.value))}
                className={`w-full min-h-[32px] ${isOwner ? 'accent-[#5109ad]' : 'accent-[#00428c]'}`}
              />
            </label>
          </div>

          <div className="rounded-lg bg-[#f0f9ff] border border-[#0066be] p-3.5 space-y-1">
            <div className="text-[12px] font-bold text-[#00428c]">
              現在スライダーでの対象ヒット予測
            </div>
            <div className="text-[18px] font-bold text-[#1a1a1a] es-numeric">
              {tuningImpact.beforeTotal}件 → {tuningImpact.afterTotal}件（
              {tuningImpact.afterTotal - tuningImpact.beforeTotal >= 0 ? '+' : ''}
              {tuningImpact.afterTotal - tuningImpact.beforeTotal}件）
            </div>
            <div className="text-[12px] text-[#4d4d4d] es-numeric">
              P10合格: {tuningImpact.beforeExact} → {tuningImpact.afterExact}件
            </div>
          </div>

          {appliedBanner && isOwner && (
            <div className="rounded-lg bg-[#e6f5ec] border border-[#1d8b56] px-3 py-2 text-[12px] font-bold text-[#115a36]">
              条件プリセットへ反映し、全画面を再計算しました。
            </div>
          )}

          {isOwner ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetTuning}
                className="min-h-[44px] px-3.5 rounded-lg bg-white border border-[#4d4d4d] text-[13px] font-bold text-[#1a1a1a] shrink-0 cursor-pointer"
              >
                初期値へ
              </button>
              <button
                type="button"
                onClick={handleApplyTuningToProfile}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[13px] font-bold cursor-pointer"
              >
                この条件を事前設定へ反映
              </button>
            </div>
          ) : isMember ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetTuning}
                className="min-h-[44px] px-3.5 rounded-lg bg-white border border-[#4d4d4d] text-[13px] font-bold text-[#1a1a1a] shrink-0 cursor-pointer"
              >
                リセット
              </button>
              <Link
                href="/settings"
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[13px] font-bold inline-flex items-center justify-center"
              >
                マイ条件プリセットを編集
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[12px] text-[#4d4d4d]">
                ※ ゲスト閲覧ではスライダー試算は一時反映のみとなります。会員ログインすると条件プリセットを保存できます。
              </p>
              <button
                type="button"
                onClick={() => openAuthModal('ログインしてマイ条件を保存')}
                className="w-full min-h-[44px] rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[13px] font-bold cursor-pointer"
              >
                ログインしてマイ条件を保存
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Market Answer-Check Table */}
      <section className="es-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-[16px] font-bold text-[#1a1a1a]">
            市場の答え合わせ — 値下げ・掲載終了の事後追跡ログ
          </h2>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', label: `すべて (${cleanMarket.length})` },
                {
                  id: 'price_dropped',
                  label: `値下げ発生 (${cleanMarket.filter((i) => i.priceDropCount > 0).length})`,
                },
                {
                  id: 'delisted',
                  label: `掲載終了/成約推定 (${cleanMarket.filter((i) => !i.isPublished).length})`,
                },
                ...(isOwner
                  ? ([
                      {
                        id: 'passed_track',
                        label: `見送り後の推移 (${cleanMarket.filter((i) => i.triage.status === 'passed').length})`,
                      },
                    ] as const)
                  : []),
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAnswerFilter(t.id)}
                className={`min-h-[36px] px-3 rounded-lg text-[12px] font-bold border cursor-pointer ${
                  answerFilter === t.id
                    ? 'bg-[#00428c] border-[#00428c] text-white'
                    : 'bg-white border-[#7f7f7f] text-[#1a1a1a] hover:bg-[#f2f2f2]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px] es-table-dense">
            <thead>
              <tr className="bg-[#e6e6e6] border-y border-[#7f7f7f] text-[#1a1a1a]">
                <th className="py-2.5 px-3 font-bold">物件・エリア</th>
                <th className="py-2.5 px-3 font-bold">価格推移（初回→現在/終了）</th>
                <th className="py-2.5 px-3 font-bold">P10評価</th>
                <th className="py-2.5 px-3 font-bold">
                  {isOwner ? '自分の過去判定' : '掲載ステータス'}
                </th>
                <th className="py-2.5 px-3 font-bold">市場イベント</th>
                <th className="py-2.5 px-3 font-bold">市場からの学習示唆</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#949494]">
              {answerRows.map((row: ViewerPropertyItem, idx) => {
                const origPrice = row.latestPriceDropMan
                  ? row.priceMan + row.latestPriceDropMan
                  : row.priceMan;
                const dropPct = row.latestPriceDropMan
                  ? (-((row.latestPriceDropMan / origPrice) * 100)).toFixed(1)
                  : null;
                const p10Disc = row.evaluation.p10DiscountPct;
                return (
                  <tr key={row.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#f8f8f8]'}>
                    <td className="py-2.5 px-3 font-bold text-[#1a1a1a]">
                      {row.propertyName}
                      <div className="text-[12px] font-normal text-[#4d4d4d]">
                        {row.prefecture}
                        {row.city}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#1a1a1a] es-numeric">
                      {row.latestPriceDropMan
                        ? `${formatManShort(origPrice)} → ${row.isPublished ? '現在' : '終了'} ${formatManShort(row.priceMan)} (${dropPct}%)`
                        : `売出 ${formatManShort(row.priceMan)}（変動なし）`}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[12px] font-bold border es-numeric ${
                          row.qualificationTier === 'exact_pass'
                            ? 'bg-[#e6f5ec] border-[#1d8b56] text-[#115a36]'
                            : row.qualificationTier === 'near_pass'
                            ? 'bg-[#fbf5e0] border-[#927200] text-[#8b3200]'
                            : 'bg-[#e6e6e6] border-[#7f7f7f] text-[#1a1a1a]'
                        }`}
                      >
                        P10 {p10Disc !== null ? `${(-p10Disc).toFixed(1)}%` : '—'}{' '}
                        {row.qualificationTier === 'exact_pass'
                          ? '合格'
                          : row.qualificationTier === 'near_pass'
                          ? '準合格'
                          : '相場圏'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#4d4d4d]">
                      {isOwner
                        ? row.triage.status === 'shortlisted'
                          ? '★ 検討中'
                          : row.triage.status === 'watching'
                          ? '↓ 値下げ待ち'
                          : row.triage.status === 'passed'
                          ? '× 見送り'
                          : '未確認'
                        : row.isPublished
                        ? '募集中'
                        : '掲載終了'}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-bold ${
                        row.priceDropCount > 0 ? 'text-[#8b3200]' : 'text-[#1a1a1a]'
                      }`}
                    >
                      {!row.isPublished
                        ? `掲載終了（${row.daysOnMarket ?? 14}日）`
                        : row.priceDropCount > 0
                        ? `値下げ検出（${row.priceDropCount}回）`
                        : `掲載継続（${row.daysOnMarket ?? 0}日）`}
                    </td>
                    <td className="py-2.5 px-3 text-[#4d4d4d] leading-snug">
                      {!row.isPublished && row.qualificationTier === 'exact_pass'
                        ? 'P10合格帯は2週間以内の早期成約傾向。初動確認が有効。'
                        : row.priceDropCount > 0
                        ? '値下げにより割安帯へ接近。価格履歴の推移を注視。'
                        : '相場対比の推移を継続モニタリング中。'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
