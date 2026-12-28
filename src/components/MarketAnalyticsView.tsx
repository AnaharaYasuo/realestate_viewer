'use client';

import { useMemo, useState } from 'react';
import {
  COMPANY_LABELS,
  PROPERTY_TYPE_LABELS,
  type CompanyCode,
  type PropertyRecord,
  type PropertyTypeCode,
} from '@/types/realestate';
import { formatManYen, formatPercent, getDiscountRate, getReferenceValuation } from '@/lib/formatters';

interface MarketAnalyticsViewProps {
  items: PropertyRecord[];
  onSelectProperty: (item: PropertyRecord) => void;
}

interface ScatterDatum {
  id: string;
  name: string;
  price: number;
  valuation: number;
  discount: number;
  score: number;
  companyLabel: string;
  record: PropertyRecord;
}

const CHART_WIDTH = 840;
const CHART_HEIGHT = 360;
const PAD = { top: 18, right: 24, bottom: 44, left: 78 };
const PLOT_W = CHART_WIDTH - PAD.left - PAD.right;
const PLOT_H = CHART_HEIGHT - PAD.top - PAD.bottom;

export default function MarketAnalyticsView({
  items,
  onSelectProperty,
}: MarketAnalyticsViewProps) {
  const [clipOutliers, setClipOutliers] = useState(true);
  const [hovered, setHovered] = useState<ScatterDatum | null>(null);

  const { undervaluedPoints, fairOrOverPoints, maxAxis, hiddenOutlierCount, ticks } = useMemo(() => {
    const allPoints: ScatterDatum[] = [];

    for (const item of items) {
      const refVal = getReferenceValuation(item);
      if (refVal === null || refVal <= 0 || item.price <= 0) continue;
      const discount = getDiscountRate(item) ?? 0;
      allPoints.push({
        id: item.id,
        name: item.propertyName,
        price: item.price,
        valuation: refVal,
        discount,
        score: item.evaluation.totalInvestmentScore ?? 0,
        companyLabel: COMPANY_LABELS[item.company] ?? item.company,
        record: item,
      });
    }

    let axisLimit = 5000;
    if (allPoints.length > 0) {
      const combined = allPoints.flatMap((p) => [p.price, p.valuation]).sort((a, b) => a - b);
      const p95 = combined[Math.min(combined.length - 1, Math.floor(combined.length * 0.95))];
      const rawMax = combined[combined.length - 1];
      const baseMax = clipOutliers && rawMax > p95 * 1.8 ? p95 : rawMax;
      axisLimit = Math.max(1000, Math.ceil((baseMax * 1.1) / 1000) * 1000);
    }

    const under: ScatterDatum[] = [];
    const other: ScatterDatum[] = [];
    let hidden = 0;

    for (const datum of allPoints) {
      if (clipOutliers && (datum.price > axisLimit || datum.valuation > axisLimit)) {
        hidden += 1;
        continue;
      }
      if (datum.discount >= 10) {
        under.push(datum);
      } else {
        other.push(datum);
      }
    }

    const tickStep = axisLimit / 5;
    const computedTicks = Array.from({ length: 6 }, (_, i) => Math.round(tickStep * i));

    return {
      undervaluedPoints: under,
      fairOrOverPoints: other,
      maxAxis: axisLimit,
      hiddenOutlierCount: hidden,
      ticks: computedTicks,
    };
  }, [items, clipOutliers]);

  const toX = (value: number) => PAD.left + (Math.min(Math.max(value, 0), maxAxis) / maxAxis) * PLOT_W;
  const toY = (value: number) =>
    PAD.top + PLOT_H - (Math.min(Math.max(value, 0), maxAxis) / maxAxis) * PLOT_H;

  const byCompany = useMemo(() => {
    const map = new Map<
      CompanyCode,
      { count: number; discounts: number[]; yields: number[]; scores: number[] }
    >();
    for (const item of items) {
      const bucket = map.get(item.company) ?? { count: 0, discounts: [], yields: [], scores: [] };
      bucket.count += 1;
      const d = getDiscountRate(item);
      if (d !== null) bucket.discounts.push(d);
      if (item.evaluation.expectedNetYield !== null) {
        bucket.yields.push(item.evaluation.expectedNetYield);
      }
      if (item.evaluation.totalInvestmentScore !== null) {
        bucket.scores.push(item.evaluation.totalInvestmentScore);
      }
      map.set(item.company, bucket);
    }
    return Array.from(map.entries())
      .map(([code, b]) => ({
        code,
        label: COMPANY_LABELS[code],
        count: b.count,
        avgDiscount: b.discounts.length
          ? b.discounts.reduce((a, c) => a + c, 0) / b.discounts.length
          : null,
        avgYield: b.yields.length ? b.yields.reduce((a, c) => a + c, 0) / b.yields.length : null,
        avgScore: b.scores.length ? b.scores.reduce((a, c) => a + c, 0) / b.scores.length : null,
      }))
      .sort((a, b) => (b.avgDiscount ?? -999) - (a.avgDiscount ?? -999));
  }, [items]);

  const byType = useMemo(() => {
    const map = new Map<
      PropertyTypeCode,
      { count: number; prices: number[]; yields: number[]; discounts: number[] }
    >();
    for (const item of items) {
      const bucket = map.get(item.propertyType) ?? {
        count: 0,
        prices: [],
        yields: [],
        discounts: [],
      };
      bucket.count += 1;
      bucket.prices.push(item.price);
      if (item.evaluation.expectedNetYield !== null) {
        bucket.yields.push(item.evaluation.expectedNetYield);
      }
      const d = getDiscountRate(item);
      if (d !== null) bucket.discounts.push(d);
      map.set(item.propertyType, bucket);
    }
    return Array.from(map.entries()).map(([code, b]) => ({
      code,
      label: PROPERTY_TYPE_LABELS[code],
      count: b.count,
      avgPrice: b.prices.reduce((a, c) => a + c, 0) / b.prices.length,
      avgYield: b.yields.length ? b.yields.reduce((a, c) => a + c, 0) / b.yields.length : null,
      avgDiscount: b.discounts.length
        ? b.discounts.reduce((a, c) => a + c, 0) / b.discounts.length
        : null,
    }));
  }, [items]);

  const hoveredXPercent = hovered ? (toX(hovered.price) / CHART_WIDTH) * 100 : 0;
  const hoveredYPercent = hovered ? (toY(hovered.valuation) / CHART_HEIGHT) * 100 : 0;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              掲載価格 vs ML / DCF 理論価格 分布
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              斜めの適正価格基準線（y = x）より上方に位置する物件ほど理論価格に対して割安です。プロットをクリックすると詳細インスペクタを開きます。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#15803d]" />
              濃緑: 理論値比 +10%以上割安
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#0f4c81]" />
              紺: その他物件
            </span>
            <button
              type="button"
              onClick={() => setClipOutliers((v) => !v)}
              className="h-8 px-2.5 border border-slate-200 hover:bg-slate-50 rounded-md text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap"
            >
              {clipOutliers
                ? `全件スケール表示${hiddenOutlierCount > 0 ? `（外れ値 ${hiddenOutlierCount}件非表示中）` : ''}`
                : '外れ値除外（95%スケール）'}
            </button>
          </div>
        </div>

        <div className="relative h-[360px] w-full">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-full w-full select-none"
            role="img"
            aria-label="掲載価格と理論価格の散布図"
            onMouseLeave={() => setHovered(null)}
          >
            {/* Grid & Axes */}
            {ticks.map((tick) => {
              const x = toX(tick);
              const y = toY(tick);
              const label = `${tick.toLocaleString()}万`;
              return (
                <g key={tick}>
                  <line
                    x1={PAD.left}
                    y1={y}
                    x2={CHART_WIDTH - PAD.right}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={x}
                    y1={PAD.top}
                    x2={x}
                    y2={CHART_HEIGHT - PAD.bottom}
                    stroke="#e2e8f0"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={PAD.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize={11}
                    fill="#475569"
                    className="font-mono tabular-nums"
                  >
                    {label}
                  </text>
                  <text
                    x={x}
                    y={CHART_HEIGHT - PAD.bottom + 18}
                    textAnchor="middle"
                    fontSize={11}
                    fill="#475569"
                    className="font-mono tabular-nums"
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {/* Axis border lines */}
            <line
              x1={PAD.left}
              y1={CHART_HEIGHT - PAD.bottom}
              x2={CHART_WIDTH - PAD.right}
              y2={CHART_HEIGHT - PAD.bottom}
              stroke="#94a3b8"
            />
            <line
              x1={PAD.left}
              y1={PAD.top}
              x2={PAD.left}
              y2={CHART_HEIGHT - PAD.bottom}
              stroke="#94a3b8"
            />

            {/* Axis labels */}
            <text
              x={PAD.left + PLOT_W / 2}
              y={CHART_HEIGHT - 6}
              textAnchor="middle"
              fontSize={11}
              fill="#475569"
            >
              掲載価格（万円）
            </text>
            <text
              x={14}
              y={PAD.top + PLOT_H / 2}
              textAnchor="middle"
              fontSize={11}
              fill="#475569"
              transform={`rotate(-90 14 ${PAD.top + PLOT_H / 2})`}
            >
              理論価格（万円）
            </text>

            {/* Reference line y = x */}
            <line
              x1={toX(0)}
              y1={toY(0)}
              x2={toX(maxAxis)}
              y2={toY(maxAxis)}
              stroke="#94a3b8"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />

            {/* Other properties */}
            {fairOrOverPoints.map((d) => {
              const isActive = hovered?.id === d.id;
              return (
                <circle
                  key={d.id}
                  cx={toX(d.price)}
                  cy={toY(d.valuation)}
                  r={isActive ? 6.5 : 4.5}
                  fill="#0f4c81"
                  fillOpacity={isActive ? 1 : 0.78}
                  stroke={isActive ? '#ffffff' : 'none'}
                  strokeWidth={1.5}
                  className="cursor-pointer transition-all"
                  onMouseEnter={() => setHovered(d)}
                  onClick={() => onSelectProperty(d.record)}
                />
              );
            })}

            {/* Undervalued properties (+10%+) */}
            {undervaluedPoints.map((d) => {
              const isActive = hovered?.id === d.id;
              return (
                <circle
                  key={d.id}
                  cx={toX(d.price)}
                  cy={toY(d.valuation)}
                  r={isActive ? 6.5 : 4.8}
                  fill="#15803d"
                  fillOpacity={isActive ? 1 : 0.85}
                  stroke={isActive ? '#ffffff' : 'none'}
                  strokeWidth={1.5}
                  className="cursor-pointer transition-all"
                  onMouseEnter={() => setHovered(d)}
                  onClick={() => onSelectProperty(d.record)}
                />
              );
            })}
          </svg>

          {hovered && (
            <div
              className="pointer-events-none absolute z-10 w-64 bg-white border border-slate-200 rounded-md px-3.5 py-2.5 text-xs shadow-sm space-y-1"
              style={{
                left:
                  hoveredXPercent > 65
                    ? `calc(${hoveredXPercent}% - 268px)`
                    : `calc(${hoveredXPercent}% + 12px)`,
                top:
                  hoveredYPercent < 30
                    ? `calc(${hoveredYPercent}% + 12px)`
                    : `calc(${hoveredYPercent}% - 88px)`,
              }}
            >
              <p className="font-semibold text-slate-900 truncate">{hovered.name}</p>
              <p className="text-slate-500">{hovered.companyLabel}</p>
              <p className="font-mono tabular-nums text-slate-800">
                掲載: {formatManYen(hovered.price)} / 理論: {formatManYen(hovered.valuation)}
              </p>
              <p
                className={`font-mono tabular-nums font-medium ${
                  hovered.discount >= 10
                    ? 'text-emerald-700'
                    : hovered.discount < 0
                    ? 'text-red-700'
                    : 'text-slate-700'
                }`}
              >
                乖離: {hovered.discount >= 0 ? '+' : ''}
                {hovered.discount.toFixed(1)}% · スコア {hovered.score.toFixed(1)}
              </p>
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">不動産会社別サマリー</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">会社</th>
                  <th className="py-2.5 px-3 text-right font-semibold">件数</th>
                  <th className="py-2.5 px-3 text-right font-semibold">平均乖離率</th>
                  <th className="py-2.5 px-3 text-right font-semibold">平均実質利回り</th>
                  <th className="py-2.5 px-4 text-right font-semibold">平均スコア</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {byCompany.map((row) => (
                  <tr key={row.code}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{row.label}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.count}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                        (row.avgDiscount ?? 0) >= 10
                          ? 'text-emerald-700'
                          : (row.avgDiscount ?? 0) < 0
                          ? 'text-red-700'
                          : 'text-slate-800'
                      }`}
                    >
                      {row.avgDiscount !== null
                        ? `${row.avgDiscount >= 0 ? '+' : ''}${row.avgDiscount.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatPercent(row.avgYield)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#0F4C81]">
                      {row.avgScore !== null ? row.avgScore.toFixed(1) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">物件種別サマリー</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">種別</th>
                  <th className="py-2.5 px-3 text-right font-semibold">件数</th>
                  <th className="py-2.5 px-3 text-right font-semibold">平均掲載価格</th>
                  <th className="py-2.5 px-3 text-right font-semibold">平均乖離率</th>
                  <th className="py-2.5 px-4 text-right font-semibold">平均実質利回り</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {byType.map((row) => (
                  <tr key={row.code}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{row.label}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.count}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatManYen(row.avgPrice)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {row.avgDiscount !== null
                        ? `${row.avgDiscount >= 0 ? '+' : ''}${row.avgDiscount.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                      {formatPercent(row.avgYield)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
