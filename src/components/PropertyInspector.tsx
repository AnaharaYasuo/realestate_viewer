'use client';

import { useEffect } from 'react';
import { ExternalLink, Star, X } from 'lucide-react';
import {
  COMPANY_LABELS,
  PLOT_SHAPE_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyRecord,
} from '@/types/realestate';
import {
  formatArea,
  formatDateShort,
  formatManYen,
  formatPercent,
  formatYen,
  getDiscountRate,
  isSafeHttpUrl,
} from '@/lib/formatters';

interface PropertyInspectorProps {
  property: PropertyRecord | null;
  isFavorite: boolean;
  note: string;
  onToggleFavorite: (id: string) => void;
  onChangeNote: (id: string, value: string) => void;
  onClose: () => void;
}

export default function PropertyInspector({
  property,
  isFavorite,
  note,
  onToggleFavorite,
  onChangeNote,
  onClose,
}: PropertyInspectorProps) {
  useEffect(() => {
    if (!property) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [property, onClose]);

  if (!property) return null;

  const ev = property.evaluation;
  const discount = getDiscountRate(property);
  const safeExternalUrl = isSafeHttpUrl(property.pageUrl);

  const valuationRows = [
    { label: '掲載販売価格', value: property.price, tone: 'bg-slate-900' },
    { label: 'ML 一次予測価格', value: ev.firstStagePredictedPrice, tone: 'bg-slate-500' },
    { label: 'ML P10 下限予測', value: ev.firstStageP10Price, tone: 'bg-slate-400' },
    { label: 'ML 二次予測（画像込）', value: ev.secondStagePredictedPrice, tone: 'bg-[#0F4C81]' },
    { label: '10年DCF 理論価格', value: ev.dcfTheoreticalPrice, tone: 'bg-emerald-700' },
    { label: '推定積算価格', value: ev.estimatedSekisanPrice, tone: 'bg-sky-700' },
  ].filter((row): row is { label: string; value: number; tone: string } => row.value !== null);

  const maxVal = Math.max(...valuationRows.map((r) => r.value), 1);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/25"
      role="dialog"
      aria-modal="true"
      aria-label={property.propertyName}
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside className="relative w-full max-w-2xl bg-white border-l border-slate-200 h-full overflow-y-auto flex flex-col">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
              <span>{COMPANY_LABELS[property.company]}</span>
              <span aria-hidden="true">·</span>
              <span>{PROPERTY_TYPE_LABELS[property.propertyType]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">ID #{property.propertyId}</span>
              <span aria-hidden="true">·</span>
              <span>{ev.isFirstStagePassed ? '一次スクリーニング合格' : '一次スクリーニング対象外'}</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 leading-snug">
              {property.propertyName}
            </h2>
            <p className="text-xs text-slate-600">{property.address}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(property.id)}
              aria-label={isFavorite ? 'お気に入り解除' : 'お気に入り登録'}
              className={`h-9 px-3 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                isFavorite
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-amber-500 text-amber-500' : ''}`} />
              <span>{isFavorite ? '保存済' : '保存'}</span>
            </button>

            {safeExternalUrl && (
              <a
                href={property.pageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>元ページ</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="h-9 w-9 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-8">
          {/* Primary headline figures */}
          <section className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-4">
              <p className="text-xs text-slate-500">掲載価格</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatManYen(property.price)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">理論価格乖離</p>
              <p
                className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
                  discount !== null && discount >= 10
                    ? 'text-emerald-700'
                    : discount !== null && discount < 0
                    ? 'text-red-700'
                    : 'text-slate-900'
                }`}
              >
                {discount !== null ? `${discount >= 0 ? '+' : ''}${discount.toFixed(1)}%` : '—'}
              </p>
              <p className="text-[11px] text-slate-500">
                {discount !== null ? (discount >= 0 ? '理論値より割安' : '理論値より割高') : '未算出'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">期待実質利回り</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatPercent(ev.expectedNetYield)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                表面 {formatPercent(ev.expectedGrossYield)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">総合投資スコア</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0F4C81]">
                {ev.totalInvestmentScore !== null ? `${ev.totalInvestmentScore.toFixed(1)} / 100` : '—'}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                CF {ev.cashflowScore ?? '—'} · 融資 {ev.financeScore ?? '—'}
              </p>
            </div>
          </section>

          {/* ML & DCF Price Comparison */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                理論価格・積算価格比較（PropertyEvaluation）
              </h3>
              {ev.predictionUncertaintyRatio !== null && (
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  予測不確実性比率 {(ev.predictionUncertaintyRatio * 100).toFixed(1)}%
                </span>
              )}
            </div>
            <div className="space-y-2.5 pt-1">
              {valuationRows.map((row) => {
                const widthPct = Math.max(8, Math.min(100, (row.value / maxVal) * 100));
                return (
                  <div key={row.label} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <span className="col-span-4 text-slate-600 truncate">{row.label}</span>
                    <div className="col-span-5 h-2 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className={`h-full ${row.tone}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <span className="col-span-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatManYen(row.value)}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Financial Simulation */}
          <section className="space-y-3 border-t border-slate-200 pt-6">
            <h3 className="text-sm font-semibold text-slate-900">融資・収支シミュレーション</h3>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4 text-xs">
              <div>
                <dt className="text-slate-500">年間営業純利益（NOI）</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {formatManYen(ev.netOperatingIncome)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">年間元利金返済額（ADS）</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {formatManYen(ev.debtService)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">年間手残りキャッシュフロー</dt>
                <dd
                  className={`mt-0.5 font-mono tabular-nums text-sm font-semibold ${
                    ev.cashFlow !== null && ev.cashFlow > 0
                      ? 'text-emerald-700'
                      : ev.cashFlow !== null && ev.cashFlow < 0
                      ? 'text-red-700'
                      : 'text-slate-900'
                  }`}
                >
                  {ev.cashFlow !== null
                    ? `${ev.cashFlow > 0 ? '+' : ''}${formatManYen(ev.cashFlow)}`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">DSCR（返済余裕率）</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {ev.dscr !== null ? ev.dscr.toFixed(2) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">CoC（自己資金配当率）</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {formatPercent(ev.cocReturn)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">積算価格比率</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {formatPercent(ev.sekisanRatio, 1)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">推定適正年間賃料</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-sm font-medium text-slate-800">
                  {formatYen(ev.estimatedAnnualRent)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">月額地代 / 地代負債PV</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-sm font-medium text-slate-800">
                  {ev.monthlyLandRent
                    ? `${formatYen(ev.monthlyLandRent)} / ${formatManYen(ev.landRentLiability)}`
                    : '所有権（地代なし）'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">掲載想定年間賃料</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-sm font-medium text-slate-800">
                  {formatYen(property.annualRent)}
                </dd>
              </div>
            </dl>
          </section>

          {/* Basic Specs & Access */}
          <section className="space-y-3 border-t border-slate-200 pt-6">
            <h3 className="text-sm font-semibold text-slate-900">基本スペック・交通アクセス</h3>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3.5 text-xs">
              <div>
                <dt className="text-slate-500">専有面積</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {formatArea(property.senyuMenseki)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">土地面積</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {formatArea(property.tochiMenseki)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">建物面積</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {formatArea(property.tatemonoMenseki)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">間取り / 構造</dt>
                <dd className="mt-0.5 text-slate-900">
                  {property.madori || '—'} · {property.kouzou || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">築年月 / 所在階</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {property.chikunengetsuStr || '—'} · {property.kaisu || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">管理費 / 修繕積立金</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {property.kanrihi || property.syuzenTsumitate
                    ? `${formatYen(property.kanrihi)} / ${formatYen(property.syuzenTsumitate)}`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">現況</dt>
                <dd className="mt-0.5 text-slate-900">{property.currentStatus || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">登録日 / 最終更新</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {formatDateShort(property.inputDate)} · {formatDateShort(property.updateDateTime)}
                </dd>
              </div>
            </dl>

            <div className="pt-2 space-y-1 text-xs text-slate-700">
              <p className="text-slate-500">登録路線（TransportationMixin）</p>
              {property.routes.length > 0 ? (
                <ul className="space-y-1">
                  {property.routes.map((r, i) => (
                    <li key={`${r.railway}-${r.station}-${i}`} className="font-mono tabular-nums">
                      路線{i + 1}: {r.railway} {r.station}駅
                      {r.walkMinute !== null ? ` 徒歩${r.walkMinute}分` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{property.traffic || '—'}</p>
              )}
            </div>
          </section>

          {/* Vision / Plot Shape / Maintenance */}
          <section className="space-y-3 border-t border-slate-200 pt-6">
            <h3 className="text-sm font-semibold text-slate-900">画像解析・土地形状評価</h3>
            <div className="grid grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-slate-500">内装スコア</p>
                <p className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {ev.interiorScore !== null ? `${ev.interiorScore.toFixed(1)} / 5.0` : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">間取りスコア</p>
                <p className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {ev.layoutScore !== null ? `${ev.layoutScore.toFixed(1)} / 5.0` : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">外観メンテナンス</p>
                <p className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {ev.maintenanceScore !== null ? `${ev.maintenanceScore.toFixed(1)} / 5.0` : '—'}
                </p>
              </div>
            </div>
            <div className="text-xs text-slate-700 space-y-1.5 leading-relaxed">
              <p>
                <span className="text-slate-500">土地形状: </span>
                <span className="font-medium text-slate-900">
                  {PLOT_SHAPE_LABELS[ev.plotShapeType]}
                </span>
                {ev.frontageLengthEst !== null && (
                  <span className="font-mono tabular-nums text-slate-600">
                    {' '}
                    · 推定間口 {ev.frontageLengthEst.toFixed(1)}m
                  </span>
                )}
                {ev.shadowAreaRatio !== null && (
                  <span className="font-mono tabular-nums text-slate-600">
                    {' '}
                    · かげ地割合 {(ev.shadowAreaRatio * 100).toFixed(0)}%
                  </span>
                )}
              </p>
              {ev.plotShapeDescription && <p className="text-slate-600">{ev.plotShapeDescription}</p>}
              {ev.maintenanceComment && (
                <p className="text-slate-600">
                  <span className="text-slate-500">所見: </span>
                  {ev.maintenanceComment}
                </p>
              )}
            </div>
          </section>

          {/* Area Context */}
          {(property.municipalPotential || property.stationPotential) && (
            <section className="space-y-3 border-t border-slate-200 pt-6">
              <h3 className="text-sm font-semibold text-slate-900">
                自治体・駅ポテンシャル（マスタ結合）
              </h3>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                {property.municipalPotential && (
                  <>
                    <div>
                      <dt className="text-slate-500">人口増減率</dt>
                      <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                        {property.municipalPotential.populationGrowthRate >= 0 ? '+' : ''}
                        {property.municipalPotential.populationGrowthRate.toFixed(2)}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">平均所得（1人当り）</dt>
                      <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                        {property.municipalPotential.averageIncome.toLocaleString('ja-JP')}千円
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">人口密度</dt>
                      <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                        {property.municipalPotential.populationDensity
                          ? `${property.municipalPotential.populationDensity.toLocaleString('ja-JP')}人/㎢`
                          : '—'}
                      </dd>
                    </div>
                  </>
                )}
                {property.stationPotential && (
                  <div>
                    <dt className="text-slate-500">
                      {property.stationPotential.stationName}駅 乗降客数
                    </dt>
                    <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                      {property.stationPotential.passengerVolume.toLocaleString('ja-JP')}人/日
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          )}

          {/* Private Watchlist Memo */}
          <section className="space-y-2 border-t border-slate-200 pt-6">
            <label
              htmlFor="property-memo"
              className="block text-sm font-semibold text-slate-900"
            >
              検討メモ（ブラウザ内保存）
            </label>
            <textarea
              id="property-memo"
              rows={3}
              value={note}
              onChange={(e) => onChangeNote(property.id, e.target.value)}
              placeholder="現地確認ポイント、融資打診条件、指値目安などを記録..."
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/20 focus:border-[#0F4C81]"
            />
          </section>
        </div>
      </aside>
    </div>
  );
}
