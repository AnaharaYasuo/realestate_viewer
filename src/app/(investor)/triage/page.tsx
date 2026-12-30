'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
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

// Official condition channels (deduplicated against parent queue tabs: daily_picks & price_drops removed)
const OFFICIAL_LENS_CHANNELS: Array<{ id: OfficialChannelId; label: string }> = [
  { id: 'p10_bargains', label: 'P10割安お宝（5%以上）' },
  { id: 'kanto_core', label: '首都圏1都3県' },
  { id: 'invest_apartment', label: '一棟アパート' },
  { id: 'high_yield_vintage', label: '築古高利回り（8.5%以上）' },
];

const KANTO_CORE_PREFS = new Set(['東京都', '神奈川県', '埼玉県', '千葉県']);

function matchesSearchProfile(item: ViewerPropertyItem, preset: SearchProfile): boolean {
  const c = preset.constraints;
  if (c.prefectures.length > 0 && !c.prefectures.includes(item.prefecture)) {
    return false;
  }
  if (c.propertyTypes.length > 0 && !c.propertyTypes.includes(item.propertyType as PropertyCategory)) {
    return false;
  }
  if (c.maxPriceMan > 0 && item.priceMan > c.maxPriceMan) {
    return false;
  }
  if (c.minPriceMan && item.priceMan < c.minPriceMan) {
    return false;
  }
  if (c.minUnits && item.units !== null && item.units < c.minUnits) {
    return false;
  }
  if (c.maxWalkMin && item.walkMin !== null && item.walkMin > c.maxWalkMin) {
    return false;
  }
  if (c.maxAgeYears && item.ageYears !== null && item.ageYears > c.maxAgeYears) {
    return false;
  }
  if (c.excludeUnbuildable && item.riskFlags.isUnbuildable) {
    return false;
  }
  if (c.excludeLeasehold && item.riskFlags.isLeasehold) {
    return false;
  }
  if (c.excludeRetainingWall && item.riskFlags.retainingWallRisk !== 'none') {
    return false;
  }
  return true;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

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
  const catLabel =
    PROPERTY_CATEGORY_LABELS[item.propertyType as PropertyCategory] || '収益物件';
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
    strengths.push(
      `P10保守理論価格より ${item.evaluation.p10DiscountPct?.toFixed(1)}% 割安水準`
    );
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

  // Temporary inline filters (orthogonal AND with parent tab & condition lens)
  const [prefFilter, setPrefFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [saOnly, setSaOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortKey>('notified_desc');
  const [mobileFilterOpen, setMobileFilterOpen] = useState<boolean>(false);

  // Selected item for Desktop 420px Right Detail Pane & Mobile Bottom Sheet
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Owner-only Pass Reason Dialog
  const [passTarget, setPassTarget] = useState<ViewerPropertyItem | null>(null);
  const [passReason, setPassReason] = useState<PassReasonCode>('overpriced');
  const [passMemo, setPassMemo] = useState('');

  // Sync ?tab=favorites query param for Member Mobile Bottom Nav
  useEffect(() => {
    const t = searchParams.get('tab');
    if (!isOwner && t === 'favorites' && !isGuest) {
      setPublicTab('favorites');
    }
  }, [searchParams, isOwner, isGuest]);

  // Reset preset lens if logged out to guest
  useEffect(() => {
    if (isGuest && activeChannel.type === 'preset') {
      setActiveChannel({ type: 'official', id: 'all' });
    }
  }, [isGuest, activeChannel, setActiveChannel]);

  // Normalize legacy official channel ids (daily_picks / price_drops) into 'all'
  const effectiveLensValue = useMemo(() => {
    if (activeChannel.type === 'preset') {
      return profiles.some((p) => p.id === activeChannel.id) ? `preset:${activeChannel.id}` : 'all';
    }
    if (OFFICIAL_LENS_CHANNELS.some((c) => c.id === activeChannel.id)) {
      return `official:${activeChannel.id}`;
    }
    return 'all';
  }, [activeChannel, profiles]);

  const handleLensChange = (val: string) => {
    if (val === 'all') {
      setActiveChannel({ type: 'official', id: 'all' });
      return;
    }
    if (val.startsWith('preset:')) {
      setActiveChannel({ type: 'preset', id: val.slice(7) });
      return;
    }
    if (val.startsWith('official:')) {
      setActiveChannel({ type: 'official', id: val.slice(9) as OfficialChannelId });
    }
  };

  // Multi-portal deduplication cluster counts (by city + rounded 200万 price bucket + propertyType)
  const portalClusterCountMap = useMemo(() => {
    const buckets = new Map<string, Set<string>>();
    for (const item of items) {
      if (item.isAnomaly) continue;
      const priceBucket = Math.round(item.priceMan / 200) * 200;
      const key = `${item.city}|${item.propertyType}|${priceBucket}`;
      if (!buckets.has(key)) buckets.set(key, new Set());
      buckets.get(key)!.add(item.company || 'portal');
    }
    const result = new Map<number, number>();
    for (const item of items) {
      const priceBucket = Math.round(item.priceMan / 200) * 200;
      const key = `${item.city}|${item.propertyType}|${priceBucket}`;
      const uniqueCount = buckets.get(key)?.size ?? 1;
      // Show multi-portal badge when >= 2 portals detected or priceDropCount indicates cross-portal tracking
      result.set(item.id, Math.max(uniqueCount, item.priceDropCount > 0 ? 2 : 1));
    }
    return result;
  }, [items]);

  // Baseline clean published items (Anomaly quarantine is managed strictly in /settings/admin)
  const cleanActive = useMemo(() => items.filter((i) => !i.isAnomaly && i.isPublished), [items]);

  // Condition lens scoped pool (always orthogonal AND with parent queue tabs)
  const lensScopedItems = useMemo(() => {
    if (effectiveLensValue === 'all') return cleanActive;
    if (effectiveLensValue.startsWith('preset:')) {
      const presetId = effectiveLensValue.slice(7);
      const preset = profiles.find((p) => p.id === presetId);
      return preset ? cleanActive.filter((i) => matchesSearchProfile(i, preset)) : cleanActive;
    }
    const channelId = effectiveLensValue.slice(9) as OfficialChannelId;
    switch (channelId) {
      case 'p10_bargains':
        return cleanActive.filter((i) => (i.evaluation.p10DiscountPct ?? -99) >= 5);
      case 'kanto_core':
        return cleanActive.filter((i) => KANTO_CORE_PREFS.has(i.prefecture));
      case 'invest_apartment':
        return cleanActive.filter((i) => i.propertyType === 'invest_apartment');
      case 'high_yield_vintage':
        return cleanActive.filter((i) => (i.grossYieldPct ?? 0) >= 8.5);
      default:
        return cleanActive;
    }
  }, [cleanActive, effectiveLensValue, profiles]);

  // Counts per prefecture (for 47-prefecture JIS-ordered select)
  const prefCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const i of lensScopedItems) {
      if (i.prefecture) {
        map.set(i.prefecture, (map.get(i.prefecture) ?? 0) + 1);
      }
    }
    return map;
  }, [lensScopedItems]);

  const isDailyPicksView =
    (isOwner && ownerTab === 'daily_picks') || (!isOwner && publicTab === 'daily_picks');

  const dailyPickTrackCounts = useMemo(() => {
    const counts: Record<'all' | PickupTrackId, number> = {
      all: 0,
      asset_bargain: 0,
      high_cf: 0,
      sekisan_over: 0,
      price_drop: 0,
    };
    for (const item of lensScopedItems) {
      if (!item.isDailyPick) continue;
      counts.all += 1;
      const tracks: PickupTrackId[] =
        item.pickupTracks && item.pickupTracks.length > 0
          ? item.pickupTracks
          : ['asset_bargain'];
      for (const tid of tracks) {
        if (tid in counts) {
          counts[tid] += 1;
        }
      }
    }
    return counts;
  }, [lensScopedItems]);

  // Tab badge counts (reflect active condition lens so counts always match list)
  const ownerTabCounts = useMemo(
    () => ({
      daily_picks: lensScopedItems.filter((i) => i.isDailyPick).length,
      unreviewed: lensScopedItems.filter((i) => i.triage.status === 'unreviewed').length,
      price_drops: lensScopedItems.filter((i) => i.priceDropCount > 0).length,
      near_pass: lensScopedItems.filter((i) => i.qualificationTier === 'near_pass').length,
    }),
    [lensScopedItems]
  );

  const publicTabCounts = useMemo(
    () => ({
      daily_picks: lensScopedItems.filter((i) => i.isDailyPick).length,
      all: lensScopedItems.length,
      new: lensScopedItems.filter((i) => (i.daysOnMarket ?? 99) <= 7).length,
      price_drops: lensScopedItems.filter((i) => i.priceDropCount > 0).length,
      favorites: lensScopedItems.filter((i) => favorites.includes(i.id)).length,
    }),
    [lensScopedItems, favorites]
  );

  // Filter items according to parent queue tab AND child condition lens AND secondary filters
  const filteredItems = useMemo(() => {
    let list = lensScopedItems;

    // 1. Parent Queue Tab
    if (isOwner) {
      if (ownerTab === 'daily_picks') {
        list = list.filter((i) => i.isDailyPick);
      } else if (ownerTab === 'unreviewed') {
        list = list.filter((i) => i.triage.status === 'unreviewed');
      } else if (ownerTab === 'price_drops') {
        list = list.filter((i) => i.priceDropCount > 0);
      } else if (ownerTab === 'near_pass') {
        list = list.filter((i) => i.qualificationTier === 'near_pass');
      }
    } else {
      if (publicTab === 'daily_picks') {
        list = list.filter((i) => i.isDailyPick);
      } else if (publicTab === 'new') {
        list = list.filter((i) => (i.daysOnMarket ?? 99) <= 7);
      } else if (publicTab === 'price_drops') {
        list = list.filter((i) => i.priceDropCount > 0);
      } else if (publicTab === 'favorites') {
        list = list.filter((i) => favorites.includes(i.id));
      }
    }

    // 1.5. Multi-Track Strategy Filter within Daily Picks (Issue #85)
    if (isDailyPicksView && pickupTrackFilter !== 'all') {
      list = list.filter((i) => {
        const tracks: PickupTrackId[] =
          i.pickupTracks && i.pickupTracks.length > 0
            ? i.pickupTracks
            : ['asset_bargain'];
        return tracks.includes(pickupTrackFilter);
      });
    }

    // 2. Secondary inline filters
    if (prefFilter !== 'all') {
      list = list.filter((i) => i.prefecture === prefFilter);
    }
    if (categoryFilter !== 'all') {
      list = list.filter((i) => i.propertyType === categoryFilter);
    }
    if (isOwner && saOnly) {
      list = list.filter((i) =>
        ['S', 'AAA', 'AA', 'A'].includes(String(i.evaluation.investmentRating ?? ''))
      );
    }

    // 3. Sort
    return [...list].sort((a, b) => {
      if (sortBy === 'notified_desc') {
        const ta = a.slackNotifiedAt ? Date.parse(a.slackNotifiedAt) : 0;
        const tb = b.slackNotifiedAt ? Date.parse(b.slackNotifiedAt) : 0;
        if (tb !== ta) return tb - ta;
        return (b.evaluation.p10DiscountPct ?? -999) - (a.evaluation.p10DiscountPct ?? -999);
      }
      if (sortBy === 'price_asc') return a.priceMan - b.priceMan;
      if (sortBy === 'yield_desc') return (b.grossYieldPct ?? 0) - (a.grossYieldPct ?? 0);
      if (sortBy === 'newest') return (a.daysOnMarket ?? 999) - (b.daysOnMarket ?? 999);
      return (b.evaluation.p10DiscountPct ?? -999) - (a.evaluation.p10DiscountPct ?? -999);
    });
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

  // Delivery-date grouped sections for Daily Bargain Picks (JST date buckets)
  const dailyPickSections = useMemo(() => {
    if (!isDailyPicksView) return [];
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
  }, [filteredItems, isDailyPicksView]);

  // Day-grouped sections (Product Hunt style: 今日 vs 昨日以前)
  const { todayItems, earlierItems } = useMemo(() => {
    const today: ViewerPropertyItem[] = [];
    const earlier: ViewerPropertyItem[] = [];
    for (const item of filteredItems) {
      if ((item.daysOnMarket ?? 10) <= 3) {
        today.push(item);
      } else {
        earlier.push(item);
      }
    }
    return { todayItems: today, earlierItems: earlier };
  }, [filteredItems]);

  // Keep desktop right detail pane synced with first visible item
  const selectedItem = useMemo(() => {
    if (selectedId !== null) {
      const found = filteredItems.find((i) => i.id === selectedId);
      if (found) return found;
    }
    return filteredItems[0] ?? null;
  }, [filteredItems, selectedId]);

  const activeLensLabel = useMemo(() => {
    if (effectiveLensValue === 'all') return 'すべて';
    if (effectiveLensValue.startsWith('preset:')) {
      const p = profiles.find((x) => x.id === effectiveLensValue.slice(7));
      return p ? `★ ${p.name}` : 'すべて';
    }
    const ch = OFFICIAL_LENS_CHANNELS.find((c) => c.id === effectiveLensValue.slice(9));
    return ch ? ch.label : 'すべて';
  }, [effectiveLensValue, profiles]);

  const extraFilterCount =
    (prefFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (isOwner && saOnly ? 1 : 0);

  const handleSelectCard = (item: ViewerPropertyItem, openSheetOnMobile = false) => {
    setSelectedId(item.id);
    if (openSheetOnMobile) setMobileSheetOpen(true);
  };

  const handleConfirmPass = async () => {
    if (!passTarget) return;
    await triageProperty(
      passTarget.id,
      {
        status: 'passed',
        passReason,
        passReasonMemo: passMemo.trim() || undefined,
      },
      `${passTarget.propertyName} を見送りにしました（${PASS_REASON_LABELS[passReason]}）`
    );
    setPassTarget(null);
    setPassMemo('');
  };

  const renderFeedSection = (
    sectionLabel: string,
    list: ViewerPropertyItem[],
    isTodayHighlight = false
  ) => {
    if (list.length === 0) return null;
    return (
      <div className="space-y-2.5">
        {/* Product Hunt style Date Section Divider */}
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
          {list.map((item) => {
            const isSelected = selectedItem?.id === item.id;
            const p10Pct = item.evaluation.p10DiscountPct;
            const p10Undervalued = p10Pct !== null && p10Pct >= 5;
            const clusterCount = portalClusterCountMap.get(item.id) ?? 1;
            const fav = isFavorite(item.id);
            const headline = buildFactualHeadline(item);
            const rating = item.evaluation.investmentRating;
            const notifiedLabel = formatJstTime(item.slackNotifiedAt);

            return (
              <article
                key={item.id}
                tabIndex={0}
                onClick={() => handleSelectCard(item, true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectCard(item, true);
                  }
                }}
                className={`rounded-lg border transition-colors cursor-pointer ${
                  item.isAnomaly
                    ? 'bg-[#fdeeee] border-[#ce0000]'
                    : isSelected
                    ? isOwner
                      ? 'bg-[#f1eafa]/40 border-2 border-[#5109ad]'
                      : 'bg-[#f0f9ff] border-2 border-[#00428c]'
                    : 'bg-white border-[#7f7f7f] hover:bg-[#f0f9ff]/40'
                } p-3.5`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {/* Top badges: AI rating + P10 score + daily pick + price drop + multi-portal dedup */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {!item.isAnomaly && item.isDailyPick && rating && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${getRatingBadgeClass(rating)}`}
                        >
                          AI評価 {rating}
                        </span>
                      )}

                      {item.isAnomaly ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#fdeeee] border border-[#ce0000] text-[#a90000] text-[12px] font-bold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>異常値隔離</span>
                        </span>
                      ) : p10Pct !== null ? (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[12px] font-bold es-numeric border ${
                            p10Undervalued
                              ? 'bg-[#e6f5ec] border-[#1d8b56] text-[#115a36]'
                              : p10Pct >= -5
                              ? 'bg-[#fbf5e0] border-[#927200] text-[#8b3200]'
                              : 'bg-[#e6e6e6] border-[#949494] text-[#1a1a1a]'
                          }`}
                        >
                          {p10Undervalued ? '割安 ' : ''}P10 {p10Pct >= 0 ? `-${p10Pct.toFixed(1)}%` : `+${Math.abs(p10Pct).toFixed(1)}%`}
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
                          {(item.pickupTracks && item.pickupTracks.length > 0
                            ? item.pickupTracks
                            : (['asset_bargain'] as PickupTrackId[])
                          ).map((trackId) => {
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
                        <span className="ml-auto text-[11px] text-[#4d4d4d] es-numeric">
                          {notifiedLabel}配信
                        </span>
                      )}
                    </div>

                    {/* Factual normalized headline */}
                    <h3 className="text-[15px] font-bold text-[#1a1a1a] leading-snug line-clamp-2">
                      {headline}
                    </h3>

                    {/* Tabular numeric spec line */}
                    <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[14px] text-[#4d4d4d] es-numeric">
                      <span className="font-bold text-[#1a1a1a]">
                        {item.priceMan.toLocaleString('ja-JP')}万円
                      </span>
                      {item.evaluation.predictedPriceMan !== null &&
                        item.evaluation.predictedPriceMan > 0 && (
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
                      {item.buildingAreaM2 && (
                        <span className="text-[13px]">建物 {item.buildingAreaM2}㎡</span>
                      )}
                    </div>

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
                      <p className="text-[12px] font-bold text-[#a90000]">
                        隔離理由: {item.anomalyReason}
                      </p>
                    )}
                  </div>

                  {/* Public / Member action: Favorite button (>= 44x44px) */}
                  {!isOwner && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(item.id);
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
                  )}
                </div>

                {/* Owner-ONLY 3-way fast triage controls (>= 44px height) — NEVER rendered for Guest/Member */}
                {isOwner && !item.isAnomaly && (
                  <div
                    role="presentation"
                    className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-[#949494]"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void triageProperty(
                          item.id,
                          {
                            status: 'shortlisted',
                            targetBidPriceMan: item.targetBidPriceMan,
                            triggerAiBrief: true,
                          },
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
                        void triageProperty(
                          item.id,
                          {
                            status: 'watching',
                            reappearPriceMan: Math.round(item.priceMan * 0.92),
                          },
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
                      onClick={() => setPassTarget(item)}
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
                )}
              </article>
            );
          })}
        </div>
      </div>
    );
  };

  const classifyReportSectionSentiment = (
    text: string
  ): { label: string; cls: string } => {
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
      return {
        label: '▲ 注意点あり',
        cls: 'bg-[#fdeeee] border border-[#ce0000] text-[#a90000]',
      };
    }
    if (posHits > negHits) {
      return {
        label: '● 良好',
        cls: 'bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36]',
      };
    }
    return {
      label: '◆ 要確認',
      cls: 'bg-[#fbf5e0] border border-[#927200] text-[#8b3200]',
    };
  };

  const renderMultiFacetedReport = (report: ViewerPropertyItem['aiReport']) => {
    if (!report) return null;
    const geoText = [report.areaEvaluation, report.stationEvaluation, report.hazardEvaluation]
      .filter(Boolean)
      .join(' ');
    const specText = [report.propertySpecEvaluation, report.mansionMarketEvaluation, report.summary]
      .filter(Boolean)
      .join(' ');
    const exitText = report.highestAndBestUse || '';
    const hasGeo = Boolean(geoText);
    const hasSpec = Boolean(specText);
    if (!hasGeo && !hasSpec && !exitText) return null;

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

        {hasGeo && (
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
                <p>
                  <strong className="text-[#4d4d4d]">地域・需給:</strong> {report.areaEvaluation}
                </p>
              )}
              {report.stationEvaluation && (
                <p>
                  <strong className="text-[#4d4d4d]">駅力・交通:</strong> {report.stationEvaluation}
                </p>
              )}
              {report.hazardEvaluation && (
                <p>
                  <strong className="text-[#4d4d4d]">防災・地盤:</strong> {report.hazardEvaluation}
                </p>
              )}
            </div>
          </details>
        )}

        {hasSpec && (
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
                <p>
                  <strong className="text-[#4d4d4d]">過去取引相場:</strong>{' '}
                  {report.mansionMarketEvaluation}
                </p>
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
            <div className="px-3 pb-3 text-[13px] text-[#1a1a1a] leading-relaxed">
              {exitText}
            </div>
          </details>
        )}
      </section>
    );
  };

  const detailAccent = isOwner ? 'owner' : 'public';

  const renderDetailContent = (item: ViewerPropertyItem) => {
    const { strengths, cautions, fromAiReport } = getStrengthsAndCautions(item);
    const safeHref = getSafeExternalHref(item.pageUrl);
    const fav = isFavorite(item.id);
    const clusterCount = portalClusterCountMap.get(item.id) ?? 1;
    const report = item.aiReport;
    const notifiedLabel = formatJstTime(item.slackNotifiedAt);

    return (
      <div className="space-y-4">
        {/* Daily Pick Header Banner */}
        {item.isDailyPick && (
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#949494]">
            <div className="flex items-center gap-1.5 flex-wrap">
              {item.evaluation.investmentRating && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${getRatingBadgeClass(item.evaluation.investmentRating)}`}
                >
                  AI評価 {item.evaluation.investmentRating}
                </span>
              )}
              <span
                className={`text-[12px] font-bold ${
                  isOwner ? 'text-[#5109ad]' : 'text-[#00428c]'
                }`}
              >
                日次目玉ピックアップ詳細鑑定
              </span>
              {(item.pickupTracks && item.pickupTracks.length > 0
                ? item.pickupTracks
                : (['asset_bargain'] as PickupTrackId[])
              ).map((trackId) => {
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
              <span className="text-[12px] text-[#4d4d4d] es-numeric shrink-0">
                {notifiedLabel} 配信
              </span>
            )}
          </div>
        )}

        {/* Title & External Link */}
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
          <h2 className="text-[18px] font-bold text-[#1a1a1a] leading-snug">
            {buildFactualHeadline(item)}
          </h2>
          {item.recommendationReason && (
            <p className="text-[12px] font-bold text-[#4d4d4d]">
              選定理由: {item.recommendationReason}
            </p>
          )}
        </div>

        {/* Key Numeric Grid (DADS tabular-nums) */}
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
            <div className="text-[16px] font-bold text-[#115a36] es-numeric mt-0.5">
              {item.evaluation.p10DiscountPct !== null
                ? `${item.evaluation.p10DiscountPct >= 0 ? '-' : '+'}${Math.abs(item.evaluation.p10DiscountPct).toFixed(1)}%`
                : '—'}
            </div>
          </div>
        </div>

        {/* Price Drop History */}
        {item.priceDropCount > 0 && (
          <div className="rounded-lg bg-[#fbf5e0] border border-[#927200] p-3 text-[13px] text-[#8b3200] flex items-center justify-between gap-2">
            <span className="font-bold inline-flex items-center gap-1.5">
              <TrendingDown className="w-4 h-4 shrink-0" />
              <span>値下げ検知（{item.priceDropCount}回）</span>
            </span>
            <span className="font-bold es-numeric">
              {item.latestPriceDropMan
                ? `${(item.priceMan + Math.abs(item.latestPriceDropMan)).toLocaleString('ja-JP')}万 → ${item.priceMan.toLocaleString('ja-JP')}万`
                : `${item.priceMan.toLocaleString('ja-JP')}万`}
            </span>
          </div>
        )}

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

        {/* Stacked AI Summary (full width in 420px detail pane for readability) */}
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

        {/* AI Multi-Faceted Professional Report Accordion (Public / Member / Owner visible) */}
        {renderMultiFacetedReport(report)}

        {/* Spec Table (DADS Dense) */}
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
                  <span className="ml-1.5 text-[11px] text-[#666666] font-normal">
                    （{item.zoning}）
                  </span>
                )}
              </td>
            </tr>
            {item.landAreaM2 != null &&
              item.landAreaM2 > 0 &&
              item.floorAreaRatioPct != null &&
              item.floorAreaRatioPct > 0 && (() => {
                const maxFloorArea = Math.round(item.landAreaM2 * (item.floorAreaRatioPct / 100));
                const rentableArea = Math.round(maxFloorArea * 0.82);
                const maxBldgArea =
                  item.buildingCoveragePct != null && item.buildingCoveragePct > 0
                    ? Math.round(item.landAreaM2 * (item.buildingCoveragePct / 100))
                    : null;
                const farUtilPct =
                  item.buildingAreaM2 != null && maxFloorArea > 0
                    ? Math.round((item.buildingAreaM2 / maxFloorArea) * 100)
                    : null;
                return (
                  <tr>
                    <th className="text-left font-bold text-[#00428c] bg-[#f0f9ff]">
                      最大延床 / レンタブル
                    </th>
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
              })()}
            <tr>
              <th className="text-left font-bold text-[#4d4d4d] bg-[#f2f2f2]">P10 / DCF理論</th>
              <td className="text-[#1a1a1a] es-numeric">
                {item.evaluation.p10PriceMan
                  ? `${item.evaluation.p10PriceMan.toLocaleString('ja-JP')}万`
                  : '—'}{' '}
                /{' '}
                {item.evaluation.dcfPriceMan
                  ? `${item.evaluation.dcfPriceMan.toLocaleString('ja-JP')}万`
                  : '—'}
              </td>
            </tr>
          </tbody>
        </table>

        {/* DCF Valuation Breakdown (exact backend SSOT breakdown on expand, Issue #55) */}
        <DcfBreakdownCard
          item={item}
          isOwner={isOwner}
          dataSource={apiMode === 'live' && !usedFallbackMock ? 'live' : 'mock'}
        />

        {/* Public / Member CTA Row */}
        <div className="flex flex-wrap items-center gap-2">
          {!isOwner && (
            <button
              type="button"
              onClick={() => toggleFavorite(item.id)}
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

        {/* External AI Second-Opinion Launcher (Role-safe: Owner financing/bid fields omitted for Guest/Member) */}
        <ExternalAiConsultPanel
          context={buildExternalAiContextFromProperty(item, activeProfile, isOwner)}
          accent={detailAccent}
          compact
        />

        {/* Guest Upgrade Prompt (Non-intrusive, strictly NO Owner controls exposed) */}
        {isGuest && (
          <div className="rounded-lg bg-[#f0f9ff] border border-[#0066be] p-3 flex items-center justify-between gap-2">
            <span className="text-[13px] text-[#00428c] font-bold">
              無料ログインでマイ条件・お気に入りを保存できます
            </span>
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="min-h-[44px] px-3 rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[13px] font-bold shrink-0 cursor-pointer"
            >
              ログイン
            </button>
          </div>
        )}

        {/* Owner-Exclusive Dynamic Diagnosis Pane — NEVER loaded or rendered for Guest/Member */}
        {isOwner && <OwnerRightDiagnosisPane item={item} />}
      </div>
    );
  };

  const renderFeedBody = () => {
    if (loadingFeed && items.length === 0) {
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
            onClick={() => {
              setPrefFilter('all');
              setCategoryFilter('all');
              setSaOnly(false);
              setActiveChannel({ type: 'official', id: 'all' });
              setPublicTab('all');
              setOwnerTab('unreviewed');
            }}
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
          {dailyPickSections.map((sec) => (
            <div key={sec.key}>{renderFeedSection(sec.label, sec.items, sec.isToday)}</div>
          ))}
        </div>
      );
    }
    return (
      <div className="space-y-4">
        {renderFeedSection('今日・直近の新着', todayItems, true)}
        {renderFeedSection('昨日以前の掲載物件', earlierItems)}
      </div>
    );
  };

  const ownerTabDefs: Array<{ id: OwnerFeedTab; label: string; count: number }> = [
    { id: 'daily_picks', label: '日次割安', count: ownerTabCounts.daily_picks },
    { id: 'unreviewed', label: '未確認', count: ownerTabCounts.unreviewed },
    { id: 'price_drops', label: '値下げ', count: ownerTabCounts.price_drops },
    { id: 'near_pass', label: '指値準合格', count: ownerTabCounts.near_pass },
  ];

  const publicTabDefs: Array<{ id: PublicFeedTab; label: string; count: number }> = [
    { id: 'daily_picks', label: '日次割安', count: publicTabCounts.daily_picks },
    { id: 'all', label: 'すべて', count: publicTabCounts.all },
    { id: 'new', label: '新着', count: publicTabCounts.new },
    { id: 'price_drops', label: '値下げ', count: publicTabCounts.price_drops },
    ...(role === 'member'
      ? ([{ id: 'favorites', label: 'お気に入り', count: publicTabCounts.favorites }] as const)
      : []),
  ];

  const activeParentLabel = isOwner
    ? (ownerTabDefs.find((t) => t.id === ownerTab)?.label ?? '日次割安')
    : (publicTabDefs.find((t) => t.id === publicTab)?.label ?? '日次割安');

  const activeFormulaParts: string[] = [activeParentLabel];
  if (effectiveLensValue !== 'all') activeFormulaParts.push(activeLensLabel);
  if (prefFilter !== 'all') activeFormulaParts.push(prefFilter);
  if (categoryFilter !== 'all') {
    activeFormulaParts.push(
      PROPERTY_CATEGORY_LABELS[categoryFilter as PropertyCategory] || categoryFilter
    );
  }
  if (isOwner && saOnly) activeFormulaParts.push('AI S/A');

  const renderPrefectureOptions = () => (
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

  const lensSelectClass =
    effectiveLensValue === 'all'
      ? 'bg-white border-[#4d4d4d] text-[#1a1a1a]'
      : effectiveLensValue.startsWith('preset:')
      ? 'bg-[#f1eafa] border-[#6f23d0] text-[#5109ad]'
      : 'bg-[#dcf0ff] border-[#0066be] text-[#00428c]';

  return (
    <div className="space-y-3">
      {/* Main 2-Pane Split (Center Daily Feed + Desktop Fixed 420px Right Detail Pane) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start">
        {/* CENTER COLUMN: 2-Tier Control Bar (Parent Queue Tabs x Child Unified Lens/Filter Bar) + Feed */}
        <div className="space-y-3 min-w-0">
          <div className="bg-white border border-[#7f7f7f] rounded-lg overflow-hidden">
            {/* TIER 1 (PARENT): Exclusive Underline Queue Tabs */}
            <div
              role="tablist"
              aria-label={isOwner ? 'オーナー仕分けキュー' : '公開フィード切替'}
              className={`grid border-b border-[#7f7f7f] bg-white ${
                isOwner
                  ? 'grid-cols-4'
                  : publicTabDefs.length === 5
                  ? 'grid-cols-5'
                  : 'grid-cols-4'
              }`}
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
                        onClick={() => setOwnerTab(t.id)}
                        className={`min-h-[48px] px-1.5 border-b-[3px] flex flex-col sm:flex-row items-center justify-center sm:gap-1.5 text-[12px] sm:text-[13px] font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#5109ad] text-[#5109ad] bg-[#f1eafa]/45'
                            : 'border-transparent text-[#4d4d4d] hover:bg-[#f2f2f2]'
                        }`}
                      >
                        <span className="whitespace-nowrap leading-tight">{t.label}</span>
                        <span className="es-numeric text-[11px] sm:text-[12px] opacity-90 leading-tight">
                          ({t.count})
                        </span>
                      </button>
                    );
                  })
                : publicTabDefs.map((t) => {
                    const active = publicTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setPublicTab(t.id)}
                        className={`min-h-[48px] px-1.5 border-b-[3px] flex flex-col sm:flex-row items-center justify-center sm:gap-1.5 text-[12px] sm:text-[13px] font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#00428c] text-[#00428c] bg-[#f0f9ff]'
                            : 'border-transparent text-[#4d4d4d] hover:bg-[#f2f2f2]'
                        }`}
                      >
                        <span className="whitespace-nowrap leading-tight">{t.label}</span>
                        <span className="es-numeric text-[11px] sm:text-[12px] opacity-90 leading-tight">
                          ({t.count})
                        </span>
                      </button>
                    );
                  })}
            </div>

            {/* TIER 2 (CHILD): Unified Condition Lens (My Presets + Official 4 Channels) + Secondary Filters + Sort */}
            <div className="bg-[#f7f7f7] p-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {/* Unified Condition Lens Select (Always orthogonal AND with Parent Tab) */}
                <select
                  aria-label="条件レンズ"
                  value={effectiveLensValue}
                  onChange={(e) => handleLensChange(e.target.value)}
                  className={`min-h-[44px] px-2.5 rounded-lg border text-[13px] font-bold cursor-pointer flex-1 min-w-[150px] sm:flex-none sm:max-w-[260px] truncate ${lensSelectClass}`}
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

                {/* Desktop Inline Secondary Filters (47 Prefectures JIS Order, Category, AI S/A) */}
                <select
                  aria-label="エリア絞り込み"
                  value={prefFilter}
                  onChange={(e) => setPrefFilter(e.target.value)}
                  className="hidden sm:block min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a] cursor-pointer"
                >
                  {renderPrefectureOptions()}
                </select>

                <select
                  aria-label="物件種別絞り込み"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="hidden sm:block min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a] cursor-pointer"
                >
                  <option value="all">全種別</option>
                  {Object.entries(PROPERTY_CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>

                {isOwner && (
                  <label className="hidden sm:inline-flex min-h-[44px] px-2.5 rounded-lg border border-[#1d8b56] bg-[#e6f5ec] items-center gap-1.5 text-[13px] font-bold text-[#115a36] cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={saOnly}
                      onChange={(e) => setSaOnly(e.target.checked)}
                      className="w-4 h-4 accent-[#115a36] cursor-pointer"
                    />
                    <span>AI S/Aのみ</span>
                  </label>
                )}

                {/* Mobile Compact Filter Drawer Trigger */}
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen((v) => !v)}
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

                {/* Sort Select */}
                <select
                  aria-label="並び替え"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a] cursor-pointer sm:ml-auto shrink-0"
                >
                  <option value="notified_desc">配信日順</option>
                  <option value="p10_desc">P10割安度順</option>
                  <option value="price_asc">価格が安い順</option>
                  <option value="yield_desc">表面利回り順</option>
                  <option value="newest">掲載新着順</option>
                </select>
              </div>

              {/* Mobile Collapsible Secondary Filter Panel */}
              {mobileFilterOpen && (
                <div className="sm:hidden bg-white border border-[#7f7f7f] rounded-lg p-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-bold text-[#4d4d4d]">エリア（47都道府県）</span>
                      <select
                        aria-label="モバイルエリア絞り込み"
                        value={prefFilter}
                        onChange={(e) => setPrefFilter(e.target.value)}
                        className="w-full min-h-[44px] px-2 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a]"
                      >
                        {renderPrefectureOptions()}
                      </select>
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-bold text-[#4d4d4d]">物件種別</span>
                      <select
                        aria-label="モバイル物件種別絞り込み"
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="w-full min-h-[44px] px-2 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a]"
                      >
                        <option value="all">全種別</option>
                        {Object.entries(PROPERTY_CATEGORY_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {isOwner && (
                    <label className="min-h-[44px] px-3 rounded-lg border border-[#1d8b56] bg-[#e6f5ec] flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-[13px] font-bold text-[#115a36]">
                        AI評価 S / A 候補のみ
                      </span>
                      <input
                        type="checkbox"
                        checked={saOnly}
                        onChange={(e) => setSaOnly(e.target.checked)}
                        className="w-5 h-5 accent-[#115a36] cursor-pointer"
                      />
                    </label>
                  )}

                  <div className="flex items-center justify-between text-[12px] text-[#4d4d4d]">
                    <span>親タブ × 条件レンズにAND適用</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPrefFilter('all');
                        setCategoryFilter('all');
                        setSaOnly(false);
                      }}
                      className="es-link font-bold cursor-pointer"
                    >
                      クリア
                    </button>
                  </div>
                </div>
              )}

              {/* 4-Persona Multi-Track Strategy Selector Bar (Daily Picks - Issue #85) */}
              {isDailyPicksView && (
                <div
                  role="group"
                  aria-label="戦略トラック別日次ピックアップ切替（資産割安・高CF・高利回り・積算オーバー・値下げ・指値）"
                  className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={pickupTrackFilter === 'all'}
                    onClick={() => setPickupTrackFilter('all')}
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
                        onClick={() => setPickupTrackFilter(trackId)}
                        className={`shrink-0 min-h-[44px] px-3 rounded-lg text-[12px] font-bold border transition-colors cursor-pointer es-numeric inline-flex items-center gap-1.5 ${
                          active ? meta.activeChipClass : meta.inactiveChipClass
                        }`}
                      >
                        <span>{meta.shortLabel}</span>
                        <span className="text-[11px] opacity-90">
                          {dailyPickTrackCounts[trackId]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Active Condition Formula Bar */}
              <div className="flex items-center justify-between gap-2 text-[12px] text-[#4d4d4d] px-0.5 es-numeric">
                <span className="truncate">
                  表示:{' '}
                  <strong className="text-[#1a1a1a]">
                    {[
                      ...activeFormulaParts,
                      ...(isDailyPicksView && pickupTrackFilter !== 'all'
                        ? [PICKUP_TRACK_META[pickupTrackFilter].label]
                        : []),
                    ].join(' × ')}
                  </strong>
                  {isOwner && (
                    <span className="hidden sm:inline text-[#666666]">
                      {' '}
                      · 計算基準: {activeProfile.name}
                    </span>
                  )}
                </span>
                <span className="font-bold text-[#1a1a1a] shrink-0">{filteredItems.length}件</span>
              </div>
            </div>
          </div>

          {/* Feed Body */}
          {renderFeedBody()}
        </div>

        {/* DESKTOP FIXED 420px RIGHT DETAIL PANE (Always synced — Screens 01 & 02) */}
        <aside
          aria-label="物件詳細プレビュー"
          className="hidden xl:block sticky top-4 bg-white border border-[#7f7f7f] rounded-lg p-4 max-h-[calc(100vh-2rem)] overflow-y-auto"
        >
          {selectedItem ? (
            renderDetailContent(selectedItem)
          ) : (
            <p className="text-[14px] text-[#4d4d4d]">
              左の一覧から物件を選択すると詳細プレビューが表示されます。
            </p>
          )}
        </aside>
      </div>

      {/* MOBILE SLIDE-UP DETAIL BOTTOM SHEET (Screens 03 & 04) */}
      {mobileSheetOpen && selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="物件詳細"
          tabIndex={-1}
          className="xl:hidden fixed inset-0 z-50 bg-black/50 flex items-end"
          onClick={() => setMobileSheetOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setMobileSheetOpen(false);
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
                onClick={() => setMobileSheetOpen(false)}
                aria-label="詳細を閉じる"
                className="es-target rounded-lg border border-[#949494] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderDetailContent(selectedItem)}
          </div>
        </div>
      )}

      {/* OWNER-ONLY PASS REASON MODAL */}
      {isOwner && passTarget && (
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
                <p className="text-[13px] text-[#4d4d4d] mt-0.5">{passTarget.propertyName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPassTarget(null)}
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
                        onChange={() => setPassReason(code)}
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
                onChange={(e) => setPassMemo(e.target.value)}
                placeholder="例：前面道路が狭く融資不可のため見送り"
                className="w-full min-h-[44px] px-3 rounded-lg border border-[#4d4d4d] text-[14px]"
              />
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPassTarget(null)}
                className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white text-[14px] font-bold cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmPass()}
                className="min-h-[44px] px-4 rounded-lg bg-[#1a1a1a] hover:bg-[#4d4d4d] text-white text-[14px] font-bold cursor-pointer"
              >
                見送りに確定
              </button>
            </div>
          </div>
        </div>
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
