'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, RotateCcw, Search, Star } from 'lucide-react';
import {
  COMPANY_LABELS,
  PROPERTY_TYPE_LABELS,
  type CompanyCode,
  type PropertyRecord,
  type PropertyTypeCode,
} from '@/types/realestate';
import {
  formatArea,
  formatManYen,
  formatPercent,
  getDiscountRate,
  getPrimaryArea,
  getPrimaryStationText,
  getPrimaryWalkMinutes,
  getReferenceValuation,
} from '@/lib/formatters';

export type SortKey =
  | 'discount_desc'
  | 'score_desc'
  | 'net_yield_desc'
  | 'price_asc'
  | 'price_desc'
  | 'walk_asc'
  | 'updated_desc';

interface PropertyExplorerProps {
  items: PropertyRecord[];
  loading: boolean;
  error: string | null;
  favorites: Set<string>;
  selectedId: string | null;
  onSelect: (item: PropertyRecord) => void;
  onToggleFavorite: (id: string) => void;
  onRetry: () => void;
  onFilteredChange?: (filtered: PropertyRecord[]) => void;
}

const PROPERTY_TYPE_TABS: Array<{ value: 'all' | PropertyTypeCode; label: string }> = [
  { value: 'all', label: 'すべて' },
  { value: 'mansion', label: '区分' },
  { value: 'kodate', label: '戸建' },
  { value: 'tochi', label: '土地' },
  { value: 'invest_kodate', label: '投資戸建' },
  { value: 'invest_apartment', label: '一棟アパート' },
  { value: 'invest_building', label: '一棟ビル' },
];

export default function PropertyExplorer({
  items,
  loading,
  error,
  favorites,
  selectedId,
  onSelect,
  onToggleFavorite,
  onRetry,
  onFilteredChange,
}: PropertyExplorerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [propertyType, setPropertyType] = useState<'all' | PropertyTypeCode>('all');
  const [company, setCompany] = useState<'all' | CompanyCode>('all');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [minNetYield, setMinNetYield] = useState<string>('');
  const [firstStageOnly, setFirstStageOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('discount_desc');

  const availableCompanies = useMemo(() => {
    const set = new Set<CompanyCode>();
    for (const item of items) set.add(item.company);
    return Array.from(set);
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const maxPriceNum = maxPrice ? Number(maxPrice) : null;
    const minYieldNum = minNetYield ? Number(minNetYield) : null;

    const list = items.filter((item) => {
      if (propertyType !== 'all' && item.propertyType !== propertyType) return false;
      if (company !== 'all' && item.company !== company) return false;
      if (firstStageOnly && !item.evaluation.isFirstStagePassed) return false;
      if (favoritesOnly && !favorites.has(item.id)) return false;
      if (maxPriceNum !== null && !Number.isNaN(maxPriceNum) && item.price > maxPriceNum) {
        return false;
      }
      if (
        minYieldNum !== null &&
        !Number.isNaN(minYieldNum) &&
        (item.evaluation.expectedNetYield ?? -1) < minYieldNum
      ) {
        return false;
      }
      if (q) {
        const hay = `${item.propertyName} ${item.address} ${item.traffic} ${item.madori} ${
          COMPANY_LABELS[item.company]
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      switch (sortBy) {
        case 'discount_desc':
          return (getDiscountRate(b) ?? -999) - (getDiscountRate(a) ?? -999);
        case 'score_desc':
          return (b.evaluation.totalInvestmentScore ?? -1) - (a.evaluation.totalInvestmentScore ?? -1);
        case 'net_yield_desc':
          return (b.evaluation.expectedNetYield ?? -1) - (a.evaluation.expectedNetYield ?? -1);
        case 'price_asc':
          return a.price - b.price;
        case 'price_desc':
          return b.price - a.price;
        case 'walk_asc':
          return (getPrimaryWalkMinutes(a) ?? 999) - (getPrimaryWalkMinutes(b) ?? 999);
        case 'updated_desc':
          return (Date.parse(b.updateDateTime) || 0) - (Date.parse(a.updateDateTime) || 0);
        default:
          return 0;
      }
    });

    return sorted;
  }, [
    items,
    searchQuery,
    propertyType,
    company,
    maxPrice,
    minNetYield,
    firstStageOnly,
    favoritesOnly,
    favorites,
    sortBy,
  ]);

  useEffect(() => {
    onFilteredChange?.(filteredItems);
  }, [filteredItems, onFilteredChange]);

  const summary = useMemo(() => {
    const count = filteredItems.length;
    const undervalued = filteredItems.filter((i) => (getDiscountRate(i) ?? 0) >= 10).length;
    const yields = filteredItems
      .map((i) => i.evaluation.expectedNetYield)
      .filter((v): v is number => v !== null);
    const avgNetYield = yields.length ? yields.reduce((a, b) => a + b, 0) / yields.length : null;
    const scores = filteredItems
      .map((i) => i.evaluation.totalInvestmentScore)
      .filter((v): v is number => v !== null);
    const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    return { count, undervalued, avgNetYield, avgScore };
  }, [filteredItems]);

  const activeFavoriteCount = useMemo(
    () => items.filter((item) => favorites.has(item.id)).length,
    [items, favorites]
  );

  const hasActiveFilters =
    searchQuery !== '' ||
    propertyType !== 'all' ||
    company !== 'all' ||
    maxPrice !== '' ||
    minNetYield !== '' ||
    firstStageOnly ||
    favoritesOnly;

  function resetFilters() {
    setSearchQuery('');
    setPropertyType('all');
    setCompany('all');
    setMaxPrice('');
    setMinNetYield('');
    setFirstStageOnly(false);
    setFavoritesOnly(false);
    setSortBy('discount_desc');
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip - Flat 4-column hairline grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-md divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">抽出物件数</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.count}
            <span className="ml-1 text-xs font-sans font-normal text-slate-500">
              / {items.length}件
            </span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">理論価格比 10%以上割安</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {summary.undervalued}
            <span className="ml-1 text-xs font-sans font-normal text-slate-500">件</span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">平均期待実質利回り</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatPercent(summary.avgNetYield)}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">平均総合投資スコア</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#0F4C81]">
            {summary.avgScore !== null ? summary.avgScore.toFixed(1) : '—'}
          </p>
        </div>
      </section>

      {/* Filter & Sort Controls */}
      <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented Property Type Filter */}
          <div
            role="tablist"
            aria-label="物件種別"
            className="inline-flex items-center gap-0.5 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full"
          >
            {PROPERTY_TYPE_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={propertyType === tab.value}
                onClick={() => setPropertyType(tab.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  propertyType === tab.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFirstStageOnly((v) => !v)}
              className={`h-9 px-3 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                firstStageOnly
                  ? 'border-[#0F4C81] bg-[#0F4C81]/5 text-[#0F4C81]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              一次合格のみ
            </button>
            <button
              type="button"
              onClick={() => setFavoritesOnly((v) => !v)}
              className={`h-9 px-3 text-xs font-medium rounded-md border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                favoritesOnly
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-amber-500 text-amber-500' : ''}`} />
              <span>保存済 ({activeFavoriteCount})</span>
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>リセット</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-1">
          <div className="lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="物件名・住所・駅名で検索..."
              aria-label="物件名・住所・駅名で検索"
              className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={company}
              onChange={(e) => setCompany(e.target.value as 'all' | CompanyCode)}
              aria-label="不動産会社で絞り込み"
              className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="all">会社: すべて</option>
              {availableCompanies.map((c) => (
                <option key={c} value={c}>
                  {COMPANY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <input
              type="number"
              min={0}
              step={500}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="上限価格（万円）"
              aria-label="上限価格（万円）"
              className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="lg:col-span-2">
            <input
              type="number"
              min={0}
              step={0.5}
              value={minNetYield}
              onChange={(e) => setMinNetYield(e.target.value)}
              placeholder="下限実質利回り（%）"
              aria-label="下限実質利回り（%）"
              className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="lg:col-span-2 relative">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="並び替え"
              className="w-full h-10 pl-8 pr-2 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="discount_desc">割安率が高い順</option>
              <option value="score_desc">総合投資スコア順</option>
              <option value="net_yield_desc">期待実質利回り順</option>
              <option value="price_asc">価格が安い順</option>
              <option value="price_desc">価格が高い順</option>
              <option value="walk_asc">駅徒歩が近い順</option>
              <option value="updated_desc">更新日時が新しい順</option>
            </select>
          </div>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-md px-5 py-4 flex items-center justify-between gap-4"
        >
          <p className="text-sm text-red-800">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="h-9 px-3.5 text-xs font-medium bg-white border border-red-300 text-red-800 rounded-md hover:bg-red-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            再読み込み
          </button>
        </div>
      )}

      {/* High-Density Property Data Grid */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-4 pr-2 w-10">
                  <span className="sr-only">保存</span>
                </th>
                <th className="py-3 px-3 min-w-[260px]">物件名 · 所在地 · 交通</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">掲載価格</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">ML/DCF理論価格</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">乖離率</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">実質 / 表面</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">年間CF · DSCR</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">面積 · 築年</th>
                <th className="py-3 pl-3 pr-4 text-right whitespace-nowrap">投資スコア</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="h-[62px]">
                    <td colSpan={9} className="px-4 py-3">
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-14 text-center">
                    <p className="text-sm font-medium text-slate-800">
                      条件に一致する物件が見つかりませんでした。
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      絞り込み条件を緩和するか、リセットして全件を表示してください。
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-4 h-9 px-4 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0c3d68] rounded-md cursor-pointer"
                      >
                        フィルターをリセット
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const refVal = getReferenceValuation(item);
                  const discount = getDiscountRate(item);
                  const area = getPrimaryArea(item);
                  const isFav = favorites.has(item.id);
                  const isSelected = selectedId === item.id;

                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelect(item)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#0F4C81]/[0.04]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td
                        className="py-3 pl-4 pr-2 align-top"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(item.id);
                        }}
                      >
                        <button
                          type="button"
                          aria-label={isFav ? 'お気に入り解除' : 'お気に入り登録'}
                          className="p-1 text-slate-400 hover:text-amber-500 cursor-pointer"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              isFav ? 'fill-amber-500 text-amber-500' : ''
                            }`}
                          />
                        </button>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-slate-900 leading-snug">
                          {item.propertyName}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
                          <span>{COMPANY_LABELS[item.company]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{PROPERTY_TYPE_LABELS[item.propertyType]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.address}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-600 truncate max-w-md">
                          {getPrimaryStationText(item)}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatManYen(item.price)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          積算 {formatPercent(item.evaluation.sekisanRatio, 0)}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-slate-900">{formatManYen(refVal)}</div>
                        <div className="text-[11px] text-slate-500">
                          DCF {formatManYen(item.evaluation.dcfTheoreticalPrice)}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={`font-semibold ${
                            discount !== null && discount >= 10
                              ? 'text-emerald-700'
                              : discount !== null && discount < 0
                              ? 'text-red-700'
                              : 'text-slate-800'
                          }`}
                        >
                          {discount !== null
                            ? `${discount >= 0 ? '+' : ''}${discount.toFixed(1)}%`
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {discount !== null ? (discount >= 10 ? '割安候補' : discount < 0 ? '割高' : '適正圏') : '—'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-slate-900">
                          {formatPercent(item.evaluation.expectedNetYield)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          表面 {formatPercent(item.evaluation.expectedGrossYield)}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={`font-medium ${
                            item.evaluation.cashFlow !== null && item.evaluation.cashFlow > 0
                              ? 'text-emerald-700'
                              : item.evaluation.cashFlow !== null && item.evaluation.cashFlow < 0
                              ? 'text-red-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {item.evaluation.cashFlow !== null
                            ? `${item.evaluation.cashFlow > 0 ? '+' : ''}${formatManYen(
                                item.evaluation.cashFlow
                              )}`
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          DSCR {item.evaluation.dscr !== null ? item.evaluation.dscr.toFixed(2) : '—'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-900">
                          {area.label} {formatArea(area.value)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.chikunengetsuStr || '—'} · {item.madori || '—'}
                        </div>
                      </td>

                      <td className="py-3 pl-3 pr-4 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-[#0F4C81]">
                          {item.evaluation.totalInvestmentScore !== null
                            ? item.evaluation.totalInvestmentScore.toFixed(1)
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.evaluation.isFirstStagePassed ? '一次合格' : '対象外'}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
