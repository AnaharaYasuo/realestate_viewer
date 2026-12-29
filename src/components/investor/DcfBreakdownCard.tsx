'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, RefreshCw } from 'lucide-react';
import {
  buildFallbackDcfBreakdown,
  resolveTerminalResidualBases,
} from '@/lib/domain/dcfFallback';
import type {
  DcfBreakdown,
  DcfBreakdownResponse,
  DcfBuildingResidualBasis,
  DcfLandResidualBasis,
  ViewerPropertyItem,
} from '@/types/estatescope';

interface DcfBreakdownCardProps {
  item: ViewerPropertyItem;
  isOwner: boolean;
  dataSource: 'live' | 'mock';
}

function fmtMan(val: number): string {
  return Math.round(val).toLocaleString('ja-JP');
}

function fmtMan1(val: number): string {
  return val.toLocaleString('ja-JP', {
    minimumFractionDigits: Math.abs(val) < 100 && val % 1 !== 0 ? 1 : 0,
    maximumFractionDigits: 1,
  });
}

function isValidEvaluationId(id: number): boolean {
  return Number.isInteger(id) && id > 0;
}

const STRUCTURE_DISPLAY_LABELS: Record<string, string> = {
  SRC: 'SRC造',
  RC: 'RC造',
  S: '重量鉄骨造(S)',
  LS: '軽量鉄骨造(LS)',
  W: '木造(W)',
};

function formatStructureLabel(code: string): string {
  return STRUCTURE_DISPLAY_LABELS[code] ?? `${code || '不明'}造`;
}

function formatLandAdjustmentFactors(lb: DcfLandResidualBasis): string[] {
  const factors: string[] = [];
  if (Math.abs(lb.scale_discount - 1) >= 0.005) {
    factors.push(`規模減価 ×${lb.scale_discount.toFixed(2)}`);
  }
  if (Math.abs(lb.road_frontage_mult - 1) >= 0.005) {
    factors.push(`接道・間口 ×${lb.road_frontage_mult.toFixed(2)}`);
  }
  if (Math.abs(lb.rights_ratio - 1) >= 0.005) {
    factors.push(`${lb.rights_label} ×${lb.rights_ratio.toFixed(2)}`);
  }
  if (Math.abs(lb.unbuildable_discount - 1) >= 0.005) {
    factors.push(`再建築不可 ×${lb.unbuildable_discount.toFixed(2)}`);
  }
  if (Math.abs(lb.effective_land_price_multiplier - 1) >= 0.005) {
    factors.push(`調整区域・地目等 ×${lb.effective_land_price_multiplier.toFixed(2)}`);
  }
  return factors;
}

function renderBuildingBasisSummary(bb: DcfBuildingResidualBasis): {
  headline: string;
  formula: string;
} {
  const structLabel = formatStructureLabel(bb.structure);
  const areaTag = bb.area_is_estimated ? `${fmtMan1(bb.area_m2)}㎡(推定)` : `${fmtMan1(bb.area_m2)}㎡`;
  const remPct = (bb.remaining_ratio_y10 * 100).toFixed(1);

  if (bb.valuation_mode === 'tochi_dev_new_build') {
    return {
      headline: `更地開発前提（${structLabel}・法定耐用${bb.lifespan_years}年・築${fmtMan1(bb.age_at_year10_years)}年時点 残存率${remPct}%）`,
      formula: `想定開発延床 ${areaTag} × 再調達単価 ${bb.replacement_unit_cost_man_per_m2.toFixed(1)}万/㎡ × ${remPct}% = ${fmtMan(bb.bldg_residual_y10_man)}万円`,
    };
  }
  if (bb.valuation_mode === 'demolition_cost') {
    const floorNote = bb.min_demolition_floor_applied
      ? `（下限${fmtMan(bb.min_demolition_cost_man)}万円適用）`
      : '';
    return {
      headline: `${structLabel}・法定耐用${bb.lifespan_years}年（現築${fmtMan1(bb.current_age_years)}年 → 10年後築${fmtMan1(bb.age_at_year10_years)}年 ≥ 耐用超過・残存0円）`,
      formula: `解体費: −max(下限${fmtMan(bb.min_demolition_cost_man)}万, 建物面積 ${areaTag} × 解体単価 ${bb.demolition_unit_cost_man_per_m2.toFixed(1)}万/㎡) = −${fmtMan(bb.demolition_cost_man)}万円${floorNote}`,
    };
  }
  if (bb.valuation_mode === 'mansion_zero_residual') {
    return {
      headline: `${structLabel}・法定耐用${bb.lifespan_years}年（現築${fmtMan1(bb.current_age_years)}年 → 10年後築${fmtMan1(bb.age_at_year10_years)}年 ≥ 耐用超過）`,
      formula: '区分所有のため単独解体費は非計上 = 0万円',
    };
  }
  return {
    headline: `${structLabel}・法定耐用${bb.lifespan_years}年（現築${fmtMan1(bb.current_age_years)}年 → 10年後築${fmtMan1(bb.age_at_year10_years)}年・残存${fmtMan1(bb.remaining_life_y10_years)}年 / 残存率${remPct}%）`,
    formula: `建物面積 ${areaTag} × 再調達単価 ${bb.replacement_unit_cost_man_per_m2.toFixed(1)}万/㎡ × 残存率 ${remPct}% = ${fmtMan(bb.bldg_residual_y10_man)}万円`,
  };
}

export default function DcfBreakdownCard({
  item,
  isOwner,
  dataSource,
}: DcfBreakdownCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [liveData, setLiveData] = useState<DcfBreakdownResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const cacheRef = useRef<Map<number, DcfBreakdownResponse>>(new Map());

  const dcfStoredMan = item.evaluation.dcfPriceMan;
  const canFetchLive = dataSource === 'live' && isValidEvaluationId(item.id);

  // Reset per-item state when switching selected property
  useEffect(() => {
    const cached = cacheRef.current.get(item.id) ?? null;
    setLiveData(cached);
    setFetchError(null);
    setLoading(false);
  }, [item.id]);

  // Fetch exact backend breakdown when accordion is opened
  useEffect(() => {
    if (!isOpen || !canFetchLive) return;
    if (cacheRef.current.has(item.id)) {
      setLiveData(cacheRef.current.get(item.id) ?? null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFetchError(null);
    fetch(`/api/backend/viewer/properties/${item.id}/dcf-breakdown`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as DcfBreakdownResponse;
      })
      .then((json) => {
        if (cancelled) return;
        if (json && json.breakdown) {
          cacheRef.current.set(item.id, json);
          setLiveData(json);
        } else {
          setFetchError('内訳データ形式が不正です');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFetchError('バックエンド実計算内訳の取得に失敗したため簡易試算を表示しています');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, canFetchLive, item.id]);

  const fallbackBreakdown = useMemo(() => buildFallbackDcfBreakdown(item), [item]);

  if (!dcfStoredMan || dcfStoredMan <= 0) {
    return null;
  }

  const breakdown: DcfBreakdown =
    liveData?.breakdown ?? item.dcfBreakdown ?? fallbackBreakdown;
  const isLiveBreakdown = Boolean(liveData?.breakdown ?? item.dcfBreakdown);

  const displayDcfMan = breakdown.dcf_theoretical_price_man || dcfStoredMan;
  const diffPct =
    item.priceMan > 0
      ? Math.round(((displayDcfMan - item.priceMan) / item.priceMan) * 100)
      : 0;

  const grossPvTotal = Math.max(1, breakdown.pv_ncf_total_man + breakdown.pv_terminal_man);
  const noiSharePct = Math.min(
    100,
    Math.max(0, Math.round((breakdown.pv_ncf_total_man / grossPvTotal) * 100))
  );
  const exitSharePct = Math.max(0, 100 - noiSharePct);

  const tv = breakdown.terminal_value;
  const { landBasis, buildingBasis } = resolveTerminalResidualBases(breakdown);
  const year1 = breakdown.yearly_cash_flows[0];
  const storedDiffMan =
    isLiveBreakdown &&
    liveData?.stored_dcf_theoretical_price_man != null &&
    Math.abs(liveData.stored_dcf_theoretical_price_man - displayDcfMan) >= 10
      ? displayDcfMan - liveData.stored_dcf_theoretical_price_man
      : null;

  return (
    <details
      open={isOpen}
      onToggle={(e) => setIsOpen((e.currentTarget as HTMLDetailsElement).open)}
      className="rounded-lg border border-[#0066be] bg-[#f0f9ff]/60 overflow-hidden"
    >
      <summary className="min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-[13px] font-bold text-[#00428c] cursor-pointer hover:bg-[#f0f9ff]">
        <span className="flex items-center gap-1.5 flex-wrap">
          <span>DCF理論価格の内訳（{fmtMan(displayDcfMan)}万円）</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
              isLiveBreakdown
                ? 'bg-[#e6f5ec] border-[#1d8b56] text-[#115a36]'
                : 'bg-[#f2f2f2] border-[#949494] text-[#4d4d4d]'
            }`}
          >
            {isLiveBreakdown ? 'バックエンド実計算' : '簡易試算'}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 shrink-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold es-numeric ${
              diffPct >= 0
                ? 'bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36]'
                : 'bg-[#fbf5e0] border border-[#927200] text-[#8b3200]'
            }`}
          >
            売出比 {diffPct >= 0 ? `+${diffPct}%` : `${diffPct}%`}
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </span>
      </summary>

      <div className="px-3 pb-3 pt-2 space-y-3 text-[12px] text-[#1a1a1a] bg-white border-t border-[#0066be]/30">
        {loading && (
          <div className="flex items-center gap-1.5 text-[11px] text-[#00428c] font-bold bg-[#f0f9ff] px-2.5 py-1.5 rounded border border-[#0066be]/40">
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>バックエンドの実計算内訳を取得中...</span>
          </div>
        )}

        {fetchError && (
          <div className="text-[11px] text-[#8b3200] bg-[#fbf5e0] border border-[#927200] px-2.5 py-1.5 rounded">
            {fetchError}
          </div>
        )}

        {storedDiffMan !== null && liveData?.stored_dcf_theoretical_price_man != null && (
          <div className="text-[11px] text-[#00428c] bg-[#f0f9ff] border border-[#0066be]/50 px-2.5 py-1.5 rounded es-numeric">
            DB保存値 {fmtMan(liveData.stored_dcf_theoretical_price_man)}万円 → 最新モデル再計算{' '}
            <strong>{fmtMan(displayDcfMan)}万円</strong>（
            {storedDiffMan >= 0 ? `+${fmtMan(storedDiffMan)}` : fmtMan(storedDiffMan)}
            万円・構造別解体費補正等を反映）
          </div>
        )}

        {/* 1. PV Composition Summary & Stacked Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold es-numeric flex-wrap gap-1">
            <span className="text-[#00428c]">
              10年純収益PV: {fmtMan(breakdown.pv_ncf_total_man)}万 ({noiSharePct}%)
            </span>
            <span className="text-[#5109ad]">
              10年後出口PV: {fmtMan(breakdown.pv_terminal_man)}万 ({exitSharePct}%)
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full overflow-hidden flex border border-[#7f7f7f]">
            <div style={{ width: `${noiSharePct}%` }} className="bg-[#00428c]" />
            <div style={{ width: `${exitSharePct}%` }} className="bg-[#5109ad]" />
          </div>
          <div className="text-[11px] text-[#4d4d4d] es-numeric flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              式: {fmtMan(breakdown.pv_ncf_total_man)}万 + {fmtMan(breakdown.pv_terminal_man)}万
              {breakdown.initial_capex_man > 0 && (
                <span className="text-[#a90000] font-bold">
                  {' '}
                  − 初期改修/開発費 {fmtMan(breakdown.initial_capex_man)}万
                </span>
              )}
              {' = '}
              <strong className="text-[#1a1a1a]">{fmtMan(displayDcfMan)}万円</strong>
            </span>
            {breakdown.land_floor_fallback_applied && (
              <span className="px-1.5 py-0.5 rounded bg-[#fbf5e0] border border-[#927200] text-[#8b3200] text-[10px] font-bold">
                土地残存65%フロア適用
              </span>
            )}
            {breakdown.unbuildable_tochi_cap_applied && (
              <span className="px-1.5 py-0.5 rounded bg-[#fdeeee] border border-[#ce0000] text-[#a90000] text-[10px] font-bold">
                再建築不可土地上限適用
              </span>
            )}
          </div>
        </div>

        {/* 2. Key Parameters Grid */}
        <div className="grid grid-cols-2 gap-2 es-numeric">
          <div className="p-2 rounded bg-[#f2f2f2] border border-[#d4d4d4]">
            <div className="text-[10px] font-bold text-[#4d4d4d]">想定満室賃料 / 初年度NCF</div>
            <div className="text-[13px] font-bold mt-0.5">
              {fmtMan1(breakdown.estimated_annual_rent_man)}万 /{' '}
              {year1 ? `${fmtMan1(year1.ncf_man)}万` : '—'}
            </div>
            <div className="text-[10px] text-[#4d4d4d] mt-0.5">
              空室 {breakdown.initial_vacancy_rate_pct.toFixed(1)}% ・ 年下落 −
              {breakdown.rent_decay_rate_pct.toFixed(2)}%
            </div>
          </div>
          <div className="p-2 rounded bg-[#f2f2f2] border border-[#d4d4d4]">
            <div className="text-[10px] font-bold text-[#4d4d4d]">期待表面 / 実質利回り</div>
            <div className="text-[13px] font-bold mt-0.5">
              {breakdown.expected_gross_yield_pct.toFixed(2)}% /{' '}
              {breakdown.expected_net_yield_pct.toFixed(2)}%
            </div>
            <div className="text-[10px] text-[#4d4d4d] mt-0.5">
              OPEX {breakdown.opex_ratio_pct.toFixed(1)}% ・ CapEx{' '}
              {breakdown.capex_ratio_pct.toFixed(1)}%
              {breakdown.annual_land_rent_man > 0
                ? ` ・ 地代 ${fmtMan1(breakdown.annual_land_rent_man)}万/年`
                : ''}
            </div>
          </div>
        </div>

        {/* 3. Terminal Value (10年後出口PV) Detailed Derivation */}
        <div className="p-2.5 rounded-lg bg-[#f8f5ff] border border-[#6f23d0]/40 space-y-1.5 es-numeric">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-bold text-[#5109ad]">
              10年後出口PV（ターミナルバリュー）の算出根拠
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                tv.adopted_basis === 'physical_floor'
                  ? 'bg-[#f1eafa] border-[#6f23d0] text-[#5109ad]'
                  : 'bg-[#f0f9ff] border-[#0066be] text-[#00428c]'
              }`}
            >
              {tv.adopted_basis === 'physical_floor'
                ? '採用: 土地・建物残存フロア'
                : '採用: 収益復帰価格'}
            </span>
          </div>

          <div className="space-y-1 text-[11px] text-[#1a1a1a]">
            <div
              className={`px-2 py-1 rounded ${
                tv.adopted_basis === 'income'
                  ? 'bg-white border border-[#0066be] font-bold'
                  : 'text-[#4d4d4d]'
              }`}
            >
              ① 収益復帰価格: 11年目NCF {fmtMan1(tv.year11_ncf_man)}万 ÷ 出口Cap{' '}
              {tv.exit_cap_rate_pct.toFixed(2)}%（+{tv.exit_spread_pct.toFixed(2)}%）× (1 −{' '}
              {tv.selling_cost_ratio_pct.toFixed(1)}%) ={' '}
              <span>{fmtMan(tv.income_tv_net_man)}万円</span>
            </div>

            <div
              className={`px-2 py-1 rounded ${
                tv.adopted_basis === 'physical_floor'
                  ? 'bg-white border border-[#6f23d0] font-bold'
                  : 'text-[#4d4d4d]'
              }`}
            >
              ② 物理残存フロア: (土地 {fmtMan(tv.land_residual_man)}万{' '}
              {tv.demolition_cost_man > 0 ? (
                <span className="text-[#a90000]">
                  − 解体費 {fmtMan(tv.demolition_cost_man)}万
                </span>
              ) : (
                <span>+ 10年後建物 {fmtMan(tv.bldg_residual_y10_man)}万</span>
              )}
              ) × {(100 - tv.selling_cost_ratio_pct).toFixed(1)}% ×{' '}
              {Math.round(tv.physical_floor_haircut_ratio * 100)}% ={' '}
              <span>{fmtMan(tv.physical_floor_haircut_tv_man)}万円</span>
            </div>

            <div className="px-2 pt-1 border-t border-[#6f23d0]/20 font-bold text-[#5109ad]">
              ③ 現在価値への割引: 採用出口価値 {fmtMan(tv.adopted_tv_man)}万 × 割引係数{' '}
              {tv.discount_factor_y10.toFixed(4)}（割引率 {breakdown.discount_rate_pct.toFixed(2)}
              %・10年）= {fmtMan(tv.pv_terminal_man)}万円
            </div>

            {(landBasis || buildingBasis) && (
              <dl className="mt-1.5 p-2 rounded bg-white border border-[#7f7f7f] space-y-2 text-[11px]">
                {landBasis && (
                  <div className="space-y-0.5">
                    <dt className="font-bold text-[#1a1a1a]">
                      10年後 土地売却価格の算出根拠（{fmtMan(landBasis.land_residual_man)}万円）
                    </dt>
                    <dd className="text-[#1a1a1a] leading-relaxed">
                      {landBasis.avg_land_price_yen_m2 > 0 ? (
                        <>
                          <div>
                            {landBasis.valuation_mode === 'mansion_land_share' ? (
                              <>
                                専有面積 {fmtMan1(landBasis.area_m2)}㎡
                                {landBasis.area_is_estimated ? '(推定)' : ''} × 敷地権持分{' '}
                                {Math.round(landBasis.mansion_land_share_ratio * 100)}%（実効{' '}
                                {fmtMan1(landBasis.effective_land_area_m2)}㎡）
                              </>
                            ) : (
                              <>
                                土地面積 {fmtMan1(landBasis.area_m2)}㎡
                                {landBasis.area_is_estimated ? '(推定)' : ''}
                              </>
                            )}{' '}
                            × 基準地価 {landBasis.land_unit_price_man_per_m2.toFixed(2)}万/㎡
                            {(() => {
                              const adjs = formatLandAdjustmentFactors(landBasis);
                              return adjs.length > 0
                                ? ` × ${adjs.join(' × ')}`
                                : `（${landBasis.rights_label}・補正なし）`;
                            })()}{' '}
                            = <strong>{fmtMan(landBasis.land_residual_man)}万円</strong>
                          </div>
                          <div className="text-[10px] text-[#4d4d4d]">
                            基準地価 {landBasis.avg_land_price_yen_m2.toLocaleString('ja-JP')}
                            円/㎡（10年後名目横ばい想定）
                          </div>
                        </>
                      ) : (
                        <div className="text-[#4d4d4d]">
                          地価単価はバックエンド実計算取得時に詳細表示（土地残存推定{' '}
                          {fmtMan(landBasis.land_residual_man)}万円）
                        </div>
                      )}
                    </dd>
                  </div>
                )}

                {buildingBasis &&
                  (() => {
                    const summary = renderBuildingBasisSummary(buildingBasis);
                    const isDemo = buildingBasis.valuation_mode === 'demolition_cost';
                    return (
                      <div className="space-y-0.5 pt-1.5 border-t border-[#d4d4d4]">
                        <dt className="font-bold text-[#1a1a1a]">
                          10年後 建物売却価格{isDemo ? '（／解体費）' : ''}の算出根拠（
                          <span className={isDemo ? 'text-[#a90000]' : ''}>
                            {isDemo
                              ? `−${fmtMan(buildingBasis.demolition_cost_man)}万円`
                              : `${fmtMan(buildingBasis.bldg_residual_y10_man)}万円`}
                          </span>
                          ）
                        </dt>
                        <dd className="text-[#1a1a1a] leading-relaxed">
                          <div className="text-[#4d4d4d]">{summary.headline}</div>
                          <div className={isDemo ? 'text-[#a90000] font-medium' : ''}>
                            {summary.formula}
                          </div>
                        </dd>
                      </div>
                    );
                  })()}

                <div className="text-[10px] text-[#4d4d4d] pt-1 border-t border-[#e6e6e6]">
                  ※上記 土地＋建物の合算額から売却諸費 {tv.selling_cost_ratio_pct.toFixed(1)}
                  %・物理残存フロア掛け目 {Math.round(tv.physical_floor_haircut_ratio * 100)}
                  %を控除した値が②物理残存フロアです。
                </div>
              </dl>
            )}
          </div>
        </div>

        {/* 4. Year-by-Year 10-Year Cash Flow Table (Nested Collapsible) */}
        {breakdown.yearly_cash_flows.length > 0 && (
          <details className="rounded border border-[#d4d4d4] bg-[#fafafa] overflow-hidden">
            <summary className="min-h-[38px] px-2.5 py-1.5 flex items-center justify-between text-[11px] font-bold text-[#00428c] cursor-pointer hover:bg-[#f2f2f2]">
              <span>1〜{breakdown.holding_years}年次キャッシュフロー推移テーブルを見る（万円）</span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            </summary>
            <div className="overflow-x-auto border-t border-[#d4d4d4] bg-white">
              <table className="w-full text-[11px] border-collapse es-numeric">
                <thead>
                  <tr className="bg-[#f2f2f2] border-b border-[#949494] text-[#4d4d4d]">
                    <th scope="col" className="py-1.5 px-1.5 text-left">年</th>
                    <th scope="col" className="py-1.5 px-1.5 text-right">満室賃料</th>
                    <th scope="col" className="py-1.5 px-1.5 text-right">空室率</th>
                    <th scope="col" className="py-1.5 px-1.5 text-right">運営費+CapEx</th>
                    <th scope="col" className="py-1.5 px-1.5 text-right">純収益(NCF)</th>
                    <th scope="col" className="py-1.5 px-1.5 text-right">割引係数</th>
                    <th scope="col" className="py-1.5 px-1.5 text-right">現在価値(PV)</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdown.yearly_cash_flows.map((row) => (
                    <tr key={row.year} className="border-b border-[#e6e6e6]">
                      <td className="py-1 px-1.5 font-bold">{row.year}年</td>
                      <td className="py-1 px-1.5 text-right">{fmtMan1(row.gross_rent_man)}</td>
                      <td className="py-1 px-1.5 text-right">{row.vacancy_rate_pct.toFixed(1)}%</td>
                      <td className="py-1 px-1.5 text-right text-[#4d4d4d]">
                        {fmtMan1(row.opex_man + row.capex_man + row.land_rent_man)}
                      </td>
                      <td className="py-1 px-1.5 text-right font-bold">{fmtMan1(row.ncf_man)}</td>
                      <td className="py-1 px-1.5 text-right text-[#4d4d4d]">
                        {row.discount_factor.toFixed(3)}
                      </td>
                      <td className="py-1 px-1.5 text-right font-bold text-[#00428c]">
                        {fmtMan1(row.pv_ncf_man)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#f0f9ff] font-bold">
                    <td className="py-1.5 px-1.5" colSpan={6}>
                      10年純収益PV 合計
                    </td>
                    <td className="py-1.5 px-1.5 text-right text-[#00428c]">
                      {fmtMan1(breakdown.pv_ncf_total_man)}万
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#4d4d4d] pt-1 border-t border-[#e6e6e6]">
          <span className="es-numeric">
            前提: {breakdown.holding_years}年保有・割引率 {breakdown.discount_rate_pct.toFixed(2)}
            %・出口Cap {tv.exit_cap_rate_pct.toFixed(2)}%・売却諸費{' '}
            {tv.selling_cost_ratio_pct.toFixed(1)}%
          </span>
          {isOwner && (
            <Link
              href="/settings/valuation"
              className="text-[#00118f] underline font-bold shrink-0"
            >
              モデル前提を見る
            </Link>
          )}
        </div>
      </div>
    </details>
  );
}
