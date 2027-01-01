'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Layers,
  SlidersHorizontal,
  Star,
  TrendingDown,
  X,
  XCircle,
} from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import DcfBreakdownCard from '@/components/investor/DcfBreakdownCard';
import ExternalAiConsultPanel from '@/components/investor/ExternalAiConsultPanel';
import { buildExternalAiContextFromProperty } from '@/lib/domain/externalAiPrompt';
import { PREFECTURE_REGION_GROUPS } from '@/lib/domain/prefectures';
import {
  PASS_REASON_LABELS,
  PICKUP_TRACK_META,
  PICKUP_TRACK_ORDER,
  PROPERTY_CATEGORY_LABELS,
  type OfficialChannelId,
  type PassReasonCode,
  type PickupTrackId,
  type PropertyCategory,
  type SearchProfile,
  type ViewerPropertyItem,
} from '@/types/estatescope';

// Strict bundle separation: OwnerRightDiagnosisPane is dynamically chunked and ONLY loaded for Owner sessions
const OwnerRightDiagnosisPane = dynamic(
  () => import('@/components/investor/OwnerRightDiagnosisPane'),
  {
    ssr: false,
    loading: () => (
      <div className="mt-4 pt-4 border-t border-[#949494] text-[13px] text-[#4d4d4d]">
        オーナー実戦診断パネルを読み込んでいます...
      </div>
    ),
  }
);

type PublicFeedTab = 'daily_picks' | 'all' | 'new' | 'price_drops' | 'favorites';
type OwnerFeedTab = 'daily_picks' | 'unreviewed' | 'price_drops' | 'near_pass';
type SortKey = 'notified_desc' | 'p10_desc' | 'price_asc' | 'yield_desc' | 'newest';

const OFFICIAL_LENS_CHANNELS: Array<{ id: OfficialChannelId; label: string }> = [
  { id: 'p10_bargains', label: 'P10割安お宝（5%以上）' },
  { id: 'kanto_core', label: '首都圏1都3県' },
  { id: 'invest_apartment', label: '一棟アパート' },
  { id: 'high_yield_vintage', label: '築古高利回り（8.5%以上）' },
];

const KANTO_CORE_PREFS = new Set(['東京都', '神奈川県', '埼玉県', '千葉県']);
const SA_RATINGS = new Set(['S', 'AAA', 'AA', 'A']);
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

type ProfileConstraints = SearchProfile['constraints'];

function matchesProfileLocationAndPrice(item: ViewerPropertyItem, c: ProfileConstraints): boolean {
  if (c.prefectures.length > 0 && !c.prefectures.includes(item.prefecture)) return false;
  if (c.propertyTypes.length > 0 && !c.propertyTypes.includes(item.propertyType as PropertyCategory)) {
    return false;
  }
  if (c.maxPriceMan > 0 && item.priceMan > c.maxPriceMan) return false;
  if (c.minPriceMan && item.priceMan < c.minPriceMan) return false;
  return true;
}

function matchesProfileSpecsAndRisks(item: ViewerPropertyItem, c: ProfileConstraints): boolean {
  if (c.minUnits && item.units !== null && item.units < c.minUnits) return false;
  if (c.maxWalkMin && item.walkMin !== null && item.walkMin > c.maxWalkMin) return false;
  if (c.maxAgeYears && item.ageYears !== null && item.ageYears > c.maxAgeYears) return false;
  if (c.excludeUnbuildable && item.riskFlags.isUnbuildable) return false;
  if (c.excludeLeasehold && item.riskFlags.isLeasehold) return false;
  if (c.excludeRetainingWall && item.riskFlags.retainingWallRisk !== 'none') return false;
  return true;
}

function matchesSearchProfile(item: ViewerPropertyItem, preset: SearchProfile): boolean {
  return (
    matchesProfileLocationAndPrice(item, preset.constraints) &&
    matchesProfileSpecsAndRisks(item, preset.constraints)
  );
}

function toJstDateKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + JST_OFFSET_MS).toISOString().slice(0, 10);
}

function formatJstTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + JST_OFFSET_MS);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

function formatDailySectionLabel(dateKey: string): { label: string; isToday: boolean } {
  const todayKey = new Date(Date.now() + JST_OFFSET_MS).toISOString().slice(0, 10);
  const yesterdayKey = new Date(Date.now() + JST_OFFSET_MS - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const [y, m, d] = dateKey.split('-').map(Number);
  const wd = WEEKDAYS_JA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const formatted = `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')} (${wd})`;
  if (dateKey === todayKey) return { label: `本日配信 — ${formatted}`, isToday: true };
  if (dateKey === yesterdayKey) return { label: `昨日配信 — ${formatted}`, isToday: false };
  return { label: `${formatted} 配信`, isToday: false };
}

function splitAiBulletLines(raw: string | undefined): string[] {
  const trimmed = raw?.trim();
  if (!trimmed) return [];
  return trimmed
    .split(/\r?\n/)
    .map((line) => line.replace(/^(?:[\s・•\-*●]|⭕️|⚠️)+/u, '').trim())
    .filter(Boolean)
    .slice(0, 5);
}

function getRatingBadgeClass(rating: string): string {
  if (rating === 'S' || rating === 'AAA') return 'bg-[#5109ad] text-white';
  if (rating === 'AA' || rating === 'A') return 'bg-[#00428c] text-white';
  return 'bg-[#e6e6e6] text-[#1a1a1a] border border-[#949494]';
}

function buildFactualHeadline(item: ViewerPropertyItem): string {
  const loc = item.city || item.prefecture || 'エリア確認中';
  const agePart = item.ageYears !== null ? `築${item.ageYears}年` : '';
  const structPart = item.structure ? item.structure.replace(/造$/, '') : '';
  const catLabel = PROPERTY_CATEGORY_LABELS[item.propertyType as PropertyCategory] || '収益物件';
  const unitsPart = item.units ? `（全${item.units}戸）` : '';
  const cleanName = item.propertyName?.trim();
  if (cleanName && cleanName.length <= 28 && !/[!！★☆♪]/.test(cleanName)) {
    return `${loc}・${cleanName}${unitsPart}`;
  }
  return `${loc}・${agePart}${structPart}${catLabel}${unitsPart}`;
}

function buildFallbackStrengths(item: ViewerPropertyItem): string[] {
  const strengths: string[] = [];
  if ((item.evaluation.p10DiscountPct ?? 0) >= 5) {
    strengths.push(`P10保守理論価格より ${item.evaluation.p10DiscountPct?.toFixed(1)}% 割安水準`);
  }
  if ((item.grossYieldPct ?? 0) >= 8.0) {
    strengths.push(`表面利回り ${item.grossYieldPct?.toFixed(1)}% の高インカム帯`);
  }
  if (item.walkMin !== null && item.walkMin <= 10) {
    strengths.push(`${item.stationName || '最寄駅'} 徒歩${item.walkMin}分の好立地`);
  }
  if ((item.evaluation.sekisanRatioPct ?? 0) >= 80) {
    strengths.push(`積算評価比率 ${item.evaluation.sekisanRatioPct?.toFixed(0)}% で担保力良好`);
  }
  if (strengths.length === 0) {
    strengths.push('相場レンジ内での売出価格・周辺賃貸需要エリア');
  }
  return strengths.slice(0, 3);
}

function buildFallbackCautions(item: ViewerPropertyItem): string[] {
  const cautions: string[] = [];
  if (item.riskFlags.isUnbuildable) cautions.push('再建築不可・接道要件の事前確認が必要');
  if (item.riskFlags.isLeasehold) cautions.push('借地権のため地代・更新条件の確認が必要');
  if (item.riskFlags.retainingWallRisk !== 'none') cautions.push('擁壁・がけ地の安全性確認が必要');
  if ((item.ageYears ?? 0) >= 25) cautions.push(`築${item.ageYears}年のため修繕履歴・設備更新費を確認`);
  if (item.walkMin !== null && item.walkMin > 15) cautions.push(`駅徒歩${item.walkMin}分で賃貸需要の精査が必要`);
  if (cautions.length === 0) {
    cautions.push('レントロールと直近の修繕積立・運営経費の実額確認を推奨');
  }
  return cautions.slice(0, 3);
}

function getStrengthsAndCautions(item: ViewerPropertyItem): {
  strengths: string[];
  cautions: string[];
  fromAiReport: boolean;
} {
  const aiPos = splitAiBulletLines(item.aiReport?.positivePoints);
  const aiNeg = splitAiBulletLines(item.aiReport?.negativePoints);
  if (aiPos.length > 0 || aiNeg.length > 0) {
    return {
      strengths: aiPos.length > 0 ? aiPos : ['Slack日次ピックアップ選定物件（割安水準）'],
      cautions:
        aiNeg.length > 0
          ? aiNeg
          : ['レントロールと直近の修繕積立・運営経費の実額確認を推奨'],
      fromAiReport: true,
    };
  }
  return {
    strengths: buildFallbackStrengths(item),
    cautions: buildFallbackCautions(item),
    fromAiReport: false,
  };
}

function getSafeExternalHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function getItemPickupTracks(item: ViewerPropertyItem): PickupTrackId[] {
  return item.pickupTracks && item.pickupTracks.length > 0
    ? item.pickupTracks
    : ['asset_bargain'];
}

function buildPortalClusterCountMap(items: ViewerPropertyItem[]): Map<number, number> {
  const buckets = new Map<string, Set<string>>();
  for (const item of items) {
    if (item.isAnomaly) continue;
    const priceBucket = Math.round(item.priceMan / 200) * 200;
    const key = `${item.city}|${item.propertyType}|${priceBucket}`;
    const set = buckets.get(key) ?? new Set<string>();
    set.add(item.company || 'portal');
    buckets.set(key, set);
  }
  const result = new Map<number, number>();
  for (const item of items) {
    const priceBucket = Math.round(item.priceMan / 200) * 200;
    const key = `${item.city}|${item.propertyType}|${priceBucket}`;
    const uniqueCount = buckets.get(key)?.size ?? 1;
    result.set(item.id, Math.max(uniqueCount, item.priceDropCount > 0 ? 2 : 1));
  }
  return result;
}

function filterByConditionLens(
  cleanActive: ViewerPropertyItem[],
  effectiveLensValue: string,
  profiles: SearchProfile[]
): ViewerPropertyItem[] {
  if (effectiveLensValue === 'all') return cleanActive;
  if (effectiveLensValue.startsWith('preset:')) {
    const preset = profiles.find((p) => p.id === effectiveLensValue.slice(7));
    return preset ? cleanActive.filter((i) => matchesSearchProfile(i, preset)) : cleanActive;
  }
  const channelId = effectiveLensValue.slice(9) as OfficialChannelId;
  const predicates: Record<string, (i: ViewerPropertyItem) => boolean> = {
    p10_bargains: (i) => (i.evaluation.p10DiscountPct ?? -99) >= 5,
    kanto_core: (i) => KANTO_CORE_PREFS.has(i.prefecture),
    invest_apartment: (i) => i.propertyType === 'invest_apartment',
    high_yield_vintage: (i) => (i.grossYieldPct ?? 0) >= 8.5,
  };
  const fn = predicates[channelId];
  return fn ? cleanActive.filter(fn) : cleanActive;
}

function buildPrefCountMap(items: ViewerPropertyItem[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const i of items) {
    if (i.prefecture) map.set(i.prefecture, (map.get(i.prefecture) ?? 0) + 1);
  }
  return map;
}

function computeDailyPickTrackCounts(
  items: ViewerPropertyItem[]
): Record<'all' | PickupTrackId, number> {
  const counts: Record<'all' | PickupTrackId, number> = {
    all: 0,
    asset_bargain: 0,
    high_cf: 0,
    sekisan_over: 0,
    price_drop: 0,
  };
  for (const item of items) {
    if (!item.isDailyPick) continue;
    counts.all += 1;
    for (const tid of getItemPickupTracks(item)) {
      if (tid in counts) counts[tid] += 1;
    }
  }
  return counts;
}

function filterByParentTab(
  list: ViewerPropertyItem[],
  isOwner: boolean,
  ownerTab: OwnerFeedTab,
  publicTab: PublicFeedTab,
  favorites: number[]
): ViewerPropertyItem[] {
  if (isOwner) {
    const ownerPreds: Record<OwnerFeedTab, (i: ViewerPropertyItem) => boolean> = {
      daily_picks: (i) => Boolean(i.isDailyPick),
      unreviewed: (i) => i.triage.status === 'unreviewed',
      price_drops: (i) => i.priceDropCount > 0,
      near_pass: (i) => i.qualificationTier === 'near_pass',
    };
    return list.filter(ownerPreds[ownerTab]);
  }
  if (publicTab === 'all') return list;
  const publicPreds: Record<Exclude<PublicFeedTab, 'all'>, (i: ViewerPropertyItem) => boolean> = {
    daily_picks: (i) => Boolean(i.isDailyPick),
    new: (i) => (i.daysOnMarket ?? 99) <= 7,
    price_drops: (i) => i.priceDropCount > 0,
    favorites: (i) => favorites.includes(i.id),
  };
  return list.filter(publicPreds[publicTab]);
}

function compareByNotifiedDesc(a: ViewerPropertyItem, b: ViewerPropertyItem): number {
  const ta = a.slackNotifiedAt ? Date.parse(a.slackNotifiedAt) : 0;
  const tb = b.slackNotifiedAt ? Date.parse(b.slackNotifiedAt) : 0;
  if (tb !== ta) return tb - ta;
  return (b.evaluation.p10DiscountPct ?? -999) - (a.evaluation.p10DiscountPct ?? -999);
}

const SORT_COMPARATORS: Record<SortKey, (a: ViewerPropertyItem, b: ViewerPropertyItem) => number> = {
  notified_desc: compareByNotifiedDesc,
  price_asc: (a, b) => a.priceMan - b.priceMan,
  yield_desc: (a, b) => (b.grossYieldPct ?? 0) - (a.grossYieldPct ?? 0),
  newest: (a, b) => (a.daysOnMarket ?? 999) - (b.daysOnMarket ?? 999),
  p10_desc: (a, b) => (b.evaluation.p10DiscountPct ?? -999) - (a.evaluation.p10DiscountPct ?? -999),
};

function sortFeedItems(list: ViewerPropertyItem[], sortBy: SortKey): ViewerPropertyItem[] {
  return [...list].sort(SORT_COMPARATORS[sortBy]);
}

function groupDailyPickSections(
  filteredItems: ViewerPropertyItem[]
): Array<{ key: string; label: string; isToday: boolean; items: ViewerPropertyItem[] }> {
  const groups = new Map<string, ViewerPropertyItem[]>();
  const undated: ViewerPropertyItem[] = [];
  for (const item of filteredItems) {
    const key = toJstDateKey(item.slackNotifiedAt);
    if (!key) {
      undated.push(item);
    } else {
      const arr = groups.get(key) ?? [];
      arr.push(item);
      groups.set(key, arr);
    }
  }
  const orderedKeys = Array.from(groups.keys()).sort((a, b) => b.localeCompare(a));
  const sections = orderedKeys.map((k) => {
    const { label, isToday } = formatDailySectionLabel(k);
    return { key: k, label, isToday, items: groups.get(k) ?? [] };
  });
  if (undated.length > 0) {
    sections.push({
      key: 'undated',
      label: '過去のピックアップ配信物件',
      isToday: false,
      items: undated,
    });
  }
  return sections;
}

function classifyReportSectionSentiment(text: string): { label: string; cls: string } {
  const negWords = [
    'リスク', '警戒', '懸念', '注意', '必須', '課題', '制限', '浸水',
    '土砂', '私道', '旧耐震', '区域外', '減少', '割高', '修繕', '困難', '欠損', '狭小',
  ];
  const posWords = [
    '良好', '強力', '高い', '豊富', '優位', '割安', '余力', '充実',
    '安定', '堅調', '描きやすい', '圧倒的', '魅力', '好立地', '安全', '問題なし',
  ];
  const negHits = negWords.filter((w) => text.includes(w)).length;
  const posHits = posWords.filter((w) => text.includes(w)).length;
  if (negHits >= 2 && negHits > posHits) {
    return { label: '▲ 注意点あり', cls: 'bg-[#fdeeee] border border-[#ce0000] text-[#a90000]' };
  }
  if (posHits > negHits) {
    return { label: '● 良好', cls: 'bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36]' };
  }
  return { label: '◆ 要確認', cls: 'bg-[#fbf5e0] border border-[#927200] text-[#8b3200]' };
}

function PrefectureOptions({ prefCountMap }: Readonly<{ prefCountMap: Map<string, number> }>) {
  return (
    <>
      <option value="all">全エリア</option>
      {PREFECTURE_REGION_GROUPS.map((group) => (
        <optgroup key={group.region} label={group.region}>
          {group.prefectures.map((pref) => {
            const count = prefCountMap.get(pref) ?? 0;
            return (
              <option key={pref} value={pref}>
                {count > 0 ? `${pref} (${count})` : pref}
              </option>
            );
          })}
        </optgroup>
      ))}
    </>
  );
}

function FeaturedPicksCarousel({
  items,
  onSelect,
}: Readonly<{
  items: ViewerPropertyItem[];
  onSelect: (item: ViewerPropertyItem) => void;
}>) {
  const featured = items
    .filter(
      (i) =>
        !i.isAnomaly &&
        (i.isSlackNotified || SA_RATINGS.has(String(i.evaluation.investmentRating ?? '')))
    )
    .slice(0, 6);

  if (featured.length === 0) return null;

  return (
    <section aria-label="本日の注目お宝" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold text-[#1a1a1a]">
          本日の注目お宝（AI S/A・Slack厳選）
        </h2>
        <span className="text-[12px] font-bold text-[#4d4d4d] es-numeric">{featured.length}件</span>
      </div>
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {featured.map((item) => {
          const p10Pct = item.evaluation.p10DiscountPct;
          const rating = item.evaluation.investmentRating;
          return (
            <article
              key={`featured-${item.id}`}
              tabIndex={0}
              onClick={() => onSelect(item)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(item);
                }
              }}
              className="w-[272px] shrink-0 rounded-xl bg-white border border-[#7f7f7f] hover:border-[#00428c] p-3 space-y-1.5 cursor-pointer transition-colors"
            >
              <div className="flex items-center justify-between gap-1.5">
                {rating ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${getRatingBadgeClass(rating)}`}
                  >
                    AI評価 {rating}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#fffbeb] border border-[#b45309] text-[#92400e]">
                    🔥 Slack厳選
                  </span>
                )}
                {p10Pct !== null && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36] es-numeric">
                    P10 {p10Pct >= 0 ? `-${p10Pct.toFixed(1)}%` : `+${Math.abs(p10Pct).toFixed(1)}%`}
                  </span>
                )}
              </div>
              <h3 className="text-[14px] font-bold text-[#1a1a1a] leading-snug line-clamp-2">
                {buildFactualHeadline(item)}
              </h3>
              <div className="flex items-center gap-2 text-[12px] text-[#4d4d4d] es-numeric">
                <strong className="text-[14px] text-[#1a1a1a]">
                  {item.priceMan.toLocaleString('ja-JP')}万円
                </strong>
                {item.grossYieldPct !== null && (
                  <span>利回り {item.grossYieldPct.toFixed(1)}%</span>
                )}
                {item.ageYears !== null && <span>築{item.ageYears}年</span>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function getP10BadgeClass(p10Pct: number): string {
  if (p10Pct >= 5) return 'bg-[#e6f5ec] border-[#1d8b56] text-[#115a36]';
  if (p10Pct >= -5) return 'bg-[#fbf5e0] border-[#927200] text-[#8b3200]';
  return 'bg-[#e6e6e6] border-[#949494] text-[#1a1a1a]';
}

function FeedItemBadges({
  item,
  clusterCount,
}: Readonly<{ item: ViewerPropertyItem; clusterCount: number }>) {
  const p10Pct = item.evaluation.p10DiscountPct;
  const rating = item.evaluation.investmentRating;
  const notifiedLabel = formatJstTime(item.slackNotifiedAt);

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {!item.isAnomaly && item.isDailyPick && rating && (
        <span className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${getRatingBadgeClass(rating)}`}>
          AI評価 {rating}
        </span>
      )}

      {item.isAnomaly ? (
        <span className="px-2.5 py-0.5 rounded-full bg-[#fdeeee] border border-[#ce0000] text-[#a90000] text-[12px] font-bold inline-flex items-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>異常値隔離</span>
        </span>
      ) : p10Pct !== null ? (
        <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-bold es-numeric border ${getP10BadgeClass(p10Pct)}`}>
          {p10Pct >= 5 ? '割安 ' : ''}P10 {p10Pct >= 0 ? `-${p10Pct.toFixed(1)}%` : `+${Math.abs(p10Pct).toFixed(1)}%`}
        </span>
      ) : null}

      {!item.isAnomaly && item.isDailyPick && (
        <>
          {item.isSlackNotified && (
            <span
              title="Slack日次配信・AI多面鑑定済みの最上位厳選物件"
              className="px-2 py-0.5 rounded-full text-[11px] font-bold border bg-[#fffbeb] border-[#b45309] text-[#92400e]"
            >
              🔥 Slack厳選
            </span>
          )}
          {getItemPickupTracks(item).map((trackId) => {
            const meta = PICKUP_TRACK_META[trackId];
            return (
              <span
                key={trackId}
                title={meta.description}
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
              >
                {meta.shortLabel}
              </span>
            );
          })}
        </>
      )}

      {item.priceDropCount > 0 && (
        <span className="px-2 py-0.5 rounded-full bg-[#fbf5e0] border border-[#927200] text-[#8b3200] text-[12px] font-bold es-numeric inline-flex items-center gap-1">
          <TrendingDown className="w-3.5 h-3.5" />
          <span>
            値下げ
            {item.latestPriceDropMan
              ? ` -${Math.abs(item.latestPriceDropMan).toLocaleString('ja-JP')}万`
              : ` ${item.priceDropCount}回`}
          </span>
        </span>
      )}

      {clusterCount >= 2 && (
        <span className="px-2 py-0.5 rounded bg-[#e6e6e6] text-[#1a1a1a] text-[11px] font-bold inline-flex items-center gap-1">
          <Layers className="w-3 h-3" />
          <span>{clusterCount}媒体統合・最安</span>
        </span>
      )}

      {item.isDailyPick && notifiedLabel && (
        <span className="ml-auto text-[11px] text-[#4d4d4d] es-numeric">{notifiedLabel}配信</span>
      )}
    </div>
  );
}

type TriagePropertyFn = ReturnType<typeof useInvestorApp>['triageProperty'];

function FeedItemTriageActions({
  item,
  onTriage,
  onOpenPass,
}: Readonly<{
  item: ViewerPropertyItem;
  onTriage: TriagePropertyFn;
  onOpenPass: (item: ViewerPropertyItem) => void;
}>) {
  return (
    <div
      role="presentation"
      className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-[#949494]"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() =>
          void onTriage(
            item.id,
            { status: 'shortlisted', targetBidPriceMan: item.targetBidPriceMan, triggerAiBrief: true },
            `${item.propertyName} を「検討中」へ追加しました`
          )
        }
        className={`min-h-[44px] px-2 rounded-lg border text-[13px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
          item.triage.status === 'shortlisted'
            ? 'bg-[#115a36] border-[#115a36] text-white'
            : 'bg-[#e6f5ec] border-[#1d8b56] text-[#115a36] hover:bg-[#d1ecdc]'
        }`}
      >
        <Star className="w-4 h-4 shrink-0" />
        <span>検討中</span>
      </button>

      <button
        type="button"
        onClick={() =>
          void onTriage(
            item.id,
            { status: 'watching', reappearPriceMan: Math.round(item.priceMan * 0.92) },
            `${item.propertyName} を「値下げ待ち」にしました`
          )
        }
        className={`min-h-[44px] px-2 rounded-lg border text-[13px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
          item.triage.status === 'watching'
            ? 'bg-[#8b3200] border-[#8b3200] text-white'
            : 'bg-[#fbf5e0] border-[#927200] text-[#8b3200] hover:bg-[#f6e8be]'
        }`}
      >
        <Clock className="w-4 h-4 shrink-0" />
        <span>値下げ待ち</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenPass(item)}
        className={`min-h-[44px] px-2 rounded-lg border text-[13px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
          item.triage.status === 'passed'
            ? 'bg-[#1a1a1a] border-[#1a1a1a] text-white'
            : 'bg-white border-[#4d4d4d] text-[#1a1a1a] hover:bg-[#e6e6e6]'
        }`}
      >
        <XCircle className="w-4 h-4 shrink-0" />
        <span>見送り</span>
      </button>
    </div>
  );
}

function getCardBorderClass(item: ViewerPropertyItem, isSelected: boolean, isOwner: boolean): string {
  if (item.isAnomaly) return 'bg-[#fdeeee] border-[#ce0000]';
  if (isSelected) {
    return isOwner ? 'bg-[#f1eafa]/40 border-2 border-[#5109ad]' : 'bg-[#f0f9ff] border-2 border-[#00428c]';
  }
  return 'bg-white border-[#7f7f7f] hover:bg-[#f0f9ff]/40';
}

interface FeedSectionProps {
  sectionLabel: string;
  list: ViewerPropertyItem[];
  isTodayHighlight?: boolean;
  isOwner: boolean;
  selectedItemId: number | null;
  portalClusterCountMap: Map<number, number>;
  isFavorite: (id: number) => boolean;
  onSelect: (item: ViewerPropertyItem) => void;
  onToggleFavorite: (id: number) => void;
  onTriage: TriagePropertyFn;
  onOpenPass: (item: ViewerPropertyItem) => void;
}

function FeedItemSpecLine({ item }: Readonly<{ item: ViewerPropertyItem }>) {
  return (
    <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[14px] text-[#4d4d4d] es-numeric">
      <span className="font-bold text-[#1a1a1a]">{item.priceMan.toLocaleString('ja-JP')}万円</span>
      {item.evaluation.predictedPriceMan !== null && item.evaluation.predictedPriceMan > 0 && (
        <span className="text-[13px]">
          理論{' '}
          <strong className="text-[#1a1a1a]">
            {Math.round(item.evaluation.predictedPriceMan).toLocaleString('ja-JP')}万
          </strong>
        </span>
      )}
      {item.grossYieldPct !== null && (
        <span>
          利回り <strong className="text-[#1a1a1a]">{item.grossYieldPct.toFixed(1)}%</strong>
        </span>
      )}
      {item.evaluation.sekisanRatioPct !== null && (
        <span className="text-[13px]">
          積算 <strong className="text-[#1a1a1a]">{Math.round(item.evaluation.sekisanRatioPct)}%</strong>
        </span>
      )}
      {item.stationName && (
        <span className="text-[13px]">
          {item.stationName}
          {item.walkMin !== null ? ` 徒歩${item.walkMin}分` : ''}
        </span>
      )}
      {item.buildingAreaM2 && <span className="text-[13px]">建物 {item.buildingAreaM2}㎡</span>}
    </div>
  );
}

interface FeedItemCardProps {
  item: ViewerPropertyItem;
  isOwner: boolean;
  isSelected: boolean;
  clusterCount: number;
  fav: boolean;
  onSelect: (item: ViewerPropertyItem) => void;
  onToggleFavorite: (id: number) => void;
  onTriage: TriagePropertyFn;
  onOpenPass: (item: ViewerPropertyItem) => void;
}

function CardFavoriteButton({
  fav,
  onToggle,
}: Readonly<{ fav: boolean; onToggle: () => void }>) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={fav}
      className={`es-target px-3 rounded-lg border text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
        fav
          ? 'bg-[#00428c] border-[#00428c] text-white'
          : 'bg-white border-[#4d4d4d] text-[#1a1a1a] hover:bg-[#f0f9ff]'
      }`}
    >
      <Bookmark className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
      <span className="hidden sm:inline">{fav ? '保存済' : 'お気に入り'}</span>
    </button>
  );
}

function FeedItemCard({
  item,
  isOwner,
  isSelected,
  clusterCount,
  fav,
  onSelect,
  onToggleFavorite,
  onTriage,
  onOpenPass,
}: Readonly<FeedItemCardProps>) {
  return (
    <article
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className={`rounded-lg border transition-colors cursor-pointer p-3.5 ${getCardBorderClass(item, isSelected, isOwner)}`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <FeedItemBadges item={item} clusterCount={clusterCount} />
          <h3 className="text-[15px] font-bold text-[#1a1a1a] leading-snug line-clamp-2">
            {buildFactualHeadline(item)}
          </h3>
          <FeedItemSpecLine item={item} />

          {/* Owner-ONLY 1-line Danchou preview — NEVER rendered for Guest/Member */}
          {isOwner && !item.isAnomaly && item.aiReport?.danchouComment && (
            <div className="rounded bg-[#f1eafa] border border-[#6f23d0]/40 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[12px]">
              <p className="text-[#1a1a1a] truncate">
                <strong className="text-[#5109ad]">団長目利き:</strong>{' '}
                {item.aiReport.danchouComment}
              </p>
              <span className="text-[11px] font-bold text-[#5109ad] shrink-0">詳細 &gt;</span>
            </div>
          )}

          {item.isAnomaly && item.anomalyReason && (
            <p className="text-[12px] font-bold text-[#a90000]">隔離理由: {item.anomalyReason}</p>
          )}
        </div>

        {!isOwner && <CardFavoriteButton fav={fav} onToggle={() => onToggleFavorite(item.id)} />}
      </div>

      {isOwner && !item.isAnomaly && (
        <FeedItemTriageActions item={item} onTriage={onTriage} onOpenPass={onOpenPass} />
      )}
    </article>
  );
}

function FeedSection({
  sectionLabel,
  list,
  isTodayHighlight = false,
  isOwner,
  selectedItemId,
  portalClusterCountMap,
  isFavorite,
  onSelect,
  onToggleFavorite,
  onTriage,
  onOpenPass,
}: Readonly<FeedSectionProps>) {
  if (list.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 pt-1">
        {isTodayHighlight && (
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold text-white shrink-0 ${
              isOwner ? 'bg-[#5109ad]' : 'bg-[#00428c]'
            }`}
          >
            NEW
          </span>
        )}
        <span className="text-[13px] font-bold text-[#1a1a1a] whitespace-nowrap es-numeric">
          {sectionLabel}（{list.length}件）
        </span>
        <div className="flex-1 h-px bg-[#7f7f7f]" />
      </div>

      <div className="space-y-2">
        {list.map((item) => (
          <FeedItemCard
            key={item.id}
            item={item}
            isOwner={isOwner}
            isSelected={selectedItemId === item.id}
            clusterCount={portalClusterCountMap.get(item.id) ?? 1}
            fav={isFavorite(item.id)}
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
            onTriage={onTriage}
            onOpenPass={onOpenPass}
          />
        ))}
      </div>
    </div>
  );
}

function MultiFacetedReportCard({ report }: Readonly<{ report: ViewerPropertyItem['aiReport'] }>) {
  if (!report) return null;
  const geoText = [report.areaEvaluation, report.stationEvaluation, report.hazardEvaluation]
    .filter(Boolean)
    .join(' ');
  const specText = [report.propertySpecEvaluation, report.mansionMarketEvaluation, report.summary]
    .filter(Boolean)
    .join(' ');
  const exitText = report.highestAndBestUse || '';
  if (!geoText && !specText && !exitText) return null;

  const geoBadge = classifyReportSectionSentiment(geoText);
  const specBadge = classifyReportSectionSentiment(specText);
  const exitBadge = classifyReportSectionSentiment(exitText);

  return (
    <section className="rounded-lg border border-[#7f7f7f] bg-white overflow-hidden">
      <div className="px-3 py-2 bg-[#f2f2f2] border-b border-[#949494] flex items-center justify-between gap-2">
        <span className="text-[13px] font-bold text-[#1a1a1a]">
          プロフェッショナル多面鑑定レポート
        </span>
        <span className="text-[11px] font-bold text-[#4d4d4d]">Slack配信と同期</span>
      </div>

      {geoText && (
        <details open className="border-b border-[#949494]">
          <summary className="min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-[13px] font-bold text-[#1a1a1a] cursor-pointer hover:bg-[#f2f2f2]/60">
            <span className="truncate">1. 地域・駅力・ハザード評価</span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${geoBadge.cls}`}>
                {geoBadge.label}
              </span>
              <ChevronDown className="w-4 h-4 text-[#4d4d4d] shrink-0" />
            </span>
          </summary>
          <div className="px-3 pb-3 space-y-1.5 text-[13px] text-[#1a1a1a] leading-relaxed">
            {report.areaEvaluation && (
              <p><strong className="text-[#4d4d4d]">地域・需給:</strong> {report.areaEvaluation}</p>
            )}
            {report.stationEvaluation && (
              <p><strong className="text-[#4d4d4d]">駅力・交通:</strong> {report.stationEvaluation}</p>
            )}
            {report.hazardEvaluation && (
              <p><strong className="text-[#4d4d4d]">防災・地盤:</strong> {report.hazardEvaluation}</p>
            )}
          </div>
        </details>
      )}

      {specText && (
        <details className="border-b border-[#949494]">
          <summary className="min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-[13px] font-bold text-[#1a1a1a] cursor-pointer hover:bg-[#f2f2f2]/60">
            <span className="truncate">2. 物件スペック・価格歪み / 相場分析</span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${specBadge.cls}`}>
                {specBadge.label}
              </span>
              <ChevronDown className="w-4 h-4 text-[#4d4d4d] shrink-0" />
            </span>
          </summary>
          <div className="px-3 pb-3 space-y-1.5 text-[13px] text-[#1a1a1a] leading-relaxed">
            {report.propertySpecEvaluation && <p>{report.propertySpecEvaluation}</p>}
            {report.mansionMarketEvaluation && (
              <p><strong className="text-[#4d4d4d]">過去取引相場:</strong> {report.mansionMarketEvaluation}</p>
            )}
            {!report.propertySpecEvaluation && report.summary && <p>{report.summary}</p>}
          </div>
        </details>
      )}

      {exitText && (
        <details>
          <summary className="min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-[13px] font-bold text-[#1a1a1a] cursor-pointer hover:bg-[#f2f2f2]/60">
            <span className="truncate">3. 最有効使用・出口戦略</span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${exitBadge.cls}`}>
                {exitBadge.label}
              </span>
              <ChevronDown className="w-4 h-4 text-[#4d4d4d] shrink-0" />
            </span>
          </summary>
          <div className="px-3 pb-3 text-[13px] text-[#1a1a1a] leading-relaxed">{exitText}</div>
        </details>
      )}
    </section>
  );
}

function MaxFloorAreaRow({ item }: Readonly<{ item: ViewerPropertyItem }>) {
  if (!item.landAreaM2 || item.landAreaM2 <= 0 || !item.floorAreaRatioPct || item.floorAreaRatioPct <= 0) {
    return null;
  }
  const maxFloorArea = Math.round(item.landAreaM2 * (item.floorAreaRatioPct / 100));
  const rentableArea = Math.round(maxFloorArea * 0.82);
  const maxBldgArea =
    item.buildingCoveragePct && item.buildingCoveragePct > 0
      ? Math.round(item.landAreaM2 * (item.buildingCoveragePct / 100))
      : null;
  const farUtilPct =
    item.buildingAreaM2 && maxFloorArea > 0
      ? Math.round((item.buildingAreaM2 / maxFloorArea) * 100)
      : null;

  return (
    <tr>
      <th className="text-left font-bold text-[#00428c] bg-[#f0f9ff]">最大延床 / レンタブル</th>
      <td className="text-[#1a1a1a] es-numeric bg-[#f0f9ff]/40">
        <div className="font-bold text-[#00428c]">
          最大延床 {maxFloorArea.toLocaleString('ja-JP')}㎡ / レンタブル約{' '}
          {rentableArea.toLocaleString('ja-JP')}㎡
          <span className="ml-1 text-[10px] font-normal text-[#4d4d4d]">(82%)</span>
        </div>
        <div className="text-[11px] text-[#4d4d4d] mt-0.5">
          {maxBldgArea !== null && `最大建築 ${maxBldgArea.toLocaleString('ja-JP')}㎡`}
          {maxBldgArea !== null && farUtilPct !== null && ' ・ '}
          {farUtilPct !== null && `現況容積消化率 ${farUtilPct}%`}
        </div>
      </td>
    </tr>
  );
}

function PropertySpecTable({ item }: Readonly<{ item: ViewerPropertyItem }>) {
  return (
    <table className="es-table-dense border border-[#949494] bg-white">
      <tbody>
        <tr>
          <th className="text-left font-bold text-[#4d4d4d] bg-[#f2f2f2] w-[38%]">構造・築年</th>
          <td className="text-[#1a1a1a] es-numeric">
            {item.structure || '—'} / {item.ageYears !== null ? `築${item.ageYears}年` : '—'}
          </td>
        </tr>
        <tr>
          <th className="text-left font-bold text-[#4d4d4d] bg-[#f2f2f2]">最寄駅</th>
          <td className="text-[#1a1a1a] es-numeric">
            {item.stationName || '—'}
            {item.walkMin !== null ? ` 徒歩${item.walkMin}分` : ''}
          </td>
        </tr>
        <tr>
          <th className="text-left font-bold text-[#4d4d4d] bg-[#f2f2f2]">土地 / 建物面積</th>
          <td className="text-[#1a1a1a] es-numeric">
            {item.landAreaM2 ?? '—'}㎡ / {item.buildingAreaM2 ?? '—'}㎡
          </td>
        </tr>
        <tr>
          <th className="text-left font-bold text-[#4d4d4d] bg-[#f2f2f2]">建ぺい率 / 容積率</th>
          <td className="text-[#1a1a1a] es-numeric">
            <span>
              {item.buildingCoveragePct != null ? `${item.buildingCoveragePct}%` : '—'} /{' '}
              {item.floorAreaRatioPct != null ? `${item.floorAreaRatioPct}%` : '—'}
            </span>
            {item.zoning && (
              <span className="ml-1.5 text-[11px] text-[#666666] font-normal">（{item.zoning}）</span>
            )}
          </td>
        </tr>
        <MaxFloorAreaRow item={item} />
        <tr>
          <th className="text-left font-bold text-[#4d4d4d] bg-[#f2f2f2]">P10 / DCF理論</th>
          <td className="text-[#1a1a1a] es-numeric">
            {item.evaluation.p10PriceMan ? `${item.evaluation.p10PriceMan.toLocaleString('ja-JP')}万` : '—'}{' '}
            / {item.evaluation.dcfPriceMan ? `${item.evaluation.dcfPriceMan.toLocaleString('ja-JP')}万` : '—'}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

interface PropertyDetailContentProps {
  item: ViewerPropertyItem;
  isOwner: boolean;
  isGuest: boolean;
  apiMode: string;
  usedFallbackMock: boolean;
  activeProfile: SearchProfile;
  clusterCount: number;
  fav: boolean;
  onToggleFavorite: (id: number) => void;
  onOpenAuthModal: () => void;
}

function DetailDailyPickBanner({
  item,
  isOwner,
}: Readonly<{ item: ViewerPropertyItem; isOwner: boolean }>) {
  if (!item.isDailyPick) return null;
  const notifiedLabel = formatJstTime(item.slackNotifiedAt);
  return (
    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#949494]">
      <div className="flex items-center gap-1.5 flex-wrap">
        {item.evaluation.investmentRating && (
          <span
            className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${getRatingBadgeClass(item.evaluation.investmentRating)}`}
          >
            AI評価 {item.evaluation.investmentRating}
          </span>
        )}
        <span className={`text-[12px] font-bold ${isOwner ? 'text-[#5109ad]' : 'text-[#00428c]'}`}>
          日次目玉ピックアップ詳細鑑定
        </span>
        {getItemPickupTracks(item).map((trackId) => {
          const meta = PICKUP_TRACK_META[trackId];
          return (
            <span
              key={trackId}
              title={meta.description}
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
            >
              {meta.label}
            </span>
          );
        })}
      </div>
      {notifiedLabel && (
        <span className="text-[12px] text-[#4d4d4d] es-numeric shrink-0">{notifiedLabel} 配信</span>
      )}
    </div>
  );
}

function DetailPriceMetrics({ item }: Readonly<{ item: ViewerPropertyItem }>) {
  const p10 = item.evaluation.p10DiscountPct;
  const p10Text = p10 !== null ? `${p10 >= 0 ? '-' : '+'}${Math.abs(p10).toFixed(1)}%` : '—';
  const dropText = item.latestPriceDropMan
    ? `${(item.priceMan + Math.abs(item.latestPriceDropMan)).toLocaleString('ja-JP')}万 → ${item.priceMan.toLocaleString('ja-JP')}万`
    : `${item.priceMan.toLocaleString('ja-JP')}万`;

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg bg-[#f2f2f2] border border-[#949494] p-2.5">
          <div className="text-[12px] text-[#4d4d4d]">売出価格</div>
          <div className="text-[16px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
            {item.priceMan.toLocaleString('ja-JP')}万
          </div>
        </div>
        <div className="rounded-lg bg-[#f2f2f2] border border-[#949494] p-2.5">
          <div className="text-[12px] text-[#4d4d4d]">表面利回り</div>
          <div className="text-[16px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
            {item.grossYieldPct !== null ? `${item.grossYieldPct.toFixed(1)}%` : '—'}
          </div>
        </div>
        <div className="rounded-lg bg-[#e6f5ec] border border-[#1d8b56] p-2.5">
          <div className="text-[12px] text-[#115a36] font-bold">P10割安度</div>
          <div className="text-[16px] font-bold text-[#115a36] es-numeric mt-0.5">{p10Text}</div>
        </div>
      </div>

      {item.priceDropCount > 0 && (
        <div className="rounded-lg bg-[#fbf5e0] border border-[#927200] p-3 text-[13px] text-[#8b3200] flex items-center justify-between gap-2">
          <span className="font-bold inline-flex items-center gap-1.5">
            <TrendingDown className="w-4 h-4 shrink-0" />
            <span>値下げ検知（{item.priceDropCount}回）</span>
          </span>
          <span className="font-bold es-numeric">{dropText}</span>
        </div>
      )}
    </>
  );
}

function DetailActionRow({
  isOwner,
  isGuest,
  fav,
  safeHref,
  onToggleFavorite,
  onOpenAuthModal,
}: Readonly<{
  isOwner: boolean;
  isGuest: boolean;
  fav: boolean;
  safeHref: string | null;
  onToggleFavorite: () => void;
  onOpenAuthModal: () => void;
}>) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {!isOwner && (
          <button
            type="button"
            onClick={onToggleFavorite}
            className={`flex-1 min-h-[44px] px-4 rounded-lg text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
              fav
                ? 'bg-[#00428c] text-white'
                : 'bg-white border-2 border-[#00428c] text-[#00428c] hover:bg-[#f0f9ff]'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
            <span>{fav ? 'お気に入り保存済み' : 'お気に入りに保存'}</span>
          </button>
        )}
        {safeHref && (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] es-link text-[14px] font-bold inline-flex items-center gap-1.5"
          >
            <span>元掲載ページ</span>
            <ExternalLink className="w-4 h-4 shrink-0" />
          </a>
        )}
      </div>

      {isGuest && (
        <div className="rounded-lg bg-[#f0f9ff] border border-[#0066be] p-3 flex items-center justify-between gap-2">
          <span className="text-[13px] text-[#00428c] font-bold">
            無料ログインでマイ条件・お気に入りを保存できます
          </span>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="min-h-[44px] px-3 rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[13px] font-bold shrink-0 cursor-pointer"
          >
            ログイン
          </button>
        </div>
      )}
    </>
  );
}

function PropertyDetailContent({
  item,
  isOwner,
  isGuest,
  apiMode,
  usedFallbackMock,
  activeProfile,
  clusterCount,
  fav,
  onToggleFavorite,
  onOpenAuthModal,
}: Readonly<PropertyDetailContentProps>) {
  const { strengths, cautions, fromAiReport } = getStrengthsAndCautions(item);
  const safeHref = getSafeExternalHref(item.pageUrl);
  const report = item.aiReport;
  const detailAccent = isOwner ? 'owner' : 'public';

  return (
    <div className="space-y-4">
      <DetailDailyPickBanner item={item} isOwner={isOwner} />

      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 flex-wrap text-[12px] text-[#4d4d4d]">
          <span>{PROPERTY_CATEGORY_LABELS[item.propertyType as PropertyCategory] || '収益物件'}</span>
          <span aria-hidden="true">·</span>
          <span>{item.address || `${item.prefecture}${item.city}`}</span>
          {clusterCount >= 2 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-bold text-[#00428c]">{clusterCount}媒体統合・最安</span>
            </>
          )}
        </div>
        <h2 className="text-[18px] font-bold text-[#1a1a1a] leading-snug">{buildFactualHeadline(item)}</h2>
        {item.recommendationReason && (
          <p className="text-[12px] font-bold text-[#4d4d4d]">選定理由: {item.recommendationReason}</p>
        )}
      </div>

      <DetailPriceMetrics item={item} />

      {/* Owner-ONLY Danchou Practical Commentary — NEVER rendered for Guest/Member */}
      {isOwner && report?.danchouComment && (
        <div className="rounded-lg bg-[#f1eafa] border-2 border-[#6f23d0] p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-bold text-[#5109ad]">
              元祖・狼旅団 団長の辛口実戦目利き
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold">
              OWNER限定
            </span>
          </div>
          <p className="text-[13px] text-[#1a1a1a] leading-relaxed whitespace-pre-line">
            {report.danchouComment}
          </p>
        </div>
      )}

      <div className="space-y-2.5">
        <div className="rounded-lg bg-[#e6f5ec] border border-[#1d8b56] p-3 space-y-1.5">
          <div className="text-[13px] font-bold text-[#115a36] inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{fromAiReport ? '高評価ポイント（AI抽出）' : '買い材料（割安根拠）'}</span>
          </div>
          <ul className="space-y-1 text-[13px] text-[#1a1a1a] list-disc pl-4">
            {strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg bg-[#fbf5e0] border border-[#927200] p-3 space-y-1.5">
          <div className="text-[13px] font-bold text-[#8b3200] inline-flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{fromAiReport ? '物理・法的DDチェック' : '注意点・確認項目'}</span>
          </div>
          <ul className="space-y-1 text-[13px] text-[#1a1a1a] list-disc pl-4">
            {cautions.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      </div>

      <MultiFacetedReportCard report={report} />
      <PropertySpecTable item={item} />

      <DcfBreakdownCard
        item={item}
        isOwner={isOwner}
        dataSource={apiMode === 'live' && !usedFallbackMock ? 'live' : 'mock'}
      />

      <ExternalAiConsultPanel
        context={buildExternalAiContextFromProperty(item, activeProfile, isOwner)}
        accent={detailAccent}
        compact
      />

      <DetailActionRow
        isOwner={isOwner}
        isGuest={isGuest}
        fav={fav}
        safeHref={safeHref}
        onToggleFavorite={() => onToggleFavorite(item.id)}
        onOpenAuthModal={onOpenAuthModal}
      />

      {isOwner && <OwnerRightDiagnosisPane item={item} />}
    </div>
  );
}

interface TriageParentTabBarProps {
  isOwner: boolean;
  ownerTab: OwnerFeedTab;
  publicTab: PublicFeedTab;
  ownerTabDefs: Array<{ id: OwnerFeedTab; label: string; count: number }>;
  publicTabDefs: Array<{ id: PublicFeedTab; label: string; count: number }>;
  onSelectOwnerTab: (tab: OwnerFeedTab) => void;
  onSelectPublicTab: (tab: PublicFeedTab) => void;
}

function TriageParentTabBar({
  isOwner,
  ownerTab,
  publicTab,
  ownerTabDefs,
  publicTabDefs,
  onSelectOwnerTab,
  onSelectPublicTab,
}: Readonly<TriageParentTabBarProps>) {
  const gridCols = isOwner
    ? 'grid-cols-4'
    : publicTabDefs.length === 5
    ? 'grid-cols-4 sm:grid-cols-5'
    : 'grid-cols-4';

  return (
    <div
      role="tablist"
      aria-label={isOwner ? 'オーナー仕分けキュー' : '公開フィード切替'}
      className={`grid border-b border-[#e6e6e6] bg-white ${gridCols}`}
    >
      {isOwner
        ? ownerTabDefs.map((t) => {
            const active = ownerTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectOwnerTab(t.id)}
                className={`min-h-[44px] px-1.5 border-b-[3px] flex flex-col sm:flex-row items-center justify-center sm:gap-1.5 text-[12px] sm:text-[13px] font-bold transition-colors cursor-pointer ${
                  active ? 'border-[#5109ad] text-[#5109ad]' : 'border-transparent text-[#4d4d4d] hover:bg-[#f2f2f2]'
                }`}
              >
                <span className="whitespace-nowrap leading-tight">{t.label}</span>
                <span className="es-numeric text-[11px] sm:text-[12px] opacity-85 leading-tight">({t.count})</span>
              </button>
            );
          })
        : publicTabDefs.map((t) => {
            const active = publicTab === t.id;
            const hideOnMobileDuplicate = t.id === 'favorites';
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPublicTab(t.id)}
                className={`${hideOnMobileDuplicate ? 'hidden sm:flex' : 'flex'} min-h-[44px] px-1.5 border-b-[3px] flex-col sm:flex-row items-center justify-center sm:gap-1.5 text-[12px] sm:text-[13px] font-bold transition-colors cursor-pointer ${
                  active ? 'border-[#00428c] text-[#00428c]' : 'border-transparent text-[#4d4d4d] hover:bg-[#f2f2f2]'
                }`}
              >
                <span className="whitespace-nowrap leading-tight">{t.label}</span>
                <span className="es-numeric text-[11px] sm:text-[12px] opacity-85 leading-tight">({t.count})</span>
              </button>
            );
          })}
    </div>
  );
}

interface MobileFilterBottomSheetProps {
  open: boolean;
  isOwner: boolean;
  prefFilter: string;
  categoryFilter: string;
  saOnly: boolean;
  prefCountMap: Map<string, number>;
  onPrefChange: (v: string) => void;
  onCategoryChange: (v: string) => void;
  onSaOnlyChange: (v: boolean) => void;
  onClear: () => void;
  onClose: () => void;
}

function MobileFilterBottomSheet({
  open,
  isOwner,
  prefFilter,
  categoryFilter,
  saOnly,
  prefCountMap,
  onPrefChange,
  onCategoryChange,
  onSaOnlyChange,
  onClear,
  onClose,
}: Readonly<MobileFilterBottomSheetProps>) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="絞り込み・並び替えシート"
      className="sm:hidden fixed inset-0 z-50 flex items-end"
    >
      <button
        type="button"
        aria-label="背景をタップして絞り込みを閉じる"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 cursor-pointer"
      />
      <div className="relative z-10 w-full bg-white border-t-2 border-[#7f7f7f] rounded-t-2xl p-4 pb-6 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#1a1a1a]">絞り込み・並び替え</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="絞り込みを閉じる"
            className="es-target rounded-lg border border-[#949494] bg-white text-[#1a1a1a] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[#4d4d4d]">エリア（47都道府県）</span>
            <select
              aria-label="モバイルエリア絞り込み"
              value={prefFilter}
              onChange={(e) => onPrefChange(e.target.value)}
              className="w-full min-h-[44px] px-2 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a]"
            >
              <PrefectureOptions prefCountMap={prefCountMap} />
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[#4d4d4d]">物件種別</span>
            <select
              aria-label="モバイル物件種別絞り込み"
              value={categoryFilter}
              onChange={(e) => onCategoryChange(e.target.value)}
              className="w-full min-h-[44px] px-2 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a]"
            >
              <option value="all">全種別</option>
              {Object.entries(PROPERTY_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
        </div>

        {isOwner && (
          <label className="min-h-[44px] px-3 rounded-lg border border-[#1d8b56] bg-[#e6f5ec] flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-[13px] font-bold text-[#115a36]">AI評価 S / A 候補のみ</span>
            <input
              type="checkbox"
              checked={saOnly}
              onChange={(e) => onSaOnlyChange(e.target.checked)}
              className="w-5 h-5 accent-[#115a36] cursor-pointer"
            />
          </label>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={onClear}
            className="min-h-[44px] px-3 rounded-lg border border-[#949494] bg-white text-[13px] font-bold text-[#1a1a1a] cursor-pointer"
          >
            クリア
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`flex-1 min-h-[44px] px-4 rounded-lg text-white text-[13px] font-bold cursor-pointer ${
              isOwner ? 'bg-[#5109ad] hover:bg-[#3f0787]' : 'bg-[#00428c] hover:bg-[#00316a]'
            }`}
          >
            この条件で表示
          </button>
        </div>
      </div>
    </div>
  );
}

function StrategyTrackBar({
  pickupTrackFilter,
  dailyPickTrackCounts,
  onChange,
}: Readonly<{
  pickupTrackFilter: 'all' | PickupTrackId;
  dailyPickTrackCounts: Record<'all' | PickupTrackId, number>;
  onChange: (track: 'all' | PickupTrackId) => void;
}>) {
  return (
    <div
      role="group"
      aria-label="戦略トラック別日次ピックアップ切替（資産割安・高CF・高利回り・積算オーバー・値下げ・指値）"
      className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-0.5"
    >
      <button
        type="button"
        aria-pressed={pickupTrackFilter === 'all'}
        onClick={() => onChange('all')}
        className={`shrink-0 min-h-[44px] px-3 rounded-lg text-[12px] font-bold border transition-colors cursor-pointer es-numeric inline-flex items-center gap-1.5 ${
          pickupTrackFilter === 'all'
            ? 'bg-[#00428c] border-[#00428c] text-white'
            : 'bg-white border-[#7f7f7f] text-[#1a1a1a] hover:bg-[#f0f9ff]'
        }`}
      >
        <span>すべて</span>
        <span className="text-[11px] opacity-90">{dailyPickTrackCounts.all}</span>
      </button>
      {PICKUP_TRACK_ORDER.map((trackId) => {
        const meta = PICKUP_TRACK_META[trackId];
        const active = pickupTrackFilter === trackId;
        return (
          <button
            key={trackId}
            type="button"
            title={meta.description}
            aria-pressed={active}
            onClick={() => onChange(trackId)}
            className={`shrink-0 min-h-[44px] px-3 rounded-lg text-[12px] font-bold border transition-colors cursor-pointer es-numeric inline-flex items-center gap-1.5 ${
              active ? meta.activeChipClass : meta.inactiveChipClass
            }`}
          >
            <span>{meta.shortLabel}</span>
            <span className="text-[11px] opacity-90">{dailyPickTrackCounts[trackId]}</span>
          </button>
        );
      })}
    </div>
  );
}

interface PassReasonModalProps {
  target: ViewerPropertyItem | null;
  passReason: PassReasonCode;
  passMemo: string;
  onReasonChange: (code: PassReasonCode) => void;
  onMemoChange: (val: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

function PassReasonModal({
  target,
  passReason,
  passMemo,
  onReasonChange,
  onMemoChange,
  onConfirm,
  onClose,
}: Readonly<PassReasonModalProps>) {
  if (!target) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pass-modal-title"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[440px] bg-white border-2 border-[#4d4d4d] rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="pass-modal-title" className="text-[18px] font-bold text-[#1a1a1a]">
              見送り理由を記録
            </h2>
            <p className="text-[13px] text-[#4d4d4d] mt-0.5">{target.propertyName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="es-target rounded-lg border border-[#949494] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-[14px] font-bold text-[#1a1a1a]">
            主な見送り理由 <span className="text-[#a90000]">※必須</span>
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {(Object.entries(PASS_REASON_LABELS) as Array<[PassReasonCode, string]>).map(
              ([code, label]) => (
                <label
                  key={code}
                  className={`min-h-[44px] px-3 rounded-lg border flex items-center gap-2 text-[13px] font-bold cursor-pointer ${
                    passReason === code
                      ? 'bg-[#f1eafa] border-[#5109ad] text-[#5109ad]'
                      : 'bg-white border-[#949494] text-[#1a1a1a]'
                  }`}
                >
                  <input
                    type="radio"
                    name="passReason"
                    value={code}
                    checked={passReason === code}
                    onChange={() => onReasonChange(code)}
                    className="accent-[#5109ad]"
                  />
                  <span>{label}</span>
                </label>
              )
            )}
          </div>
        </fieldset>

        <label className="block space-y-1">
          <span className="text-[14px] font-bold text-[#1a1a1a]">補足メモ（任意）</span>
          <input
            type="text"
            value={passMemo}
            onChange={(e) => onMemoChange(e.target.value)}
            placeholder="例：前面道路が狭く融資不可のため見送り"
            className="w-full min-h-[44px] px-3 rounded-lg border border-[#4d4d4d] text-[14px]"
          />
        </label>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white text-[14px] font-bold cursor-pointer"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[44px] px-4 rounded-lg bg-[#1a1a1a] hover:bg-[#4d4d4d] text-white text-[14px] font-bold cursor-pointer"
          >
            見送りに確定
          </button>
        </div>
      </div>
    </div>
  );
}

interface FeedBodyViewProps {
  loadingFeed: boolean;
  totalItemsCount: number;
  filteredItems: ViewerPropertyItem[];
  isDailyPicksView: boolean;
  dailyPickSections: Array<{ key: string; label: string; isToday: boolean; items: ViewerPropertyItem[] }>;
  todayItems: ViewerPropertyItem[];
  earlierItems: ViewerPropertyItem[];
  sectionCommon: Omit<FeedSectionProps, 'sectionLabel' | 'list' | 'isTodayHighlight'>;
  onResetFilters: () => void;
}

function FeedBodyView({
  loadingFeed,
  totalItemsCount,
  filteredItems,
  isDailyPicksView,
  dailyPickSections,
  todayItems,
  earlierItems,
  sectionCommon,
  onResetFilters,
}: Readonly<FeedBodyViewProps>) {
  if (loadingFeed && totalItemsCount === 0) {
    return (
      <div className="bg-white border border-[#7f7f7f] rounded-lg p-8 text-center text-[14px] text-[#4d4d4d]">
        本日の日次割安ピックアップを読み込んでいます...
      </div>
    );
  }
  if (filteredItems.length === 0) {
    return (
      <div className="bg-white border border-[#7f7f7f] rounded-lg p-8 text-center space-y-3">
        <p className="text-[15px] font-bold text-[#1a1a1a]">
          {isDailyPicksView
            ? '現在の条件に一致する日次割安ピックアップ物件がありません'
            : '現在の条件に一致する物件がありません'}
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="min-h-[44px] px-4 rounded-lg bg-[#00428c] text-white text-[14px] font-bold cursor-pointer"
        >
          条件を解除してすべて表示
        </button>
      </div>
    );
  }
  if (isDailyPicksView) {
    return (
      <div className="space-y-4">
        <FeaturedPicksCarousel items={filteredItems} onSelect={sectionCommon.onSelect} />
        {dailyPickSections.map((sec) => (
          <div key={sec.key}>
            <FeedSection
              sectionLabel={sec.label}
              list={sec.items}
              isTodayHighlight={sec.isToday}
              {...sectionCommon}
            />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <FeedSection sectionLabel="今日・直近の新着" list={todayItems} isTodayHighlight {...sectionCommon} />
      <FeedSection sectionLabel="昨日以前の掲載物件" list={earlierItems} {...sectionCommon} />
    </div>
  );
}

interface FilterToolbarProps {
  isGuest: boolean;
  isOwner: boolean;
  effectiveLensValue: string;
  profiles: SearchProfile[];
  prefFilter: string;
  categoryFilter: string;
  saOnly: boolean;
  sortBy: SortKey;
  extraFilterCount: number;
  mobileFilterOpen: boolean;
  prefCountMap: Map<string, number>;
  onLensChange: (val: string) => void;
  onPrefChange: (val: string) => void;
  onCategoryChange: (val: string) => void;
  onSaOnlyChange: (val: boolean) => void;
  onSortChange: (val: SortKey) => void;
  onToggleMobileFilter: () => void;
}

function getLensSelectClass(effectiveLensValue: string): string {
  if (effectiveLensValue === 'all') return 'bg-white border-[#4d4d4d] text-[#1a1a1a]';
  if (effectiveLensValue.startsWith('preset:')) return 'bg-[#f1eafa] border-[#6f23d0] text-[#5109ad]';
  return 'bg-[#dcf0ff] border-[#0066be] text-[#00428c]';
}

function FilterToolbar({
  isGuest,
  isOwner,
  effectiveLensValue,
  profiles,
  prefFilter,
  categoryFilter,
  saOnly,
  sortBy,
  extraFilterCount,
  mobileFilterOpen,
  prefCountMap,
  onLensChange,
  onPrefChange,
  onCategoryChange,
  onSaOnlyChange,
  onSortChange,
  onToggleMobileFilter,
}: Readonly<FilterToolbarProps>) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="条件レンズ"
        value={effectiveLensValue}
        onChange={(e) => onLensChange(e.target.value)}
        className={`min-h-[44px] px-2.5 rounded-lg border text-[13px] font-bold cursor-pointer flex-1 min-w-[150px] sm:flex-none sm:max-w-[260px] truncate ${getLensSelectClass(effectiveLensValue)}`}
      >
        <option value="all">{isGuest ? '公式チャンネル: すべて' : '条件: すべて'}</option>
        {!isGuest && profiles.length > 0 && (
          <optgroup label="マイ条件（計算基準連動）">
            {profiles.map((p) => (
              <option key={p.id} value={`preset:${p.id}`}>
                ★ {p.name}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="公式チャンネル">
          {OFFICIAL_LENS_CHANNELS.map((ch) => (
            <option key={ch.id} value={`official:${ch.id}`}>
              {ch.label}
            </option>
          ))}
        </optgroup>
      </select>

      <select
        aria-label="エリア絞り込み"
        value={prefFilter}
        onChange={(e) => onPrefChange(e.target.value)}
        className="hidden sm:block min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a] cursor-pointer"
      >
        <PrefectureOptions prefCountMap={prefCountMap} />
      </select>

      <select
        aria-label="物件種別絞り込み"
        value={categoryFilter}
        onChange={(e) => onCategoryChange(e.target.value)}
        className="hidden sm:block min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a] cursor-pointer"
      >
        <option value="all">全種別</option>
        {Object.entries(PROPERTY_CATEGORY_LABELS).map(([k, label]) => (
          <option key={k} value={k}>{label}</option>
        ))}
      </select>

      {isOwner && (
        <label className="hidden sm:inline-flex min-h-[44px] px-2.5 rounded-lg border border-[#1d8b56] bg-[#e6f5ec] items-center gap-1.5 text-[13px] font-bold text-[#115a36] cursor-pointer whitespace-nowrap">
          <input
            type="checkbox"
            checked={saOnly}
            onChange={(e) => onSaOnlyChange(e.target.checked)}
            className="w-4 h-4 accent-[#115a36] cursor-pointer"
          />
          <span>AI S/Aのみ</span>
        </label>
      )}

      <button
        type="button"
        onClick={onToggleMobileFilter}
        aria-expanded={mobileFilterOpen}
        className={`sm:hidden min-h-[44px] px-2.5 rounded-lg border text-[13px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
          extraFilterCount > 0
            ? 'bg-[#dcf0ff] border-[#0066be] text-[#00428c]'
            : 'bg-white border-[#4d4d4d] text-[#1a1a1a]'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
        <span>{extraFilterCount > 0 ? `絞込(${extraFilterCount})` : '絞込'}</span>
      </button>

      <select
        aria-label="並び替え"
        value={sortBy}
        onChange={(e) => onSortChange(e.target.value as SortKey)}
        className="min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a] cursor-pointer sm:ml-auto shrink-0"
      >
        <option value="notified_desc">配信日順</option>
        <option value="p10_desc">P10割安度順</option>
        <option value="price_asc">価格が安い順</option>
        <option value="yield_desc">表面利回り順</option>
        <option value="newest">掲載新着順</option>
      </select>
    </div>
  );
}

function resolveEffectiveLensValue(
  activeChannel: { type: string; id: string },
  profiles: SearchProfile[]
): string {
  if (activeChannel.type === 'preset') {
    return profiles.some((p) => p.id === activeChannel.id) ? `preset:${activeChannel.id}` : 'all';
  }
  if (OFFICIAL_LENS_CHANNELS.some((c) => c.id === activeChannel.id)) {
    return `official:${activeChannel.id}`;
  }
  return 'all';
}

function resolveActiveLensLabel(effectiveLensValue: string, profiles: SearchProfile[]): string {
  if (effectiveLensValue === 'all') return 'すべて';
  if (effectiveLensValue.startsWith('preset:')) {
    const p = profiles.find((x) => x.id === effectiveLensValue.slice(7));
    return p ? `★ ${p.name}` : 'すべて';
  }
  const ch = OFFICIAL_LENS_CHANNELS.find((c) => c.id === effectiveLensValue.slice(9));
  return ch ? ch.label : 'すべて';
}

function buildFormulaSummary(opts: {
  parentLabel: string;
  effectiveLensValue: string;
  activeLensLabel: string;
  prefFilter: string;
  categoryFilter: string;
  isOwner: boolean;
  saOnly: boolean;
  isDailyPicksView: boolean;
  pickupTrackFilter: 'all' | PickupTrackId;
}): string {
  const parts = [opts.parentLabel];
  if (opts.effectiveLensValue !== 'all') parts.push(opts.activeLensLabel);
  if (opts.prefFilter !== 'all') parts.push(opts.prefFilter);
  if (opts.categoryFilter !== 'all') {
    parts.push(PROPERTY_CATEGORY_LABELS[opts.categoryFilter as PropertyCategory] || opts.categoryFilter);
  }
  if (opts.isOwner && opts.saOnly) parts.push('AI S/A');
  if (opts.isDailyPicksView && opts.pickupTrackFilter !== 'all') {
    parts.push(PICKUP_TRACK_META[opts.pickupTrackFilter].label);
  }
  return parts.join(' × ');
}

function applySecondaryFilters(
  list: ViewerPropertyItem[],
  opts: {
    isDailyPicksView: boolean;
    pickupTrackFilter: 'all' | PickupTrackId;
    prefFilter: string;
    categoryFilter: string;
    isOwner: boolean;
    saOnly: boolean;
  }
): ViewerPropertyItem[] {
  let out = list;
  if (opts.isDailyPicksView && opts.pickupTrackFilter !== 'all') {
    out = out.filter((i) => getItemPickupTracks(i).includes(opts.pickupTrackFilter as PickupTrackId));
  }
  if (opts.prefFilter !== 'all') out = out.filter((i) => i.prefecture === opts.prefFilter);
  if (opts.categoryFilter !== 'all') out = out.filter((i) => i.propertyType === opts.categoryFilter);
  if (opts.isOwner && opts.saOnly) {
    out = out.filter((i) => SA_RATINGS.has(String(i.evaluation.investmentRating ?? '')));
  }
  return out;
}

function MobileDetailSheet({
  open,
  isOwner,
  item,
  detailProps,
  onClose,
}: Readonly<{
  open: boolean;
  isOwner: boolean;
  item: ViewerPropertyItem | null;
  detailProps: Omit<PropertyDetailContentProps, 'item'>;
  onClose: () => void;
}>) {
  if (!open || !item) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="物件詳細"
      tabIndex={-1}
      className="xl:hidden fixed inset-0 z-50 bg-black/50 flex items-end"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        role="presentation"
        className="w-full max-h-[85vh] bg-white border-t-2 border-[#4d4d4d] rounded-t-xl p-4 overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#949494]">
          <span className="text-[14px] font-bold text-[#1a1a1a]">
            {isOwner ? '物件詳細・実戦診断' : '物件詳細プレビュー'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="詳細を閉じる"
            className="es-target rounded-lg border border-[#949494] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <PropertyDetailContent item={item} {...detailProps} />
      </div>
    </div>
  );
}

function buildOwnerTabDefs(lensScopedItems: ViewerPropertyItem[]) {
  return [
    { id: 'daily_picks' as OwnerFeedTab, label: '日次割安', count: lensScopedItems.filter((i) => i.isDailyPick).length },
    { id: 'unreviewed' as OwnerFeedTab, label: '未確認', count: lensScopedItems.filter((i) => i.triage.status === 'unreviewed').length },
    { id: 'price_drops' as OwnerFeedTab, label: '値下げ', count: lensScopedItems.filter((i) => i.priceDropCount > 0).length },
    { id: 'near_pass' as OwnerFeedTab, label: '指値準合格', count: lensScopedItems.filter((i) => i.qualificationTier === 'near_pass').length },
  ];
}

function buildPublicTabDefs(lensScopedItems: ViewerPropertyItem[], favorites: number[], role: string) {
  const base = [
    { id: 'daily_picks' as PublicFeedTab, label: '日次割安', count: lensScopedItems.filter((i) => i.isDailyPick).length },
    { id: 'all' as PublicFeedTab, label: 'すべて', count: lensScopedItems.length },
    { id: 'new' as PublicFeedTab, label: '新着', count: lensScopedItems.filter((i) => (i.daysOnMarket ?? 99) <= 7).length },
    { id: 'price_drops' as PublicFeedTab, label: '値下げ', count: lensScopedItems.filter((i) => i.priceDropCount > 0).length },
  ];
  if (role === 'member') {
    base.push({
      id: 'favorites' as PublicFeedTab,
      label: 'お気に入り',
      count: lensScopedItems.filter((i) => favorites.includes(i.id)).length,
    });
  }
  return base;
}

function parseChannelValue(val: string): { type: 'official'; id: OfficialChannelId } | { type: 'preset'; id: string } | null {
  if (val === 'all') return { type: 'official', id: 'all' };
  if (val.startsWith('preset:')) return { type: 'preset', id: val.slice(7) };
  if (val.startsWith('official:')) return { type: 'official', id: val.slice(9) as OfficialChannelId };
  return null;
}

function useTriageFeedData(params: {
  items: ViewerPropertyItem[];
  profiles: SearchProfile[];
  activeChannel: { type: string; id: string };
  role: string;
  isOwner: boolean;
  ownerTab: OwnerFeedTab;
  publicTab: PublicFeedTab;
  pickupTrackFilter: 'all' | PickupTrackId;
  favorites: number[];
  prefFilter: string;
  categoryFilter: string;
  saOnly: boolean;
  sortBy: SortKey;
  selectedId: number | null;
}) {
  const {
    items,
    profiles,
    activeChannel,
    role,
    isOwner,
    ownerTab,
    publicTab,
    pickupTrackFilter,
    favorites,
    prefFilter,
    categoryFilter,
    saOnly,
    sortBy,
    selectedId,
  } = params;

  const effectiveLensValue = useMemo(
    () => resolveEffectiveLensValue(activeChannel, profiles),
    [activeChannel, profiles]
  );
  const portalClusterCountMap = useMemo(() => buildPortalClusterCountMap(items), [items]);
  const cleanActive = useMemo(() => items.filter((i) => !i.isAnomaly && i.isPublished), [items]);
  const lensScopedItems = useMemo(
    () => filterByConditionLens(cleanActive, effectiveLensValue, profiles),
    [cleanActive, effectiveLensValue, profiles]
  );
  const prefCountMap = useMemo(() => buildPrefCountMap(lensScopedItems), [lensScopedItems]);
  const isDailyPicksView = (isOwner ? ownerTab : publicTab) === 'daily_picks';
  const dailyPickTrackCounts = useMemo(
    () => computeDailyPickTrackCounts(lensScopedItems),
    [lensScopedItems]
  );
  const ownerTabDefs = useMemo(() => buildOwnerTabDefs(lensScopedItems), [lensScopedItems]);
  const publicTabDefs = useMemo(
    () => buildPublicTabDefs(lensScopedItems, favorites, role),
    [lensScopedItems, favorites, role]
  );

  const filteredItems = useMemo(() => {
    const parentFiltered = filterByParentTab(lensScopedItems, isOwner, ownerTab, publicTab, favorites);
    const secondaryFiltered = applySecondaryFilters(parentFiltered, {
      isDailyPicksView,
      pickupTrackFilter,
      prefFilter,
      categoryFilter,
      isOwner,
      saOnly,
    });
    return sortFeedItems(secondaryFiltered, sortBy);
  }, [
    lensScopedItems,
    isOwner,
    ownerTab,
    publicTab,
    isDailyPicksView,
    pickupTrackFilter,
    favorites,
    prefFilter,
    categoryFilter,
    saOnly,
    sortBy,
  ]);

  const dailyPickSections = useMemo(
    () => (isDailyPicksView ? groupDailyPickSections(filteredItems) : []),
    [filteredItems, isDailyPicksView]
  );
  const todayItems = useMemo(
    () => filteredItems.filter((i) => (i.daysOnMarket ?? 10) <= 3),
    [filteredItems]
  );
  const earlierItems = useMemo(
    () => filteredItems.filter((i) => (i.daysOnMarket ?? 10) > 3),
    [filteredItems]
  );
  const selectedItem = useMemo(
    () => filteredItems.find((i) => i.id === selectedId) ?? filteredItems[0] ?? null,
    [filteredItems, selectedId]
  );
  const activeLensLabel = useMemo(
    () => resolveActiveLensLabel(effectiveLensValue, profiles),
    [effectiveLensValue, profiles]
  );

  const extraFilterCount =
    Number(prefFilter !== 'all') + Number(categoryFilter !== 'all') + Number(isOwner && saOnly);
  const activeParentLabel =
    (isOwner
      ? ownerTabDefs.find((t) => t.id === ownerTab)
      : publicTabDefs.find((t) => t.id === publicTab))?.label ?? '日次割安';
  const formulaSummary = buildFormulaSummary({
    parentLabel: activeParentLabel,
    effectiveLensValue,
    activeLensLabel,
    prefFilter,
    categoryFilter,
    isOwner,
    saOnly,
    isDailyPicksView,
    pickupTrackFilter,
  });

  return {
    effectiveLensValue,
    portalClusterCountMap,
    prefCountMap,
    isDailyPicksView,
    dailyPickTrackCounts,
    ownerTabDefs,
    publicTabDefs,
    filteredItems,
    dailyPickSections,
    todayItems,
    earlierItems,
    selectedItem,
    extraFilterCount,
    formulaSummary,
  };
}

function DesktopDetailPane({
  item,
  detailProps,
}: Readonly<{
  item: ViewerPropertyItem | null;
  detailProps: Omit<PropertyDetailContentProps, 'item'>;
}>) {
  return (
    <aside
      aria-label="物件詳細プレビュー"
      className="hidden xl:block sticky top-4 bg-white border border-[#7f7f7f] rounded-lg p-4 max-h-[calc(100vh-2rem)] overflow-y-auto"
    >
      {item ? (
        <PropertyDetailContent item={item} {...detailProps} />
      ) : (
        <p className="text-[14px] text-[#4d4d4d]">
          左の一覧から物件を選択すると詳細プレビューが表示されます。
        </p>
      )}
    </aside>
  );
}

function useSyncFeedQueryAndGuestLens(
  tabParam: string | null,
  isOwner: boolean,
  isGuest: boolean,
  activeChannelType: string,
  setPublicTab: (tab: PublicFeedTab) => void,
  setActiveChannel: (ch: { type: 'official'; id: OfficialChannelId }) => void
) {
  useEffect(() => {
    if (!isOwner && !isGuest && tabParam === 'favorites') setPublicTab('favorites');
  }, [tabParam, isOwner, isGuest, setPublicTab]);

  useEffect(() => {
    if (isGuest && activeChannelType === 'preset') {
      setActiveChannel({ type: 'official', id: 'all' });
    }
  }, [isGuest, activeChannelType, setActiveChannel]);
}

function HybridDailyFeedContent() {
  const searchParams = useSearchParams();
  const {
    role,
    isGuest,
    isOwner,
    apiMode,
    usedFallbackMock,
    openAuthModal,
    items,
    loadingFeed,
    profiles,
    activeProfile,
    activeChannel,
    setActiveChannel,
    favorites,
    isFavorite,
    toggleFavorite,
    triageProperty,
  } = useInvestorApp();

  const [publicTab, setPublicTab] = useState<PublicFeedTab>('daily_picks');
  const [ownerTab, setOwnerTab] = useState<OwnerFeedTab>('daily_picks');
  const [pickupTrackFilter, setPickupTrackFilter] = useState<'all' | PickupTrackId>('all');
  const [prefFilter, setPrefFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [saOnly, setSaOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortKey>('notified_desc');
  const [mobileFilterOpen, setMobileFilterOpen] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [passTarget, setPassTarget] = useState<ViewerPropertyItem | null>(null);
  const [passReason, setPassReason] = useState<PassReasonCode>('overpriced');
  const [passMemo, setPassMemo] = useState('');

  useSyncFeedQueryAndGuestLens(
    searchParams.get('tab'),
    isOwner,
    isGuest,
    activeChannel.type,
    setPublicTab,
    setActiveChannel
  );

  const data = useTriageFeedData({
    items,
    profiles,
    activeChannel,
    role,
    isOwner,
    ownerTab,
    publicTab,
    pickupTrackFilter,
    favorites,
    prefFilter,
    categoryFilter,
    saOnly,
    sortBy,
    selectedId,
  });

  const handleLensChange = (val: string) => {
    const parsed = parseChannelValue(val);
    if (parsed) setActiveChannel(parsed);
  };

  const handleSelectCard = (item: ViewerPropertyItem) => {
    setSelectedId(item.id);
    setMobileSheetOpen(true);
  };

  const handleConfirmPass = async () => {
    if (!passTarget) return;
    await triageProperty(
      passTarget.id,
      { status: 'passed', passReason, passReasonMemo: passMemo.trim() || undefined },
      `${passTarget.propertyName} を見送りにしました（${PASS_REASON_LABELS[passReason]}）`
    );
    setPassTarget(null);
    setPassMemo('');
  };

  const selectedIdOrZero = data.selectedItem?.id ?? 0;
  const detailSharedProps: Omit<PropertyDetailContentProps, 'item'> = {
    isOwner,
    isGuest,
    apiMode,
    usedFallbackMock,
    activeProfile,
    clusterCount: data.portalClusterCountMap.get(selectedIdOrZero) ?? 1,
    fav: isFavorite(selectedIdOrZero),
    onToggleFavorite: toggleFavorite,
    onOpenAuthModal: () => openAuthModal(),
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start">
        <div className="space-y-3 min-w-0">
          <div className="bg-white border border-[#7f7f7f] rounded-lg overflow-hidden">
            <TriageParentTabBar
              isOwner={isOwner}
              ownerTab={ownerTab}
              publicTab={publicTab}
              ownerTabDefs={data.ownerTabDefs}
              publicTabDefs={data.publicTabDefs}
              onSelectOwnerTab={setOwnerTab}
              onSelectPublicTab={setPublicTab}
            />

            <div className="bg-[#f7f7f7] p-2.5 space-y-2">
              <FilterToolbar
                isGuest={isGuest}
                isOwner={isOwner}
                effectiveLensValue={data.effectiveLensValue}
                profiles={profiles}
                prefFilter={prefFilter}
                categoryFilter={categoryFilter}
                saOnly={saOnly}
                sortBy={sortBy}
                extraFilterCount={data.extraFilterCount}
                mobileFilterOpen={mobileFilterOpen}
                prefCountMap={data.prefCountMap}
                onLensChange={handleLensChange}
                onPrefChange={setPrefFilter}
                onCategoryChange={setCategoryFilter}
                onSaOnlyChange={setSaOnly}
                onSortChange={setSortBy}
                onToggleMobileFilter={() => setMobileFilterOpen((v) => !v)}
              />

              {data.isDailyPicksView && (
                <StrategyTrackBar
                  pickupTrackFilter={pickupTrackFilter}
                  dailyPickTrackCounts={data.dailyPickTrackCounts}
                  onChange={setPickupTrackFilter}
                />
              )}

              <div className="flex items-center justify-between gap-2 text-[12px] text-[#4d4d4d] px-0.5 es-numeric">
                <span className="truncate">
                  表示: <strong className="text-[#1a1a1a]">{data.formulaSummary}</strong>
                  {isOwner && (
                    <span className="hidden sm:inline text-[#666666]">
                      {' '}· 計算基準: {activeProfile.name}
                    </span>
                  )}
                </span>
                <span className="font-bold text-[#1a1a1a] shrink-0">{data.filteredItems.length}件</span>
              </div>
            </div>
          </div>

          <FeedBodyView
            loadingFeed={loadingFeed}
            totalItemsCount={items.length}
            filteredItems={data.filteredItems}
            isDailyPicksView={data.isDailyPicksView}
            dailyPickSections={data.dailyPickSections}
            todayItems={data.todayItems}
            earlierItems={data.earlierItems}
            sectionCommon={{
              isOwner,
              selectedItemId: data.selectedItem?.id ?? null,
              portalClusterCountMap: data.portalClusterCountMap,
              isFavorite,
              onSelect: handleSelectCard,
              onToggleFavorite: toggleFavorite,
              onTriage: triageProperty,
              onOpenPass: setPassTarget,
            }}
            onResetFilters={() => {
              setPrefFilter('all');
              setCategoryFilter('all');
              setSaOnly(false);
              setActiveChannel({ type: 'official', id: 'all' });
              setPublicTab('all');
              setOwnerTab('unreviewed');
            }}
          />
        </div>

        <DesktopDetailPane item={data.selectedItem} detailProps={detailSharedProps} />
      </div>

      <MobileFilterBottomSheet
        open={mobileFilterOpen}
        isOwner={isOwner}
        prefFilter={prefFilter}
        categoryFilter={categoryFilter}
        saOnly={saOnly}
        prefCountMap={data.prefCountMap}
        onPrefChange={setPrefFilter}
        onCategoryChange={setCategoryFilter}
        onSaOnlyChange={setSaOnly}
        onClear={() => {
          setPrefFilter('all');
          setCategoryFilter('all');
          setSaOnly(false);
        }}
        onClose={() => setMobileFilterOpen(false)}
      />

      <MobileDetailSheet
        open={mobileSheetOpen}
        isOwner={isOwner}
        item={data.selectedItem}
        detailProps={detailSharedProps}
        onClose={() => setMobileSheetOpen(false)}
      />

      {isOwner && (
        <PassReasonModal
          target={passTarget}
          passReason={passReason}
          passMemo={passMemo}
          onReasonChange={setPassReason}
          onMemoChange={setPassMemo}
          onConfirm={() => void handleConfirmPass()}
          onClose={() => setPassTarget(null)}
        />
      )}
    </div>
  );
}

export default function HybridDailyFeedPage() {
  return (
    <Suspense
      fallback={
        <div className="es-card p-6 text-[14px] text-[#4d4d4d]">
          日次フィードを読み込んでいます...
        </div>
      }
    >
      <HybridDailyFeedContent />
    </Suspense>
  );
}
