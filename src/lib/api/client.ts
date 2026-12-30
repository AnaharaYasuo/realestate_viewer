import type {
  AiInvestmentBrief,
  CategoryFilterSettings,
  CommonFilterSettings,
  FilterCategoryKey,
  PickupTrackId,
  PropertyCountResponse,
  PropertyFeedResponse,
  PropertyNote,
  RecommendationFilterConfig,
  RecommendationFilterConflict,
  RecommendationFiltersResponse,
  SearchProfile,
  SecondOpinionResult,
  TaxProfileSchemaResponse,
  TaxSimulateRequest,
  TaxSimulateResponse,
  TrackFilterSettings,
  TriageUpdateRequest,
  ViewerPropertyItem,
} from '@/types/estatescope';
import {
  DEFAULT_SEARCH_PROFILES,
  INITIAL_MOCK_NOTES,
  MOCK_TAX_PROFILE_SCHEMA,
  MOCK_VIEWER_PROPERTIES,
  synthesizeAiBrief,
} from '@/lib/api/mockData';
import {
  normalizePropertyCategory,
  normalizeViewerProperty,
  normalizeYenToMan,
  toTaxSimulatePropertyPayload,
  type StoredTriageOverlay,
} from '@/lib/api/normalizer';
import {
  calcTargetBidPriceMan,
  computeLocalTaxSimulation,
  evaluateProfileQualification,
  inferLoanTermYears,
} from '@/lib/domain/financeCalc';
import { withBlockingLoad } from '@/lib/api/loadingTracker';

export type ApiMode = 'mock' | 'live';

const LS_PROFILES_KEY = 'estatescope_v2_profiles';
const LS_TRIAGE_KEY = 'estatescope_v2_triage';
const LS_NOTES_KEY = 'estatescope_v2_notes';
const LS_BRIEFS_KEY = 'estatescope_v2_briefs';
const LS_API_MODE_KEY = 'estatescope_v2_api_mode';
const LS_REC_FILTERS_KEY = 'estatescope_v2_recommendation_filters';

export const DEFAULT_TRACK_SETTINGS: Record<PickupTrackId, TrackFilterSettings> = {
  asset_bargain: {
    enabled: true,
    site_top_percentile: 5.0,
    stage1_quota: 170,
    stage2_quota: 13,
    exclude_flagpole: true,
  },
  high_cf: {
    enabled: true,
    site_top_percentile: 5.0,
    stage1_quota: 20,
    stage2_quota: 2,
    min_net_yield_apartment_pct: 7.5,
    min_net_yield_kodate_pct: 9.0,
    max_realistic_net_yield_pct: 35.0,
    min_dscr: 1.3,
    min_dcf_discount_pct: 15.0,
    exclude_flagpole: true,
  },
  sekisan_over: {
    enabled: true,
    site_top_percentile: 5.0,
    stage1_quota: 20,
    stage2_quota: 2,
    min_sekisan_ratio_pct: 100.0,
    exclude_flagpole: true,
  },
  price_drop: {
    enabled: true,
    site_top_percentile: 5.0,
    stage1_quota: 20,
    stage2_quota: 2,
    min_price_drop_count: 2,
    min_latest_drop_pct: 5.0,
    min_latest_drop_man: 200,
    min_days_on_market: 0,
    hypothetical_bid_discount_pct: 10.0,
    min_hypothetical_discount_pct: 10.0,
    min_hypothetical_net_yield_pct: 6.5,
    min_hypothetical_dscr: 1.2,
    exclude_flagpole: true,
  },
};

export const DEFAULT_RECOMMENDATION_FILTERS: RecommendationFiltersResponse = {
  config_key: 'default',
  source: 'default',
  version: 0,
  updated_at: null,
  updated_by: '',
  note: '',
  config: {
    common: {
      lookback_days: 30,
      min_discount_pct: 15,
      max_realistic_discount_pct: 85,
      max_realistic_valuation_ratio: 6,
      max_walk_minutes: 14,
      min_station_passenger_volume: 10000,
      min_road_width_m: 3,
      exclude_already_reported: true,
      exclude_leasehold: true,
      exclude_non_rebuildable: true,
      exclude_missing_road_frontage: true,
      exclude_narrow_road: true,
      exclude_retaining_wall: true,
      exclude_urbanization_control_area: true,
      exclude_severe_cliff_or_hazard: true,
      exclude_rural_area: true,
      exclude_bus_access: true,
      excluded_prefectures: ['大阪府', '京都府', '兵庫県', '奈良県', '滋賀県', '和歌山県'],
    },
    categories: {
      invest_apartment: {
        enabled: true,
        stage1_quota: 70,
        stage2_quota: 5,
        min_units: 8,
        require_units_known: true,
        min_price_man: null,
        max_price_man: 8000,
        max_price_inclusive: false,
      },
      invest_kodate: {
        enabled: true,
        stage1_quota: 70,
        stage2_quota: 5,
        min_units: null,
        require_units_known: false,
        min_price_man: null,
        max_price_man: null,
        max_price_inclusive: false,
      },
      mansion: {
        enabled: true,
        stage1_quota: 10,
        stage2_quota: 1,
        min_units: null,
        require_units_known: false,
        min_price_man: null,
        max_price_man: null,
        max_price_inclusive: false,
      },
      kodate: {
        enabled: true,
        stage1_quota: 10,
        stage2_quota: 1,
        min_units: null,
        require_units_known: false,
        min_price_man: null,
        max_price_man: null,
        max_price_inclusive: false,
      },
      tochi: {
        enabled: true,
        stage1_quota: 10,
        stage2_quota: 1,
        min_units: null,
        require_units_known: false,
        min_price_man: null,
        max_price_man: null,
        max_price_inclusive: false,
      },
    },
    tracks: structuredClone(DEFAULT_TRACK_SETTINGS),
  },
  defaults: {
    common: {
      lookback_days: 30,
      min_discount_pct: 15,
      max_realistic_discount_pct: 85,
      max_realistic_valuation_ratio: 6,
      max_walk_minutes: 14,
      min_station_passenger_volume: 10000,
      min_road_width_m: 3,
      exclude_already_reported: true,
      exclude_leasehold: true,
      exclude_non_rebuildable: true,
      exclude_missing_road_frontage: true,
      exclude_narrow_road: true,
      exclude_retaining_wall: true,
      exclude_urbanization_control_area: true,
      exclude_severe_cliff_or_hazard: true,
      exclude_rural_area: true,
      exclude_bus_access: true,
      excluded_prefectures: ['大阪府', '京都府', '兵庫県', '奈良県', '滋賀県', '和歌山県'],
    },
    categories: {
      invest_apartment: {
        enabled: true,
        stage1_quota: 70,
        stage2_quota: 5,
        min_units: 8,
        require_units_known: true,
        min_price_man: null,
        max_price_man: 8000,
        max_price_inclusive: false,
      },
      invest_kodate: {
        enabled: true,
        stage1_quota: 70,
        stage2_quota: 5,
        min_units: null,
        require_units_known: false,
        min_price_man: null,
        max_price_man: null,
        max_price_inclusive: false,
      },
      mansion: {
        enabled: true,
        stage1_quota: 10,
        stage2_quota: 1,
        min_units: null,
        require_units_known: false,
        min_price_man: null,
        max_price_man: null,
        max_price_inclusive: false,
      },
      kodate: {
        enabled: true,
        stage1_quota: 10,
        stage2_quota: 1,
        min_units: null,
        require_units_known: false,
        min_price_man: null,
        max_price_man: null,
        max_price_inclusive: false,
      },
      tochi: {
        enabled: true,
        stage1_quota: 10,
        stage2_quota: 1,
        min_units: null,
        require_units_known: false,
        min_price_man: null,
        max_price_man: null,
        max_price_inclusive: false,
      },
    },
    tracks: structuredClone(DEFAULT_TRACK_SETTINGS),
  },
  schema: {
    common: [
      { key: 'lookback_days', label: '対象解析期間', min: 1, max: 365, type: 'integer', unit: '日' },
      { key: 'min_discount_pct', label: '割安率下限', min: 0, max: 95, type: 'number', unit: '%' },
      { key: 'max_realistic_discount_pct', label: '割安率上限（外れ値安全弁）', min: 5, max: 99.9, type: 'number', unit: '%' },
      { key: 'max_realistic_valuation_ratio', label: '積算・DCF倍率上限', min: 1, max: 50, type: 'number', unit: '倍' },
      { key: 'max_walk_minutes', label: '最寄り駅徒歩上限', min: 1, max: 60, type: 'integer', unit: '分' },
      { key: 'min_station_passenger_volume', label: '最寄り駅1日乗降客数下限', min: 0, max: 500000, type: 'integer', unit: '人/日' },
      { key: 'min_road_width_m', label: '前面道路幅員下限（マンション除く）', min: 0, max: 20, type: 'number', unit: 'm' },
      { key: 'exclude_already_reported', label: 'AIレポート作成済みを除外', type: 'boolean' },
      { key: 'exclude_leasehold', label: '借地権物件を除外', type: 'boolean' },
      { key: 'exclude_non_rebuildable', label: '再建築不可・非道路物件を除外', type: 'boolean' },
      { key: 'exclude_missing_road_frontage', label: '接道未記載物件を除外（マンション除く）', type: 'boolean' },
      { key: 'exclude_narrow_road', label: '狭小道路物件を除外（マンション除く）', type: 'boolean' },
      { key: 'exclude_retaining_wall', label: '擁壁・がけ条例物件を除外', type: 'boolean' },
      { key: 'exclude_urbanization_control_area', label: '市街化調整区域を除外', type: 'boolean' },
      { key: 'exclude_severe_cliff_or_hazard', label: '土砂災害レッドゾーン・急傾斜崖地・車進入不可を除外', type: 'boolean' },
      { key: 'exclude_rural_area', label: '郡部・村などの過疎エリアを除外', type: 'boolean' },
      { key: 'exclude_bus_access', label: '全経路バス利用物件を除外', type: 'boolean' },
      { key: 'excluded_prefectures', label: '除外都道府県リスト', type: 'string_list' },
    ],
    categories: {
      invest_apartment: { label: '一棟アパート' },
      invest_kodate: { label: '投資用戸建' },
      mansion: { label: '中古マンション' },
      kodate: { label: '中古戸建' },
      tochi: { label: '土地' },
    },
    category_fields: [
      { key: 'enabled', label: 'ピックアップ有効', type: 'boolean' },
      { key: 'stage1_quota', label: 'Stage 1 一次選抜上限', min: 0, max: 500, type: 'integer', unit: '件' },
      { key: 'stage2_quota', label: 'Stage 2 日次配信上限', min: 0, max: 100, type: 'integer', unit: '件' },
      { key: 'min_units', label: '最小総戸数（室数）', min: 1, max: 500, nullable: true, type: 'integer', unit: '室' },
      { key: 'require_units_known', label: '総戸数未記載を除外', type: 'boolean' },
      { key: 'min_price_man', label: '売出価格下限', min: 1, max: 500000, nullable: true, type: 'integer', unit: '万円' },
      { key: 'max_price_man', label: '売出価格上限', min: 1, max: 500000, nullable: true, type: 'integer', unit: '万円' },
      { key: 'max_price_inclusive', label: '価格上限を「以下」として扱う（OFF=未満）', type: 'boolean' },
    ],
    tracks: {
      asset_bargain: { label: '資産割安', description: '市場予測価格・P10下限予測に対して割安なキャピタルゲイン重視物件' },
      high_cf: { label: '高CF・高利回り', description: '実質利回り・DSCR・年間CFまたはDCF収益還元が突出するインカム重視物件' },
      sekisan_over: { label: '積算オーバー', description: '推定積算比率100%超で担保余力・土地値防衛力が高い融資拡大向け物件' },
      price_drop: { label: '値下げ・指値チャンス', description: '複数回/大幅値下げ済みで仮指値により割安・高CF準合格水準に達する交渉チャンス物件' },
    },
  },
};

// Backend Phase 1-2 persistence endpoints (/viewer/triage, /viewer/briefs, /viewer/notes, /viewer/properties/count)
// are contract-ready and activated via NEXT_PUBLIC_ENABLE_PHASE1_BACKEND=true once deployed on realestate-api-prod.
const PHASE1_BACKEND_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_PHASE1_BACKEND?.trim().toLowerCase() === 'true';

export function getInitialApiMode(): ApiMode {
  const envMode = process.env.NEXT_PUBLIC_API_MODE?.trim().toLowerCase();
  if (envMode === 'mock') return 'mock';
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(LS_API_MODE_KEY);
      if (saved === 'mock' || saved === 'live') return saved;
    } catch {
      // ignore storage errors
    }
  }
  return 'live';
}

export function saveApiModePreference(mode: ApiMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_API_MODE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalProfiles(): SearchProfile[] {
  const saved = readLocalJson<SearchProfile[] | null>(LS_PROFILES_KEY, null);
  return saved && saved.length > 0 ? saved : DEFAULT_SEARCH_PROFILES;
}

export function saveLocalProfiles(profiles: SearchProfile[]): void {
  writeLocalJson(LS_PROFILES_KEY, profiles);
}

export function loadLocalTriageMap(): Record<number, StoredTriageOverlay> {
  return readLocalJson<Record<number, StoredTriageOverlay>>(LS_TRIAGE_KEY, {});
}

export function saveLocalTriageMap(map: Record<number, StoredTriageOverlay>): void {
  writeLocalJson(LS_TRIAGE_KEY, map);
}

export function loadLocalNotesMap(): Record<number, PropertyNote[]> {
  return readLocalJson<Record<number, PropertyNote[]>>(LS_NOTES_KEY, INITIAL_MOCK_NOTES);
}

export function saveLocalNotesMap(map: Record<number, PropertyNote[]>): void {
  writeLocalJson(LS_NOTES_KEY, map);
}

const LS_FAVORITES_KEY = 'estatescope_v2_favorites';

export function loadLocalFavorites(): number[] {
  const saved = readLocalJson<number[]>(LS_FAVORITES_KEY, []);
  return Array.isArray(saved) ? saved.filter((n) => typeof n === 'number') : [];
}

export function saveLocalFavorites(ids: number[]): void {
  writeLocalJson(LS_FAVORITES_KEY, Array.from(new Set(ids)));
}

export function loadLocalBriefsMap(): Record<number, AiInvestmentBrief> {
  return readLocalJson<Record<number, AiInvestmentBrief>>(LS_BRIEFS_KEY, {});
}

export function saveLocalBriefsMap(map: Record<number, AiInvestmentBrief>): void {
  writeLocalJson(LS_BRIEFS_KEY, map);
}

function authHeaders(sessionToken: string | null): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' };
  if (sessionToken) h.Authorization = `Bearer ${sessionToken}`;
  return h;
}

function applyProfileAndTriage(
  rawItems: ViewerPropertyItem[],
  profile: SearchProfile,
  triageMap: Record<number, StoredTriageOverlay>
): PropertyFeedResponse {
  const items = rawItems.map((orig) => {
    const overlay = triageMap[orig.id];
    const item: ViewerPropertyItem = {
      ...orig,
      triage: overlay ?? orig.triage,
      briefStatus: overlay?.status === 'shortlisted' ? 'ready' : orig.briefStatus,
    };

    // Reappear passed/watching property if current price dropped to or below reappearPriceMan
    if (
      (item.triage.status === 'passed' || item.triage.status === 'watching') &&
      item.triage.reappearPriceMan !== null &&
      item.priceMan > 0 &&
      item.priceMan <= item.triage.reappearPriceMan
    ) {
      item.triage = { ...item.triage, status: 'unreviewed' };
    }

    if (!item.isAnomaly) {
      const q = evaluateProfileQualification(item, profile);
      item.qualificationTier = q.tier;
      item.targetBidPriceMan = q.targetBidPriceMan;
      item.targetBidDiscountPct = q.targetBidDiscountPct;
    }
    return item;
  });

  const activeNonAnomaly = items.filter((i) => !i.isAnomaly && i.isPublished);
  const dailyPicks = activeNonAnomaly.filter((i) => i.isDailyPick);
  const nowJstDay = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const todayDailyPicksCount = dailyPicks.filter((i) => {
    if (!i.slackNotifiedAt) return false;
    const ms = Date.parse(i.slackNotifiedAt);
    if (!Number.isFinite(ms)) return false;
    return new Date(ms + 9 * 60 * 60 * 1000).toISOString().slice(0, 10) === nowJstDay;
  }).length;
  const latestSlackNotifiedAt =
    dailyPicks
      .map((i) => i.slackNotifiedAt)
      .filter((v): v is string => Boolean(v))
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

  return {
    items,
    nextCursor: null,
    summary: {
      unreviewedCount: activeNonAnomaly.filter((i) => i.triage.status === 'unreviewed').length,
      priceDroppedCount: activeNonAnomaly.filter((i) => i.priceDropCount > 0).length,
      nearPassCount: activeNonAnomaly.filter((i) => i.qualificationTier === 'near_pass').length,
      quarantinedAnomalyCount: items.filter((i) => i.isAnomaly).length,
      dailyPicksCount: dailyPicks.length,
      todayDailyPicksCount,
      latestSlackNotifiedAt,
    },
    syncedAt: new Date().toISOString(),
  };
}

export class EstateScopeApiClient {
  constructor(
    private readonly mode: ApiMode,
    private readonly sessionToken: string | null
  ) {}

  async fetchPropertyFeed(profile: SearchProfile): Promise<{
    feed: PropertyFeedResponse;
    usedFallbackMock: boolean;
    errorMessage?: string;
  }> {
    const triageMap = loadLocalTriageMap();

    if (this.mode === 'mock') {
      return {
        feed: applyProfileAndTriage(MOCK_VIEWER_PROPERTIES, profile, triageMap),
        usedFallbackMock: true,
      };
    }

    return withBlockingLoad('物件データを読み込み中...', async () => {
      try {
        const headers = authHeaders(this.sessionToken);
        const [allRes, dailyRes] = await Promise.all([
          fetch('/api/backend/viewer/properties?limit=200', { headers, cache: 'no-store' }),
          fetch('/api/backend/viewer/properties?recommended_only=true&limit=100', {
            headers,
            cache: 'no-store',
          }).catch(() => null),
        ]);

        if (!allRes.ok) {
          const err = (await allRes.json().catch(() => ({}))) as { error?: string };
          return {
            feed: applyProfileAndTriage([], profile, triageMap),
            usedFallbackMock: false,
            errorMessage:
              err.error ||
              `本番 API から物件データを取得できませんでした（HTTP ${allRes.status}）。しばらく待ってから「再読み込み」をお試しください。`,
          };
        }

        const data = (await allRes.json()) as {
          items?: Array<Record<string, unknown>>;
          syncedAt?: string;
        };
        const dailyData = dailyRes?.ok
          ? ((await dailyRes.json().catch(() => ({}))) as {
              items?: Array<Record<string, unknown>>;
            })
          : { items: [] };

        const mergedById = new Map<number, ViewerPropertyItem>();
        (data.items || []).forEach((raw, idx) => {
          const item = normalizeViewerProperty(raw, idx, profile, triageMap[Number(raw.id)]);
          mergedById.set(item.id, item);
        });
        (dailyData.items || []).forEach((raw, idx) => {
          const item = normalizeViewerProperty(
            { ...raw, isDailyPick: true },
            idx,
            profile,
            triageMap[Number(raw.id)]
          );
          const existing = mergedById.get(item.id);
          mergedById.set(item.id, existing ? { ...existing, ...item, isDailyPick: true } : item);
        });

        const feed = applyProfileAndTriage(Array.from(mergedById.values()), profile, triageMap);
        feed.syncedAt = data.syncedAt || feed.syncedAt;
        return { feed, usedFallbackMock: false };
      } catch {
        return {
          feed: applyProfileAndTriage([], profile, triageMap),
          usedFallbackMock: false,
          errorMessage:
            '本番 API への接続に失敗しました。ネットワーク状態またはバックエンド稼働状況を確認のうえ「再読み込み」をお試しください。',
        };
      }
    });
  }

  async countPropertiesForProfile(
    profile: SearchProfile,
    currentItems: ViewerPropertyItem[]
  ): Promise<PropertyCountResponse> {
    if (this.mode === 'live' && PHASE1_BACKEND_ENABLED) {
      const remoteCount = await withBlockingLoad('該当件数を集計中...', async () => {
        try {
          const res = await fetch('/api/backend/viewer/properties/count', {
            method: 'POST',
            headers: { ...authHeaders(this.sessionToken), 'Content-Type': 'application/json' },
            body: JSON.stringify({ profile }),
          });
          if (res.ok) {
            return (await res.json()) as PropertyCountResponse;
          }
        } catch {
          // Phase 1 endpoint not deployed yet -> compute deterministically over loaded dataset
        }
        return null;
      });
      if (remoteCount) return remoteCount;
    }

    const active = currentItems.filter((i) => i.isPublished);
    const anomalies = active.filter((i) => i.isAnomaly);
    const clean = active.filter((i) => !i.isAnomaly);
    let exactPassCount = 0;
    let nearPassCount = 0;
    for (const item of clean) {
      const q = evaluateProfileQualification(item, profile);
      if (q.tier === 'exact_pass') exactPassCount += 1;
      else if (q.tier === 'near_pass') nearPassCount += 1;
    }
    return {
      exactPassCount,
      nearPassCount,
      quarantinedAnomalyCount: anomalies.length,
      totalActiveMarketCount: clean.length,
    };
  }

  async fetchTaxProfileSchema(): Promise<{
    data: TaxProfileSchemaResponse;
    live: boolean;
  }> {
    if (this.mode === 'live') {
      const liveRes = await withBlockingLoad('税務シミュレーション設定を読み込み中...', async () => {
        try {
          const res = await fetch('/api/backend/viewer/tax-profile/schema', {
            headers: authHeaders(this.sessionToken),
            cache: 'no-store',
          });
          if (res.ok) {
            const data = (await res.json()) as TaxProfileSchemaResponse;
            if (data?.schema?.fields) {
              return { data, live: true };
            }
          }
        } catch {
          // fall through to mock schema
        }
        return null;
      });
      if (liveRes) return liveRes;
    }
    return { data: MOCK_TAX_PROFILE_SCHEMA, live: false };
  }

  async simulateTax(
    req: TaxSimulateRequest,
    fallbackMeta?: {
      propertyType: string;
      structure?: string | null;
      ageYears?: number | null;
      units?: number | null;
      interestRate?: number;
      downPaymentRatio?: number;
    }
  ): Promise<{ data: TaxSimulateResponse; live: boolean }> {
    if (this.mode === 'live') {
      const liveRes = await withBlockingLoad('税務・キャッシュフローを試算中...', async () => {
        try {
          const res = await fetch('/api/backend/viewer/tax-simulate', {
            method: 'POST',
            headers: { ...authHeaders(this.sessionToken), 'Content-Type': 'application/json' },
            body: JSON.stringify(req),
          });
          if (res.ok) {
            const data = (await res.json()) as TaxSimulateResponse;
            if (data?.simulation) {
              return { data, live: true };
            }
          }
        } catch {
          // fall through to deterministic local fallback
        }
        return null;
      });
      if (liveRes) return liveRes;
    }

    const acq = (req.profile_override?.acquisition_scheme ?? {}) as Record<string, number>;
    const fin = (req.profile_override?.financing_and_ops ?? {}) as Record<string, number>;

    const sim = computeLocalTaxSimulation({
      propertyType:
        fallbackMeta?.propertyType ||
        String(req.property.propertyType || 'investmentapartment'),
      askingPriceMan: req.asking_price_man,
      annualRentMan: req.annual_rent_man,
      structure: fallbackMeta?.structure || String(req.property.kouzou || '鉄骨造'),
      ageYears: fallbackMeta?.ageYears ?? 20,
      units: fallbackMeta?.units ?? Number(req.property.soukosu || 8),
      interestRate: fin.loan_interest_rate ?? fallbackMeta?.interestRate ?? 0.018,
      downPaymentRatio: fallbackMeta?.downPaymentRatio ?? 0.3,
      spouseEquityShare: acq.spouse_equity_share,
      primaryLoanShare: acq.primary_loan_share,
      corpLoanShare: acq.corp_loan_share,
    });

    return {
      data: {
        simulation: sim,
        profile: MOCK_TAX_PROFILE_SCHEMA.profile,
      },
      live: false,
    };
  }

  async updateTriage(
    evaluationId: number,
    payload: TriageUpdateRequest
  ): Promise<StoredTriageOverlay> {
    const overlay: StoredTriageOverlay = {
      status: payload.status,
      passReason: payload.passReason ?? null,
      targetBidPriceMan: payload.targetBidPriceMan ?? null,
      reappearPriceMan: payload.reappearPriceMan ?? null,
      updatedAt: new Date().toISOString(),
    };

    const map = loadLocalTriageMap();
    map[evaluationId] = overlay;
    saveLocalTriageMap(map);

    if (this.mode === 'live' && PHASE1_BACKEND_ENABLED) {
      // Fire-and-forget sync to Backend Phase 1 endpoint when available
      fetch(`/api/backend/viewer/triage/${evaluationId}`, {
        method: 'PUT',
        headers: { ...authHeaders(this.sessionToken), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }

    return overlay;
  }

  async getOrGenerateBrief(
    item: ViewerPropertyItem,
    profile: SearchProfile,
    forceRegenerate = false
  ): Promise<AiInvestmentBrief> {
    const cachedMap = loadLocalBriefsMap();
    if (!forceRegenerate && cachedMap[item.id]) {
      return cachedMap[item.id];
    }

    if (this.mode === 'live' && PHASE1_BACKEND_ENABLED) {
      const liveBrief = await withBlockingLoad('AI投資ブリーフを生成中...', async () => {
        try {
          const res = await fetch(`/api/backend/viewer/briefs/${item.id}`, {
            method: forceRegenerate ? 'POST' : 'GET',
            headers: authHeaders(this.sessionToken),
          });
          if (res.ok) {
            const brief = (await res.json()) as AiInvestmentBrief;
            if (brief?.evaluationId) {
              cachedMap[item.id] = brief;
              saveLocalBriefsMap(cachedMap);
              return brief;
            }
          }
        } catch {
          // Phase 2 endpoint not live yet -> synthesize deterministically
        }
        return null;
      });
      if (liveBrief) return liveBrief;
    }

    const brief = synthesizeAiBrief(item, profile);
    cachedMap[item.id] = brief;
    saveLocalBriefsMap(cachedMap);
    return brief;
  }

  async addNote(
    evaluationId: number,
    category: PropertyNote['category'],
    body: string
  ): Promise<PropertyNote> {
    const note: PropertyNote = {
      id: `note-${evaluationId}-${Date.now()}`,
      evaluationId,
      category,
      body: body.trim(),
      createdAt: new Date().toISOString(),
    };
    const map = loadLocalNotesMap();
    map[evaluationId] = [note, ...(map[evaluationId] || [])];
    saveLocalNotesMap(map);

    if (this.mode === 'live' && PHASE1_BACKEND_ENABLED) {
      fetch(`/api/backend/viewer/notes/${evaluationId}`, {
        method: 'POST',
        headers: { ...authHeaders(this.sessionToken), 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, body: note.body }),
      }).catch(() => {});
    }
    return note;
  }

  private parseSecondOpinionUrlPayload(data: {
    data_source?: string;
    property_type?: string;
    property_info?: Record<string, unknown>;
    prediction?: Record<string, unknown>;
  }) {
    const info = data.property_info || {};
    const pred = data.prediction || {};
    const st = info.station1 || info.stationName;
    const walk = info.railwayWalkMinute1 || info.walkMinute;
    const rawPrice = normalizeYenToMan(info.price);
    const askingPriceMan = rawPrice > 0 ? rawPrice : 5000;
    const rawRent = Number(pred.estimated_annual_rent ?? info.annualRent ?? 0);
    let annualRentMan = Math.round(askingPriceMan * 0.072 * 10) / 10;
    if (rawRent >= 10_000) {
      annualRentMan = Math.round((rawRent / 10_000) * 10) / 10;
    } else if (rawRent > 0) {
      annualRentMan = rawRent;
    }
    const fallbackGross =
      askingPriceMan > 0 ? Math.round((annualRentMan / askingPriceMan) * 1000) / 10 : null;
    const expectedGrossYieldPct = Number(pred.expected_gross_yield) || fallbackGross;
    const expectedNetYieldPct =
      Number(pred.expected_net_yield) ||
      (expectedGrossYieldPct ? Math.round(expectedGrossYieldPct * 0.82 * 10) / 10 : null);
    let ageYears: number | null = 20;
    if (typeof info.chikunengetsuStr === 'string') {
      const m = info.chikunengetsuStr.match(/(19\d{2}|20\d{2})/);
      if (m) ageYears = Math.max(0, new Date().getFullYear() - Number(m[1]));
    }
    return {
      dataSource: data.data_source || 'realestate_api',
      propertyType: normalizePropertyCategory(data.property_type || info.propertyType),
      propertyName: String(info.propertyName || info.property_name || info.address || 'URL査定物件'),
      address: String(info.address || '住所未取得'),
      stationSummary: st ? `${String(st)} 徒歩${walk ?? '?'}分` : String(info.traffic || '—'),
      structure: String(info.kouzou || info.structure || '鉄骨造'),
      askingPriceMan,
      annualRentMan,
      predictedPriceMan:
        Number(pred.second_stage_predicted_price ?? pred.first_stage_predicted_price) || null,
      dcfPriceMan: Number(pred.dcf_theoretical_price) || null,
      expectedGrossYieldPct,
      expectedNetYieldPct,
      ageYears,
      units: Number(info.soukosu) || 8,
    };
  }

  async runSecondOpinionByUrl(params: {
    url: string;
    profile: SearchProfile;
    forceRefresh?: boolean;
    onStage?: (stageIndex: number) => void;
  }): Promise<SecondOpinionResult> {
    return withBlockingLoad('URL査定・AI診断を実行中...', async () => {
      params.onStage?.(0);
      let parsed = {
        dataSource: 'mock_estimator',
        propertyName: '個別URL査定物件',
        address: '東京都練馬区（URL取得）',
        stationSummary: '最寄駅確認中',
        structure: '鉄骨造',
        ageYears: 20 as number | null,
        units: 8 as number | null,
        propertyType: normalizePropertyCategory('invest_apartment'),
        askingPriceMan: 6800,
        annualRentMan: 510,
        predictedPriceMan: 7950 as number | null,
        dcfPriceMan: 7420 as number | null,
        expectedGrossYieldPct: 7.5 as number | null,
        expectedNetYieldPct: 6.1 as number | null,
      };

      if (this.mode === 'live') {
        params.onStage?.(1);
        const res = await fetch('/api/backend/evaluation/predict-by-url', {
          method: 'POST',
          headers: { ...authHeaders(this.sessionToken), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: params.url.trim(),
            force_refresh: Boolean(params.forceRefresh),
            interior_score: 3.0,
            layout_score: 3.0,
            property_type: null,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          data_source?: string;
          property_type?: string;
          property_info?: Record<string, unknown>;
          prediction?: Record<string, unknown>;
          message?: string;
          error?: string;
        };
        if (!res.ok || data.success === false) {
          throw new Error(
            data.message || data.error || `URL査定 API が HTTP ${res.status} を返しました。`
          );
        }

        params.onStage?.(2);
        parsed = this.parseSecondOpinionUrlPayload(data);
      } else {
        await new Promise((r) => setTimeout(r, 250));
        params.onStage?.(1);
        await new Promise((r) => setTimeout(r, 250));
        params.onStage?.(2);
        parsed.propertyName = `URL査定候補（${new URL(params.url).hostname}）`;
      }

      params.onStage?.(3);
      return this.buildSecondOpinionResult({
        source: 'url',
        pageUrl: params.url.trim(),
        profile: params.profile,
        ...parsed,
      });
    });
  }

  async runSecondOpinionByManual(params: {
    propertyType: 'mansion' | 'kodate' | 'tochi' | 'apartment';
    propertyName: string;
    address: string;
    station: string;
    walkMin: number;
    askingPriceMan: number;
    annualRentMan: number;
    structure: string;
    builtYear: number;
    units: number;
    landAreaM2: number;
    buildingAreaM2: number;
    profile: SearchProfile;
  }): Promise<SecondOpinionResult> {
    return withBlockingLoad('手動条件で査定を実行中...', async () => {
      let dataSource = 'mock_estimator';
      let predictedPriceMan: number | null = Math.round(params.askingPriceMan * 1.12);
      let dcfPriceMan: number | null = Math.round((params.annualRentMan * 0.82) / 0.062);

      const grossYield =
        params.askingPriceMan > 0
          ? Math.round((params.annualRentMan / params.askingPriceMan) * 1000) / 10
          : 0;

      if (this.mode === 'live') {
        try {
          const res = await fetch(`/api/backend/evaluation/predict/${params.propertyType}`, {
            method: 'POST',
            headers: { ...authHeaders(this.sessionToken), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              property: {
                address: params.address,
                station1: params.station,
                tatemonoMenseki: params.buildingAreaM2,
                tochiMenseki: params.landAreaM2,
                senyuMenseki: params.buildingAreaM2,
                chikunengetsuStr: `${params.builtYear}年1月`,
                railwayWalkMinute1: params.walkMin,
                kouzou: params.structure,
                grossYield,
                annualRent: Math.round(params.annualRentMan * 10_000),
                price: Math.round(params.askingPriceMan * 10_000),
              },
              property_data: {
                address: params.address,
                station1: params.station,
                tatemonoMenseki: params.buildingAreaM2,
                tochiMenseki: params.landAreaM2,
                chikunengetsuStr: `${params.builtYear}年1月`,
                railwayWalkMinute1: params.walkMin,
                kouzou: params.structure,
                grossYield,
                annualRent: Math.round(params.annualRentMan * 10_000),
              },
              interior_score: 3.0,
              layout_score: 3.0,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as Record<string, unknown>;
            dataSource = 'realestate_api';
            predictedPriceMan =
              Number(data.second_stage_predicted_price ?? data.first_stage_predicted_price) ||
              predictedPriceMan;
            if (Number(data.dcf_theoretical_price)) {
              dcfPriceMan = Number(data.dcf_theoretical_price);
            }
          }
        } catch {
          // keep deterministic fallback
        }
      }

      const mappedCategory = normalizePropertyCategory(
        params.propertyType === 'apartment' ? 'invest_apartment' : params.propertyType
      );

      return this.buildSecondOpinionResult({
        source: 'manual',
        dataSource,
        propertyName: params.propertyName || `${params.address} 査定物件`,
        pageUrl: '',
        propertyType: mappedCategory,
        address: params.address,
        stationSummary: `${params.station || '最寄駅'} 徒歩${params.walkMin}分`,
        structure: params.structure,
        ageYears: Math.max(0, new Date().getFullYear() - params.builtYear),
        units: params.units,
        askingPriceMan: params.askingPriceMan,
        annualRentMan: params.annualRentMan,
        predictedPriceMan,
        dcfPriceMan,
        expectedGrossYieldPct: grossYield,
        expectedNetYieldPct: Math.round(grossYield * 0.82 * 10) / 10,
        profile: params.profile,
      });
    });
  }

  private async buildSecondOpinionResult(input: {
    source: 'url' | 'manual';
    dataSource: string;
    propertyName: string;
    pageUrl: string;
    propertyType: ViewerPropertyItem['propertyType'];
    address: string;
    stationSummary: string;
    structure: string;
    ageYears: number | null;
    units: number | null;
    askingPriceMan: number;
    annualRentMan: number;
    predictedPriceMan: number | null;
    dcfPriceMan: number | null;
    expectedGrossYieldPct: number | null;
    expectedNetYieldPct: number | null;
    profile: SearchProfile;
  }): Promise<SecondOpinionResult> {
    const loanTerm = inferLoanTermYears(
      input.structure,
      input.ageYears,
      input.profile.financing.loanTermYears
    );
    const targetBidPriceMan = calcTargetBidPriceMan({
      annualRentMan: input.annualRentMan,
      opexRatio: 0.18,
      downPaymentRatio: input.profile.financing.downPaymentRatio,
      interestRate: input.profile.financing.interestRate,
      loanTermYears: loanTerm,
      minNetYieldPct: input.profile.criteria.minNetYieldPct,
      minDscr: input.profile.criteria.minDscr,
      minAnnualCfMan: input.profile.criteria.minAnnualCfMan,
    });
    const targetBidDiscountPct =
      input.askingPriceMan > 0 && targetBidPriceMan > 0
        ? Math.round(((targetBidPriceMan - input.askingPriceMan) / input.askingPriceMan) * 1000) /
          10
        : null;

    const p10PriceMan = input.predictedPriceMan ? Math.round(input.predictedPriceMan * 0.93) : null;
    const p10DiscountPct =
      p10PriceMan && input.askingPriceMan > 0
        ? Math.round(((p10PriceMan - input.askingPriceMan) / p10PriceMan) * 1000) / 10
        : null;

    const linkedProperty: ViewerPropertyItem = {
      id: Math.floor(Date.now() % 1_000_000) + 500_000,
      propertyId: null,
      company: input.source === 'url' ? 'kenbiya' : 'other',
      propertyType: input.propertyType,
      propertyName: input.propertyName,
      pageUrl: input.pageUrl,
      priceMan: input.askingPriceMan,
      prefecture: input.address.match(/^(東京都|神奈川県|埼玉県|千葉県|大阪府|愛知県)/)?.[1] || '東京都',
      city: input.address.slice(0, 12),
      address: input.address,
      stationName: input.stationSummary.split(' ')[0] || null,
      railwayLine: null,
      walkMin: Number(input.stationSummary.match(/徒歩(\d+)/)?.[1]) || null,
      stationPassengerVolume: null,
      structure: input.structure,
      ageYears: input.ageYears,
      units: input.units,
      landAreaM2: 180,
      buildingAreaM2: 220,
      grossYieldPct: input.expectedGrossYieldPct,
      annualRentMan: input.annualRentMan,
      currentStatus: '査定登録',
      daysOnMarket: 0,
      priceDropCount: 0,
      latestPriceDropMan: null,
      isPublished: true,
      delistedAt: null,
      isAnomaly: false,
      anomalyReason: null,
      qualificationTier: 'exact_pass',
      targetBidPriceMan: targetBidPriceMan || null,
      targetBidDiscountPct,
      evaluation: {
        predictedPriceMan: input.predictedPriceMan,
        p10PriceMan,
        p10DiscountPct,
        dcfPriceMan: input.dcfPriceMan,
        expectedNetYieldPct: input.expectedNetYieldPct,
        sekisanPriceMan: Math.round(input.askingPriceMan * 0.85),
        sekisanRatioPct: 85.0,
        landSekisanRatioPct: 56.0,
        annualCfMan: null,
        dscr: null,
        investmentRating: 'AA',
      },
      riskFlags: {
        isUnbuildable: false,
        isUrbanizationControlArea: false,
        isLeasehold: false,
        retainingWallRisk: 'none',
        roadWidthEstM: 5.0,
        isPsychologicalDefect: false,
        isAsIsCondition: false,
        isSublease: false,
        renovationBudgetTier: 'tier_light',
      },
      triage: {
        status: 'shortlisted',
        passReason: null,
        targetBidPriceMan: targetBidPriceMan || null,
        reappearPriceMan: null,
        updatedAt: new Date().toISOString(),
      },
      briefStatus: 'ready',
    };

    const q = evaluateProfileQualification(linkedProperty, input.profile);
    linkedProperty.qualificationTier = q.tier;
    linkedProperty.evaluation.annualCfMan = q.profileAnnualCfMan;
    linkedProperty.evaluation.dscr = q.profileDscr;

    const taxRes = await this.simulateTax(
      {
        property: toTaxSimulatePropertyPayload(linkedProperty),
        asking_price_man: input.askingPriceMan,
        annual_rent_man: input.annualRentMan,
        profile_override: input.profile.financing.taxProfileOverride,
      },
      {
        propertyType: String(input.propertyType),
        structure: input.structure,
        ageYears: input.ageYears,
        units: input.units,
        interestRate: input.profile.financing.interestRate,
        downPaymentRatio: input.profile.financing.downPaymentRatio,
      }
    );

    const brief = synthesizeAiBrief(linkedProperty, input.profile);

    return {
      source: input.source,
      dataSource: input.dataSource,
      propertyName: input.propertyName,
      pageUrl: input.pageUrl,
      propertyType: normalizePropertyCategory(input.propertyType),
      address: input.address,
      stationSummary: input.stationSummary,
      structure: input.structure,
      ageYears: input.ageYears,
      units: input.units,
      askingPriceMan: input.askingPriceMan,
      annualRentMan: input.annualRentMan,
      predictedPriceMan: input.predictedPriceMan,
      dcfPriceMan: input.dcfPriceMan,
      expectedGrossYieldPct: input.expectedGrossYieldPct,
      expectedNetYieldPct: input.expectedNetYieldPct,
      verdict: brief.verdict,
      verdictSummary: brief.priorityRankReason,
      targetBidPriceMan: brief.targetBidPriceMan,
      targetBidDiscountPct,
      landmineHypotheses: brief.landmineHypotheses,
      brokerQuestions: brief.brokerQuestions,
      taxSimulation: taxRes.data.simulation,
      linkedProperty,
    };
  }

  async getRecommendationFilters(): Promise<{
    data: RecommendationFiltersResponse;
    live: boolean;
  }> {
    if (this.mode === 'live') {
      const liveRes = await withBlockingLoad('ピックアップフィルタ設定を読み込み中...', async () => {
        try {
          const res = await fetch('/api/backend/viewer/recommendation-filters', {
            headers: authHeaders(this.sessionToken),
            cache: 'no-store',
          });
          if (res.ok) {
            const data = (await res.json()) as RecommendationFiltersResponse;
            if (data?.config?.common && data?.config?.categories) {
              return { data, live: true };
            }
          }
        } catch {
          // fall back to local mock
        }
        return null;
      });
      if (liveRes) return liveRes;
    }

    const stored = readLocalJson<RecommendationFiltersResponse | null>(LS_REC_FILTERS_KEY, null);
    return {
      data: stored ?? structuredClone(DEFAULT_RECOMMENDATION_FILTERS),
      live: false,
    };
  }

  async saveRecommendationFilters(params: {
    method: 'PUT' | 'PATCH';
    config?:
      | RecommendationFilterConfig
      | {
          common?: Partial<CommonFilterSettings>;
          categories?: Partial<Record<FilterCategoryKey, Partial<CategoryFilterSettings>>>;
          tracks?: Partial<Record<PickupTrackId, Partial<TrackFilterSettings>>>;
        };
    reset?: boolean;
    expectedVersion: number;
    note?: string;
  }): Promise<
    | { ok: true; data: RecommendationFiltersResponse; live: boolean }
    | { ok: false; conflict: RecommendationFilterConflict }
    | { ok: false; error: string }
  > {
    const payload: Record<string, unknown> = {
      expected_version: params.expectedVersion,
      note: params.note ?? '',
    };
    if (params.reset) {
      payload.reset = true;
    } else if (params.config) {
      payload.config = params.config;
    }

    if (this.mode === 'live') {
      const label = params.reset
        ? 'ピックアップフィルタをデフォルトへ初期化中...'
        : 'ピックアップフィルタ設定を保存中...';
      return withBlockingLoad(label, async () => {
        try {
          const res = await fetch('/api/backend/viewer/recommendation-filters', {
            method: params.method,
            headers: { ...authHeaders(this.sessionToken), 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
          if (res.status === 409) {
            const actualVersion = Number(
              body.actual_version ?? body.current_version ?? params.expectedVersion + 1
            );
            return {
              ok: false,
              conflict: {
                expected_version: params.expectedVersion,
                actual_version: actualVersion,
                message:
                  typeof body.detail === 'string'
                    ? body.detail
                    : typeof body.error === 'string'
                    ? body.error
                    : `送信予定 expected_version=${params.expectedVersion} ≠ DB最新 actual_version=${actualVersion} — 最新設定を再読込してください`,
              },
            };
          }
          if (!res.ok) {
            return {
              ok: false,
              error:
                typeof body.detail === 'string'
                  ? body.detail
                  : typeof body.error === 'string'
                  ? body.error
                  : `保存に失敗しました (HTTP ${res.status})`,
            };
          }
          return { ok: true, data: body as unknown as RecommendationFiltersResponse, live: true };
        } catch {
          return { ok: false, error: 'バックエンド API との通信に失敗しました。' };
        }
      });
    }

    // Mock mode: full optimistic-locking & reset/patch simulation in localStorage
    const current =
      readLocalJson<RecommendationFiltersResponse | null>(LS_REC_FILTERS_KEY, null) ??
      structuredClone(DEFAULT_RECOMMENDATION_FILTERS);

    if (params.expectedVersion !== current.version) {
      return {
        ok: false,
        conflict: {
          expected_version: params.expectedVersion,
          actual_version: current.version,
          message: `送信予定 expected_version=${params.expectedVersion} ≠ DB最新 actual_version=${current.version} — 最新設定を再読込してください`,
        },
      };
    }

    let nextConfig: RecommendationFilterConfig = structuredClone(current.config);
    if (params.reset) {
      nextConfig = structuredClone(current.defaults);
    } else if (params.method === 'PUT' && params.config) {
      nextConfig = structuredClone(params.config as RecommendationFilterConfig);
    } else if (params.method === 'PATCH' && params.config) {
      const partial = params.config as {
        common?: Partial<CommonFilterSettings>;
        categories?: Partial<Record<FilterCategoryKey, Partial<CategoryFilterSettings>>>;
        tracks?: Partial<Record<PickupTrackId, Partial<TrackFilterSettings>>>;
      };
      if (partial.common) {
        nextConfig.common = { ...nextConfig.common, ...partial.common };
      }
      if (partial.categories) {
        for (const [catKey, catPatch] of Object.entries(partial.categories)) {
          const k = catKey as FilterCategoryKey;
          if (catPatch && nextConfig.categories[k]) {
            nextConfig.categories[k] = { ...nextConfig.categories[k], ...catPatch };
          }
        }
      }
      if (partial.tracks) {
        const mergedTracks: Record<PickupTrackId, TrackFilterSettings> = {
          ...structuredClone(DEFAULT_TRACK_SETTINGS),
          ...(nextConfig.tracks ?? {}),
        };
        for (const [tKey, tPatch] of Object.entries(partial.tracks)) {
          const k = tKey as PickupTrackId;
          if (tPatch && mergedTracks[k]) {
            mergedTracks[k] = { ...mergedTracks[k], ...tPatch };
          }
        }
        nextConfig.tracks = mergedTracks;
      }
    }

    const updated: RecommendationFiltersResponse = {
      ...current,
      source: params.reset ? 'default' : 'db',
      version: current.version + 1,
      updated_at: new Date().toISOString(),
      updated_by: 'local-mock@estatescope.jp',
      note: params.note ?? '',
      config: nextConfig,
    };
    writeLocalJson(LS_REC_FILTERS_KEY, updated);
    return { ok: true, data: updated, live: false };
  }
}
