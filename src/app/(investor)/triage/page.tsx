'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Layers,
  LayoutList,
  Rows3,
  Sparkles,
  Star,
  TrendingDown,
  X,
  XCircle,
} from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import {
  PASS_REASON_LABELS,
  PROPERTY_CATEGORY_LABELS,
  type OfficialChannelId,
  type PassReasonCode,
  type PropertyCategory,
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

type PublicFeedTab = 'all' | 'new' | 'price_drops' | 'favorites';
type OwnerFeedTab = 'unreviewed' | 'price_drops' | 'near_pass' | 'quarantined';
type SortKey = 'p10_desc' | 'price_asc' | 'yield_desc' | 'newest';

const MOBILE_CHANNELS: Array<{ id: OfficialChannelId; label: string }> = [
  { id: 'all', label: 'すべて' },
  { id: 'p10_bargains', label: 'P10割安' },
  { id: 'price_drops', label: '値下げ速報' },
  { id: 'kanto_core', label: '首都圏' },
  { id: 'invest_apartment', label: '一棟アパート' },
  { id: 'high_yield_vintage', label: '築古高利回り' },
];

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

function getStrengthsAndCautions(item: ViewerPropertyItem): {
  strengths: string[];
  cautions: string[];
} {
  const strengths: string[] = [];
  const cautions: string[] = [];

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

  if (item.riskFlags.isUnbuildable) cautions.push('再建築不可・接道要件の事前確認が必要');
  if (item.riskFlags.isLeasehold) cautions.push('借地権のため地代・更新条件の確認が必要');
  if (item.riskFlags.retainingWallRisk !== 'none') cautions.push('擁壁・がけ地の安全性確認が必要');
  if ((item.ageYears ?? 0) >= 25) cautions.push(`築${item.ageYears}年のため修繕履歴・設備更新費を確認`);
  if (item.walkMin !== null && item.walkMin > 15) cautions.push(`駅徒歩${item.walkMin}分で賃貸需要の精査が必要`);
  if (cautions.length === 0) {
    cautions.push('レントロールと直近の修繕積立・運営経費の実額確認を推奨');
  }

  return { strengths: strengths.slice(0, 3), cautions: cautions.slice(0, 3) };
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
    openAuthModal,
    items,
    summary,
    loadingFeed,
    profiles,
    activeChannel,
    setActiveChannel,
    density,
    setDensity,
    ownerInboxBox,
    setOwnerInboxBox,
    favorites,
    isFavorite,
    toggleFavorite,
    triageProperty,
  } = useInvestorApp();

  const [publicTab, setPublicTab] = useState<PublicFeedTab>('all');
  const [ownerTab, setOwnerTab] = useState<OwnerFeedTab>('unreviewed');
  const [briefingOpen, setBriefingOpen] = useState(true);

  // Temporary inline filters (available to all roles; Guest doesn't persist)
  const [prefFilter, setPrefFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('p10_desc');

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

  // Available prefectures in loaded dataset
  const availablePrefs = useMemo(() => {
    const set = new Set<string>();
    for (const i of items) {
      if (i.prefecture) set.add(i.prefecture);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
  }, [items]);

  // Filter items according to role, active channel, split tab, and temp filters
  const filteredItems = useMemo(() => {
    // 1. Role visibility baseline: Guest & Member NEVER see anomalous quarantined records
    let list = items.filter((i) => i.isPublished);
    if (!isOwner) {
      list = list.filter((i) => !i.isAnomaly);
    } else if (ownerInboxBox) {
      list = list.filter((i) => !i.isAnomaly && i.triage.status === ownerInboxBox);
    } else {
      if (ownerTab === 'quarantined') {
        list = list.filter((i) => i.isAnomaly);
      } else {
        list = list.filter((i) => !i.isAnomaly);
        if (ownerTab === 'unreviewed') {
          list = list.filter((i) => i.triage.status === 'unreviewed');
        } else if (ownerTab === 'price_drops') {
          list = list.filter((i) => i.priceDropCount > 0);
        } else if (ownerTab === 'near_pass') {
          list = list.filter((i) => i.qualificationTier === 'near_pass');
        }
      }
    }

    // 2. Public/Member tab filtering
    if (!isOwner) {
      if (publicTab === 'new') {
        list = list.filter((i) => (i.daysOnMarket ?? 99) <= 7);
      } else if (publicTab === 'price_drops') {
        list = list.filter((i) => i.priceDropCount > 0);
      } else if (publicTab === 'favorites') {
        list = list.filter((i) => favorites.includes(i.id));
      }
    }

    // 3. Sidebar / Mobile Channel filtering (unless viewing Owner quarantine or specific triage box)
    if (!(isOwner && (ownerInboxBox || ownerTab === 'quarantined'))) {
      if (activeChannel.type === 'preset') {
        const preset = profiles.find((p) => p.id === activeChannel.id);
        if (preset) {
          list = list.filter((i) => {
            if (
              preset.constraints.prefectures.length > 0 &&
              !preset.constraints.prefectures.includes(i.prefecture)
            ) {
              return false;
            }
            if (preset.constraints.maxPriceMan > 0 && i.priceMan > preset.constraints.maxPriceMan) {
              return false;
            }
            if (
              preset.constraints.maxWalkMin &&
              i.walkMin !== null &&
              i.walkMin > preset.constraints.maxWalkMin
            ) {
              return false;
            }
            return true;
          });
        }
      } else {
        switch (activeChannel.id) {
          case 'p10_bargains':
            list = list.filter((i) => (i.evaluation.p10DiscountPct ?? -99) >= 5);
            break;
          case 'price_drops':
            list = list.filter((i) => i.priceDropCount > 0);
            break;
          case 'kanto_core':
            list = list.filter((i) =>
              ['東京都', '神奈川県', '埼玉県', '千葉県'].includes(i.prefecture)
            );
            break;
          case 'invest_apartment':
            list = list.filter((i) => i.propertyType === 'invest_apartment');
            break;
          case 'high_yield_vintage':
            list = list.filter((i) => (i.grossYieldPct ?? 0) >= 8.5);
            break;
          default:
            break;
        }
      }
    }

    // 4. Temporary inline filters
    if (prefFilter !== 'all') {
      list = list.filter((i) => i.prefecture === prefFilter);
    }
    if (categoryFilter !== 'all') {
      list = list.filter((i) => i.propertyType === categoryFilter);
    }

    // 5. Sort
    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.priceMan - b.priceMan;
      if (sortBy === 'yield_desc') return (b.grossYieldPct ?? 0) - (a.grossYieldPct ?? 0);
      if (sortBy === 'newest') return (a.daysOnMarket ?? 999) - (b.daysOnMarket ?? 999);
      return (b.evaluation.p10DiscountPct ?? -999) - (a.evaluation.p10DiscountPct ?? -999);
    });
  }, [
    items,
    isOwner,
    ownerInboxBox,
    ownerTab,
    publicTab,
    favorites,
    activeChannel,
    profiles,
    prefFilter,
    categoryFilter,
    sortBy,
  ]);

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

  // Briefing KPIs
  const cleanActive = useMemo(() => items.filter((i) => !i.isAnomaly && i.isPublished), [items]);
  const topP10Count = useMemo(
    () => cleanActive.filter((i) => (i.evaluation.p10DiscountPct ?? 0) >= 8).length,
    [cleanActive]
  );
  const newTodayCount = useMemo(
    () => cleanActive.filter((i) => (i.daysOnMarket ?? 99) <= 3).length,
    [cleanActive]
  );
  const delistedCount = useMemo(() => items.filter((i) => !i.isPublished).length, [items]);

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

  const renderFeedSection = (sectionLabel: string, list: ViewerPropertyItem[]) => {
    if (list.length === 0) return null;
    return (
      <div className="space-y-2.5">
        {/* Product Hunt style Date Section Divider */}
        <div className="flex items-center gap-2 pt-1">
          <span className="text-[13px] font-bold text-[#1a1a1a] whitespace-nowrap">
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
                } ${density === 'row' ? 'p-2.5' : 'p-3.5'}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {/* Top badges: P10 score + price drop + multi-portal dedup */}
                    <div className="flex items-center gap-1.5 flex-wrap">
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

                      {item.priceDropCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#fbf5e0] border border-[#927200] text-[#8b3200] text-[12px] font-bold es-numeric inline-flex items-center gap-1">
                          <TrendingDown className="w-3.5 h-3.5" />
                          <span>
                            値下げ
                            {item.latestPriceDropMan
                              ? ` -${item.latestPriceDropMan.toLocaleString('ja-JP')}万`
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
                      {item.grossYieldPct !== null && (
                        <span>
                          利回り <strong className="text-[#1a1a1a]">{item.grossYieldPct.toFixed(1)}%</strong>
                        </span>
                      )}
                      {item.stationName && (
                        <span className="text-[13px]">
                          {item.stationName}
                          {item.walkMin !== null ? ` 徒歩${item.walkMin}分` : ''}
                        </span>
                      )}
                      {density === 'card' && item.buildingAreaM2 && (
                        <span className="text-[13px]">建物 {item.buildingAreaM2}㎡</span>
                      )}
                    </div>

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

  const renderDetailContent = (item: ViewerPropertyItem) => {
    const { strengths, cautions } = getStrengthsAndCautions(item);
    const safeHref = getSafeExternalHref(item.pageUrl);
    const fav = isFavorite(item.id);
    const clusterCount = portalClusterCountMap.get(item.id) ?? 1;

    return (
      <div className="space-y-4">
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
                ? `${(item.priceMan + item.latestPriceDropMan).toLocaleString('ja-JP')}万 → ${item.priceMan.toLocaleString('ja-JP')}万`
                : `${item.priceMan.toLocaleString('ja-JP')}万`}
            </span>
          </div>
        )}

        {/* Two-Column AI Summary (Particle News pattern: 買い材料 vs 注意点) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-lg bg-[#e6f5ec] border border-[#1d8b56] p-3 space-y-1.5">
            <div className="text-[13px] font-bold text-[#115a36] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>買い材料（割安根拠）</span>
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
              <span>注意点・確認項目</span>
            </div>
            <ul className="space-y-1 text-[13px] text-[#1a1a1a] list-disc pl-4">
              {cautions.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        </div>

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

  return (
    <div className="space-y-3">
      {/* Mobile Horizontal Scrollable Channel Chips (Screens 03 & 04) */}
      <div className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {!isGuest &&
          profiles.map((p) => {
            const active =
              !ownerInboxBox && activeChannel.type === 'preset' && activeChannel.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setActiveChannel({ type: 'preset', id: p.id });
                  setOwnerInboxBox(null);
                }}
                className={`min-h-[44px] px-3.5 rounded-full text-[13px] font-bold whitespace-nowrap shrink-0 border cursor-pointer ${
                  active
                    ? 'bg-[#dcf0ff] border-[#0066be] text-[#00428c]'
                    : 'bg-white border-[#949494] text-[#1a1a1a]'
                }`}
              >
                ★ {p.name}
              </button>
            );
          })}
        {MOBILE_CHANNELS.map((ch) => {
          const active =
            !ownerInboxBox && activeChannel.type === 'official' && activeChannel.id === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => {
                setActiveChannel({ type: 'official', id: ch.id });
                setOwnerInboxBox(null);
              }}
              className={`min-h-[44px] px-3.5 rounded-full text-[13px] font-bold whitespace-nowrap shrink-0 border cursor-pointer ${
                active
                  ? 'bg-[#00428c] border-[#00428c] text-white'
                  : 'bg-white border-[#949494] text-[#1a1a1a]'
              }`}
            >
              {ch.label}
            </button>
          );
        })}
      </div>

      {/* Collapsible 30-Second Morning Briefing Card (DADS bordered #7f7f7f) */}
      <section className="bg-white border border-[#7f7f7f] rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setBriefingOpen((v) => !v)}
          className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#f2f2f2]/60 cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles
              className={`w-4 h-4 shrink-0 ${isOwner ? 'text-[#5109ad]' : 'text-[#00428c]'}`}
            />
            <span className="text-[15px] font-bold text-[#1a1a1a] truncate">
              {isOwner ? '本日のオーナー朝ブリーフィング' : '本日の市況ブリーフィング'}
            </span>
            <span className="hidden sm:inline text-[13px] text-[#4d4d4d] es-numeric">
              新着 {newTodayCount}件 · 値下げ {summary.priceDroppedCount}件 · P10割安上位 {topP10Count}件
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[13px] font-bold text-[#4d4d4d] shrink-0">
            <span>{briefingOpen ? '折りたたむ' : '展開'}</span>
            {briefingOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {briefingOpen && (
          <div className="px-4 pb-3.5 pt-2 border-t border-[#949494] grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-lg bg-[#f2f2f2] border border-[#949494] p-2.5">
              <div className="text-[12px] text-[#4d4d4d]">
                {isOwner ? '未確認（Inbox）' : '本日新着物件'}
              </div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {isOwner ? summary.unreviewedCount : newTodayCount}件
              </div>
            </div>
            <div className="rounded-lg bg-[#fbf5e0] border border-[#927200] p-2.5">
              <div className="text-[12px] text-[#8b3200] font-bold">値下げ速報</div>
              <div className="text-[20px] font-bold text-[#8b3200] es-numeric mt-0.5">
                {summary.priceDroppedCount}件
              </div>
            </div>
            <div className="rounded-lg bg-[#e6f5ec] border border-[#1d8b56] p-2.5">
              <div className="text-[12px] text-[#115a36] font-bold">
                {isOwner ? '最優先P10お宝候補' : 'P10割安注目'}
              </div>
              <div className="text-[20px] font-bold text-[#115a36] es-numeric mt-0.5">
                {topP10Count}件
              </div>
            </div>
            <div
              className={`rounded-lg border p-2.5 ${
                isOwner
                  ? 'bg-[#fdeeee] border-[#ce0000]'
                  : 'bg-[#f2f2f2] border-[#949494]'
              }`}
            >
              <div
                className={`text-[12px] font-bold ${
                  isOwner ? 'text-[#a90000]' : 'text-[#4d4d4d]'
                }`}
              >
                {isOwner ? '異常値隔離（Quarantine）' : '昨日成約・掲載終了'}
              </div>
              <div
                className={`text-[20px] font-bold es-numeric mt-0.5 ${
                  isOwner ? 'text-[#a90000]' : 'text-[#1a1a1a]'
                }`}
              >
                {isOwner ? summary.quarantinedAnomalyCount : delistedCount}件
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Main 2-Pane Split (Center Daily Feed + Desktop Fixed 420px Right Detail Pane) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start">
        {/* CENTER COLUMN: Split Inbox Tabs + Temp Filter Toolbar + Day-Grouped Feed */}
        <div className="space-y-3 min-w-0">
          {/* Split Inbox Tabs (>= 44px height) — Role-strict lanes */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {isOwner ? (
              ownerInboxBox ? (
                <div className="flex items-center gap-2">
                  <span className="min-h-[44px] px-4 rounded-full bg-[#5109ad] text-white text-[14px] font-bold inline-flex items-center">
                    トリアージ箱: {ownerInboxBox === 'unreviewed' ? '未確認' : ownerInboxBox === 'shortlisted' ? '検討中' : ownerInboxBox === 'watching' ? '値下げ待ち' : '見送り'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOwnerInboxBox(null)}
                    className="min-h-[44px] px-3 rounded-full border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a] cursor-pointer"
                  >
                    Split Inboxへ戻る
                  </button>
                </div>
              ) : (
                (
                  [
                    { id: 'unreviewed', label: '未確認', count: summary.unreviewedCount },
                    { id: 'price_drops', label: '値下げ速報', count: summary.priceDroppedCount },
                    { id: 'near_pass', label: '指値準合格', count: summary.nearPassCount },
                    {
                      id: 'quarantined',
                      label: '異常値隔離',
                      count: summary.quarantinedAnomalyCount,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setOwnerTab(t.id)}
                    className={`min-h-[44px] px-4 rounded-full text-[14px] font-bold whitespace-nowrap shrink-0 border inline-flex items-center gap-1.5 cursor-pointer ${
                      ownerTab === t.id
                        ? t.id === 'quarantined'
                          ? 'bg-[#a90000] border-[#a90000] text-white'
                          : 'bg-[#5109ad] border-[#5109ad] text-white'
                        : 'bg-white border-[#7f7f7f] text-[#1a1a1a] hover:bg-[#f2f2f2]'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className="es-numeric text-[12px]">({t.count})</span>
                  </button>
                ))
              )
            ) : (
              (
                [
                  { id: 'all', label: 'すべて' },
                  { id: 'new', label: '新着' },
                  { id: 'price_drops', label: '値下げ速報' },
                  ...(role === 'member' ? ([{ id: 'favorites', label: `お気に入り (${favorites.length})` }] as const) : []),
                ] as Array<{ id: PublicFeedTab; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPublicTab(t.id)}
                  className={`min-h-[44px] px-4 rounded-full text-[14px] font-bold whitespace-nowrap shrink-0 border cursor-pointer ${
                    publicTab === t.id
                      ? 'bg-[#00428c] border-[#00428c] text-white'
                      : 'bg-white border-[#7f7f7f] text-[#1a1a1a] hover:bg-[#f0f9ff]'
                  }`}
                >
                  {t.label}
                </button>
              ))
            )}
          </div>

          {/* Temporary Filter Bar & Density Switcher */}
          <div className="bg-white border border-[#7f7f7f] rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="エリア絞り込み"
                value={prefFilter}
                onChange={(e) => setPrefFilter(e.target.value)}
                className="min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a]"
              >
                <option value="all">全エリア</option>
                {availablePrefs.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <select
                aria-label="物件種別絞り込み"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a]"
              >
                <option value="all">全種別</option>
                {Object.entries(PROPERTY_CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="並び替え"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="min-h-[44px] px-2.5 rounded-lg border border-[#4d4d4d] bg-white text-[13px] font-bold text-[#1a1a1a]"
              >
                <option value="p10_desc">P10割安度順</option>
                <option value="price_asc">価格が安い順</option>
                <option value="yield_desc">表面利回り順</option>
                <option value="newest">新着順</option>
              </select>
            </div>

            {/* Density Toggle (daily.dev style: Card vs Dense Row) */}
            <div className="inline-flex items-center rounded-lg border border-[#4d4d4d] overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => setDensity('card')}
                className={`min-h-[44px] px-3 text-[13px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  density === 'card'
                    ? 'bg-[#00428c] text-white'
                    : 'bg-white text-[#1a1a1a] hover:bg-[#f2f2f2]'
                }`}
              >
                <LayoutList className="w-4 h-4" />
                <span>カード</span>
              </button>
              <button
                type="button"
                onClick={() => setDensity('row')}
                className={`min-h-[44px] px-3 text-[13px] font-bold inline-flex items-center gap-1 border-l border-[#4d4d4d] cursor-pointer ${
                  density === 'row'
                    ? 'bg-[#00428c] text-white'
                    : 'bg-white text-[#1a1a1a] hover:bg-[#f2f2f2]'
                }`}
              >
                <Rows3 className="w-4 h-4" />
                <span>高密度行</span>
              </button>
            </div>
          </div>

          {/* Feed Body */}
          {loadingFeed && items.length === 0 ? (
            <div className="bg-white border border-[#7f7f7f] rounded-lg p-8 text-center text-[14px] text-[#4d4d4d]">
              本日の評価済み物件フィードを読み込んでいます...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white border border-[#7f7f7f] rounded-lg p-8 text-center space-y-3">
              <p className="text-[15px] font-bold text-[#1a1a1a]">
                現在の条件に一致する物件がありません
              </p>
              <button
                type="button"
                onClick={() => {
                  setPrefFilter('all');
                  setCategoryFilter('all');
                  setActiveChannel({ type: 'official', id: 'all' });
                  setOwnerInboxBox(null);
                  setPublicTab('all');
                  setOwnerTab('unreviewed');
                }}
                className="min-h-[44px] px-4 rounded-lg bg-[#00428c] text-white text-[14px] font-bold cursor-pointer"
              >
                フィルタをリセット
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {renderFeedSection('今日・直近の新着', todayItems)}
              {renderFeedSection('昨日以前の掲載物件', earlierItems)}
            </div>
          )}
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
