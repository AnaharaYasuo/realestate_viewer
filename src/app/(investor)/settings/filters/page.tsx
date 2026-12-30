'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Check, Plus, RefreshCw, RotateCcw, X } from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import OwnerOnlyGuard from '@/components/investor/OwnerOnlyGuard';
import { DEFAULT_RECOMMENDATION_FILTERS, DEFAULT_TRACK_SETTINGS } from '@/lib/api/client';
import {
  PICKUP_TRACK_META,
  PICKUP_TRACK_ORDER,
  type CategoryFilterSettings,
  type CommonFilterSettings,
  type FilterCategoryKey,
  type PickupTrackId,
  type RecommendationFilterConfig,
  type RecommendationFilterConflict,
  type RecommendationFiltersResponse,
  type TrackFilterSettings,
} from '@/types/estatescope';

const ALL_PREFECTURES = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
  '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県',
  '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県',
  '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県',
  '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県',
  '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
];

const CATEGORY_ORDER: FilterCategoryKey[] = [
  'invest_apartment',
  'invest_kodate',
  'mansion',
  'kodate',
  'tochi',
];

const CATEGORY_SHORT_LABELS: Record<FilterCategoryKey, string> = {
  invest_apartment: '一棟AP',
  invest_kodate: '投資戸建',
  mansion: '中古MS',
  kodate: '中古戸建',
  tochi: '土地',
};

const CATEGORY_FULL_LABELS: Record<FilterCategoryKey, string> = {
  invest_apartment: '一棟アパート',
  invest_kodate: '投資用戸建',
  mansion: '中古マンション',
  kodate: '中古戸建',
  tochi: '土地',
};

type CommonNumericKey =
  | 'lookback_days'
  | 'min_discount_pct'
  | 'max_realistic_discount_pct'
  | 'max_realistic_valuation_ratio'
  | 'max_walk_minutes'
  | 'min_station_passenger_volume'
  | 'min_road_width_m';

type CommonBooleanKey =
  | 'exclude_already_reported'
  | 'exclude_leasehold'
  | 'exclude_non_rebuildable'
  | 'exclude_missing_road_frontage'
  | 'exclude_narrow_road'
  | 'exclude_retaining_wall'
  | 'exclude_urbanization_control_area'
  | 'exclude_severe_cliff_or_hazard'
  | 'exclude_rural_area'
  | 'exclude_bus_access';

const COMMON_NUMERIC_FIELDS: Array<{
  key: CommonNumericKey;
  label: string;
  mobileLabel: string;
  unit: string;
  hint: string;
  step: number;
  min: number;
  max: number;
  fullWidth?: boolean;
}> = [
  {
    key: 'lookback_days',
    label: '対象解析期間 (lookback_days)',
    mobileLabel: '対象解析期間',
    unit: '日',
    hint: '日 (1〜365)',
    step: 1,
    min: 1,
    max: 365,
  },
  {
    key: 'min_discount_pct',
    label: '割安率下限 (min_discount_pct)',
    mobileLabel: '割安率下限',
    unit: '%',
    hint: '% (0〜95)',
    step: 0.5,
    min: 0,
    max: 95,
  },
  {
    key: 'max_realistic_discount_pct',
    label: '割安率上限・安全弁',
    mobileLabel: '割安率上限(安全弁)',
    unit: '%',
    hint: '% (5〜99.9)',
    step: 0.5,
    min: 5,
    max: 99.9,
  },
  {
    key: 'max_realistic_valuation_ratio',
    label: '積算・DCF倍率上限',
    mobileLabel: '積算・DCF倍率上限',
    unit: '倍',
    hint: '倍 (1〜50)',
    step: 0.5,
    min: 1,
    max: 50,
  },
  {
    key: 'max_walk_minutes',
    label: '最寄り駅徒歩上限',
    mobileLabel: '最寄り駅徒歩上限',
    unit: '分',
    hint: '分',
    step: 1,
    min: 1,
    max: 60,
  },
  {
    key: 'min_station_passenger_volume',
    label: '最寄り駅1日乗降客数下限',
    mobileLabel: '乗降客数下限',
    unit: '人/日',
    hint: '人/日',
    step: 1000,
    min: 0,
    max: 500000,
  },
  {
    key: 'min_road_width_m',
    label: '前面道路幅員下限（マンション除く / min_road_width_m）',
    mobileLabel: '前面道路幅員下限（マンション除く）',
    unit: 'm',
    hint: 'm (0〜20)',
    step: 0.1,
    min: 0,
    max: 20,
    fullWidth: true,
  },
];

const COMMON_BOOLEAN_FIELDS: Array<{
  key: CommonBooleanKey;
  label: string;
}> = [
  { key: 'exclude_already_reported', label: 'AIレポート作成済みを除外' },
  { key: 'exclude_leasehold', label: '借地権物件を除外' },
  { key: 'exclude_non_rebuildable', label: '再建築不可・非道路物件を除外' },
  { key: 'exclude_missing_road_frontage', label: '接道未記載を除外（MS除く）' },
  { key: 'exclude_narrow_road', label: '狭小道路を除外（MS除く）' },
  { key: 'exclude_retaining_wall', label: '擁壁・がけ条例物件を除外' },
  { key: 'exclude_urbanization_control_area', label: '市街化調整区域を除外' },
  { key: 'exclude_severe_cliff_or_hazard', label: '土砂レッドゾーン・急傾斜を除外' },
  { key: 'exclude_rural_area', label: '郡部・村などの過疎エリア除外' },
  { key: 'exclude_bus_access', label: '全経路バス利用物件を除外' },
];

interface DiffItem {
  id: string;
  section: 'common' | FilterCategoryKey;
  scopeLabel: string;
  fieldLabel: string;
  fieldKey: string;
  fromText: string;
  toText: string;
}

function sameStringList(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x.localeCompare(y));
  const sb = [...b].sort((x, y) => x.localeCompare(y));
  return sa.every((v, i) => v === sb[i]);
}

function formatNum(val: number | null, unit = ''): string {
  if (val === null || val === undefined) return '指定なし';
  return `${val.toLocaleString('ja-JP')}${unit}`;
}

function formatUpdatedAt(iso: string | null): string {
  if (!iso) return '未保存（既定値）';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function computeDefaultDiffs(
  draft: RecommendationFilterConfig,
  defaults: RecommendationFilterConfig
): DiffItem[] {
  const diffs: DiffItem[] = [];

  for (const field of COMMON_NUMERIC_FIELDS) {
    const cur = draft.common[field.key];
    const def = defaults.common[field.key];
    if (cur !== def) {
      diffs.push({
        id: `common.${field.key}`,
        section: 'common',
        scopeLabel: '共通',
        fieldLabel: field.mobileLabel,
        fieldKey: field.key,
        fromText: formatNum(def, field.unit),
        toText: formatNum(cur, field.unit),
      });
    }
  }

  for (const field of COMMON_BOOLEAN_FIELDS) {
    const cur = draft.common[field.key];
    const def = defaults.common[field.key];
    if (cur !== def) {
      diffs.push({
        id: `common.${field.key}`,
        section: 'common',
        scopeLabel: '共通',
        fieldLabel: field.label,
        fieldKey: field.key,
        fromText: def ? 'ON' : 'OFF',
        toText: cur ? 'ON' : 'OFF',
      });
    }
  }

  if (!sameStringList(draft.common.excluded_prefectures, defaults.common.excluded_prefectures)) {
    diffs.push({
      id: 'common.excluded_prefectures',
      section: 'common',
      scopeLabel: '共通',
      fieldLabel: '除外都道府県リスト',
      fieldKey: 'excluded_prefectures',
      fromText: `${defaults.common.excluded_prefectures.length}件`,
      toText: `${draft.common.excluded_prefectures.length}件`,
    });
  }

  for (const catKey of CATEGORY_ORDER) {
    const curCat = draft.categories[catKey];
    const defCat = defaults.categories[catKey];
    if (!curCat || !defCat) continue;
    const scopeLabel = CATEGORY_FULL_LABELS[catKey];

    if (curCat.enabled !== defCat.enabled) {
      diffs.push({
        id: `${catKey}.enabled`,
        section: catKey,
        scopeLabel,
        fieldLabel: 'ピックアップ有効',
        fieldKey: 'enabled',
        fromText: defCat.enabled ? 'ON' : 'OFF',
        toText: curCat.enabled ? 'ON' : 'OFF',
      });
    }
    if (curCat.stage1_quota !== defCat.stage1_quota) {
      diffs.push({
        id: `${catKey}.stage1_quota`,
        section: catKey,
        scopeLabel,
        fieldLabel: 'Stage 1 一次選抜上限',
        fieldKey: 'stage1_quota',
        fromText: `${defCat.stage1_quota}件`,
        toText: `${curCat.stage1_quota}件`,
      });
    }
    if (curCat.stage2_quota !== defCat.stage2_quota) {
      diffs.push({
        id: `${catKey}.stage2_quota`,
        section: catKey,
        scopeLabel,
        fieldLabel: 'Stage 2 日次配信上限',
        fieldKey: 'stage2_quota',
        fromText: `${defCat.stage2_quota}件`,
        toText: `${curCat.stage2_quota}件`,
      });
    }
    if (curCat.min_units !== defCat.min_units) {
      diffs.push({
        id: `${catKey}.min_units`,
        section: catKey,
        scopeLabel,
        fieldLabel: '最小総戸数',
        fieldKey: 'min_units',
        fromText: formatNum(defCat.min_units, '室'),
        toText: formatNum(curCat.min_units, '室'),
      });
    }
    if (curCat.require_units_known !== defCat.require_units_known) {
      diffs.push({
        id: `${catKey}.require_units_known`,
        section: catKey,
        scopeLabel,
        fieldLabel: '総戸数未記載を除外',
        fieldKey: 'require_units_known',
        fromText: defCat.require_units_known ? 'ON' : 'OFF',
        toText: curCat.require_units_known ? 'ON' : 'OFF',
      });
    }
    if (curCat.min_price_man !== defCat.min_price_man) {
      diffs.push({
        id: `${catKey}.min_price_man`,
        section: catKey,
        scopeLabel,
        fieldLabel: '売出価格下限',
        fieldKey: 'min_price_man',
        fromText: formatNum(defCat.min_price_man, '万円'),
        toText: formatNum(curCat.min_price_man, '万円'),
      });
    }
    if (curCat.max_price_man !== defCat.max_price_man) {
      const defSuffix = defCat.max_price_inclusive ? '万円以下' : '万円未満';
      const curSuffix = curCat.max_price_inclusive ? '万円以下' : '万円未満';
      diffs.push({
        id: `${catKey}.max_price_man`,
        section: catKey,
        scopeLabel,
        fieldLabel: '売出価格上限',
        fieldKey: 'max_price_man',
        fromText: formatNum(defCat.max_price_man, defSuffix),
        toText: formatNum(curCat.max_price_man, curSuffix),
      });
    }
    if (curCat.max_price_inclusive !== defCat.max_price_inclusive) {
      diffs.push({
        id: `${catKey}.max_price_inclusive`,
        section: catKey,
        scopeLabel,
        fieldLabel: '価格上限の境界',
        fieldKey: 'max_price_inclusive',
        fromText: defCat.max_price_inclusive ? 'ON (以下 <=)' : 'OFF (未満 <)',
        toText: curCat.max_price_inclusive ? 'ON (以下 <=)' : 'OFF (未満 <)',
      });
    }
  }

  return diffs;
}

function buildMinimalPatch(
  draft: RecommendationFilterConfig,
  serverConfig: RecommendationFilterConfig
): {
  common?: Partial<CommonFilterSettings>;
  categories?: Partial<Record<FilterCategoryKey, Partial<CategoryFilterSettings>>>;
  tracks?: Partial<Record<PickupTrackId, Partial<TrackFilterSettings>>>;
} {
  const commonPatch: Partial<CommonFilterSettings> = {};
  for (const key of Object.keys(draft.common) as Array<keyof CommonFilterSettings>) {
    if (key === 'excluded_prefectures') {
      if (!sameStringList(draft.common.excluded_prefectures, serverConfig.common.excluded_prefectures)) {
        commonPatch.excluded_prefectures = [...draft.common.excluded_prefectures];
      }
    } else if (draft.common[key] !== serverConfig.common[key]) {
      (commonPatch as Record<string, unknown>)[key] = draft.common[key];
    }
  }

  const categoriesPatch: Partial<Record<FilterCategoryKey, Partial<CategoryFilterSettings>>> = {};
  for (const catKey of CATEGORY_ORDER) {
    const cur = draft.categories[catKey];
    const srv = serverConfig.categories[catKey];
    const catDiff: Partial<CategoryFilterSettings> = {};
    for (const k of Object.keys(cur) as Array<keyof CategoryFilterSettings>) {
      if (cur[k] !== srv[k]) {
        (catDiff as Record<string, unknown>)[k] = cur[k];
      }
    }
    if (Object.keys(catDiff).length > 0) {
      categoriesPatch[catKey] = catDiff;
    }
  }

  const tracksPatch: Partial<Record<PickupTrackId, Partial<TrackFilterSettings>>> = {};
  for (const tid of PICKUP_TRACK_ORDER) {
    const cur = draft.tracks?.[tid] ?? DEFAULT_TRACK_SETTINGS[tid];
    const srv = serverConfig.tracks?.[tid] ?? DEFAULT_TRACK_SETTINGS[tid];
    const tDiff: Partial<TrackFilterSettings> = {};
    for (const k of Object.keys(cur) as Array<keyof TrackFilterSettings>) {
      if (cur[k] !== srv[k]) {
        (tDiff as Record<string, unknown>)[k] = cur[k];
      }
    }
    if (Object.keys(tDiff).length > 0) {
      tracksPatch[tid] = tDiff;
    }
  }

  const out: {
    common?: Partial<CommonFilterSettings>;
    categories?: Partial<Record<FilterCategoryKey, Partial<CategoryFilterSettings>>>;
    tracks?: Partial<Record<PickupTrackId, Partial<TrackFilterSettings>>>;
  } = {};
  if (Object.keys(commonPatch).length > 0) out.common = commonPatch;
  if (Object.keys(categoriesPatch).length > 0) out.categories = categoriesPatch;
  if (Object.keys(tracksPatch).length > 0) out.tracks = tracksPatch;
  return out;
}

export default function PickupFiltersPage() {
  const { isOwner, apiClient, currentUser } = useInvestorApp();

  const [serverData, setServerData] = useState<RecommendationFiltersResponse>(
    DEFAULT_RECOMMENDATION_FILTERS
  );
  const [draft, setDraft] = useState<RecommendationFilterConfig>(
    DEFAULT_RECOMMENDATION_FILTERS.config
  );
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isLiveSource, setIsLiveSource] = useState(false);

  const [mobileTab, setMobileTab] = useState<'common' | 'category'>('common');
  const [activeCategory, setActiveCategory] = useState<FilterCategoryKey>('invest_apartment');
  const [showPrefPicker, setShowPrefPicker] = useState(false);

  const [conflict, setConflict] = useState<RecommendationFilterConflict | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadFilters = useCallback(async () => {
    setLoading(true);
    setConflict(null);
    setStatusMessage(null);
    try {
      const res = await apiClient.getRecommendationFilters();
      setServerData(res.data);
      const nextDraft = structuredClone(res.data.config);
      nextDraft.tracks = {
        ...structuredClone(DEFAULT_TRACK_SETTINGS),
        ...(nextDraft.tracks ?? {}),
      };
      setDraft(nextDraft);
      setNote(res.data.note || '');
      setIsLiveSource(res.live);
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    if (!isOwner) return;
    void loadFilters();
  }, [isOwner, loadFilters]);

  const allDiffs = useMemo(
    () => computeDefaultDiffs(draft, serverData.defaults),
    [draft, serverData.defaults]
  );
  const commonDiffCount = useMemo(
    () => allDiffs.filter((d) => d.section === 'common').length,
    [allDiffs]
  );
  const categoryDiffCount = useMemo(
    () => allDiffs.filter((d) => d.section !== 'common').length,
    [allDiffs]
  );
  const commonOnCount = useMemo(
    () => COMMON_BOOLEAN_FIELDS.filter((f) => draft.common[f.key]).length,
    [draft.common]
  );
  const enabledCategoryCount = useMemo(
    () => CATEGORY_ORDER.filter((k) => draft.categories[k]?.enabled).length,
    [draft.categories]
  );

  const activeCatConfig = draft.categories[activeCategory];
  const activeCatDefault = serverData.defaults.categories[activeCategory];

  const getTrackDraft = (tid: PickupTrackId): TrackFilterSettings =>
    draft.tracks?.[tid] ?? DEFAULT_TRACK_SETTINGS[tid];

  const updateTrackField = <K extends keyof TrackFilterSettings>(
    tid: PickupTrackId,
    field: K,
    val: TrackFilterSettings[K]
  ) => {
    setDraft((prev) => ({
      ...prev,
      tracks: {
        ...DEFAULT_TRACK_SETTINGS,
        ...(prev.tracks ?? {}),
        [tid]: {
          ...(prev.tracks?.[tid] ?? DEFAULT_TRACK_SETTINGS[tid]),
          [field]: val,
        },
      },
    }));
  };

  const updateCommonNumeric = (key: CommonNumericKey, raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    setDraft((prev) => ({
      ...prev,
      common: { ...prev.common, [key]: parsed },
    }));
  };

  const toggleCommonBoolean = (key: CommonBooleanKey) => {
    setDraft((prev) => ({
      ...prev,
      common: { ...prev.common, [key]: !prev.common[key] },
    }));
  };

  const toggleExcludedPref = (pref: string) => {
    setDraft((prev) => {
      const exists = prev.common.excluded_prefectures.includes(pref);
      const next = exists
        ? prev.common.excluded_prefectures.filter((p) => p !== pref)
        : [...prev.common.excluded_prefectures, pref];
      return {
        ...prev,
        common: { ...prev.common, excluded_prefectures: next },
      };
    });
  };

  const updateCategoryField = <K extends keyof CategoryFilterSettings>(
    catKey: FilterCategoryKey,
    field: K,
    val: CategoryFilterSettings[K]
  ) => {
    setDraft((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [catKey]: {
          ...prev.categories[catKey],
          [field]: val,
        },
      },
    }));
  };

  const handleSave = async (method: 'PUT' | 'PATCH') => {
    setSaving(true);
    setConflict(null);
    setStatusMessage(null);
    try {
      const patchBody = method === 'PATCH' ? buildMinimalPatch(draft, serverData.config) : undefined;
      const hasPatchKeys =
        patchBody &&
        (patchBody.common !== undefined ||
          patchBody.categories !== undefined ||
          patchBody.tracks !== undefined);

      const res = await apiClient.saveRecommendationFilters({
        method,
        config: method === 'PATCH' && hasPatchKeys ? patchBody : draft,
        expectedVersion: serverData.version,
        note: note.trim(),
      });

      if (res.ok) {
        setServerData(res.data);
        setDraft(structuredClone(res.data.config));
        setNote(res.data.note || '');
        setIsLiveSource(res.live);
        setStatusMessage({
          type: 'success',
          text: `${method} 保存が完了しました（version: v${res.data.version} / source: ${res.data.source}）`,
        });
      } else if ('conflict' in res) {
        setConflict(res.conflict);
      } else {
        setStatusMessage({ type: 'error', text: res.error });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setConflict(null);
    setStatusMessage(null);
    try {
      const res = await apiClient.saveRecommendationFilters({
        method: 'PUT',
        reset: true,
        expectedVersion: serverData.version,
        note: note.trim() || '初期値へリセット',
      });
      if (res.ok) {
        setServerData(res.data);
        setDraft(structuredClone(res.data.config));
        setNote(res.data.note || '');
        setIsLiveSource(res.live);
        setStatusMessage({
          type: 'success',
          text: `初期値へリセットしました（version: v${res.data.version}）`,
        });
      } else if ('conflict' in res) {
        setConflict(res.conflict);
      } else {
        setStatusMessage({ type: 'error', text: res.error });
      }
    } finally {
      setSaving(false);
    }
  };

  const defaultSummaryForCategory = (catKey: FilterCategoryKey): string => {
    const def = serverData.defaults.categories[catKey];
    const parts: string[] = [];
    if (def.min_units !== null) parts.push(`${def.min_units}室以上`);
    if (def.require_units_known) parts.push('未記載除外ON');
    if (def.max_price_man !== null) {
      parts.push(
        `${def.max_price_man.toLocaleString('ja-JP')}万円${def.max_price_inclusive ? '以下' : '未満'}`
      );
    }
    if (parts.length === 0) parts.push(`S1:${def.stage1_quota}件 / S2:${def.stage2_quota}件`);
    return parts.join('・');
  };

  if (!isOwner) {
    return <OwnerOnlyGuard featureName="ピックアップ一次フィルタ設定" />;
  }

  return (
    <div className="space-y-3">
      {/* Mobile TopBar (exact Figma 06_Mobile_ピックアップ一次フィルタ設定) */}
      <header className="lg:hidden -mx-3 -mt-2.5 mb-1 sticky top-0 z-30 bg-white border-b border-[#D1D5DB] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Link
              href="/settings"
              aria-label="事前条件＆融資前提へ戻る"
              className="w-6 h-6 -ml-1 rounded hover:bg-[#F3F4F6] inline-flex items-center justify-center text-[#111827] shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <h1 className="text-[14px] font-bold text-[#111827] truncate">
              ピックアップ一次フィルタ設定
            </h1>
          </div>
          <p className="text-[9px] text-[#6B7280] pl-6 truncate">
            事前条件＆融資前提 &gt; 共通18項目・5カテゴリ
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[9px] font-bold">
            {serverData.source}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#075985] text-[9px] font-bold font-mono tabular-nums">
            v{serverData.version}
          </span>
        </div>
      </header>

      {/* Desktop TopBar (exact Figma 07_Desktop_事前条件＆ピックアップフィルタ設定) */}
      <section className="hidden lg:flex items-center justify-between gap-4 bg-white border border-[#D1D5DB] rounded-lg px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-[18px] font-bold text-[#111827] leading-tight">
              事前条件・ピックアップ一次フィルタ設定
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10px] font-bold">
              source: {serverData.source}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#075985] text-[10px] font-bold font-mono tabular-nums">
              version: v{serverData.version}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                allDiffs.length > 0
                  ? 'bg-[#FEF3C7] text-[#92400E]'
                  : 'bg-[#E5E7EB] text-[#4B5563]'
              }`}
            >
              デフォルト差分: {allDiffs.length}件
            </span>
          </div>
          <p className="text-[10px] text-[#6B7280] mt-1 font-mono truncate">
            config_key: {serverData.config_key} ｜ 最終更新: {formatUpdatedAt(serverData.updated_at)}
            {serverData.updated_by ? ` (${serverData.updated_by})` : ''} ｜ API: GET / PUT / PATCH /api/viewer/recommendation-filters
            {isLiveSource ? '' : ' (mock)'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleReset()}
            className="min-h-[44px] px-3.5 rounded-lg bg-white border border-[#4d4d4d] hover:bg-[#f2f2f2] text-[12px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" />
            <span>初期値リセット (reset: true)</span>
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave('PATCH')}
            className="min-h-[44px] px-4 rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <span>
              {saving
                ? '保存中...'
                : `変更を保存 (PATCH / expected_version: ${serverData.version})`}
            </span>
          </button>
        </div>
      </section>

      {/* Mobile 2-Tab Segmented Bar (exact Figma 06_Mobile) */}
      <div className="lg:hidden grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMobileTab('common')}
          className={`h-9 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
            mobileTab === 'common'
              ? 'bg-[#1F2937] text-white'
              : 'bg-white border border-[#D1D5DB] text-[#4B5563]'
          }`}
        >
          共通ハード除外 (18){commonDiffCount > 0 ? ` • ${commonDiffCount}` : ''}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('category')}
          className={`h-9 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
            mobileTab === 'category'
              ? 'bg-[#1F2937] text-white'
              : 'bg-white border border-[#D1D5DB] text-[#4B5563]'
          }`}
        >
          カテゴリ別閾値 (5){categoryDiffCount > 0 ? ` • ${categoryDiffCount}` : ''}
        </button>
      </div>

      {/* 409 Conflict Banner (exact Figma red optimistic-lock banner) */}
      {conflict && (
        <div
          role="alert"
          className="bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#991B1B] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#991B1B]">
                409 Conflict（楽観ロック競合）: expected v{conflict.expected_version} ≠ actual v{conflict.actual_version}
              </div>
              <p className="text-[10px] text-[#991B1B]/90 mt-0.5">{conflict.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadFilters()}
            className="h-7 px-3 rounded bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-[10px] font-bold shrink-0 cursor-pointer"
          >
            最新設定を再読込
          </button>
        </div>
      )}

      {/* Save Feedback Banner */}
      {statusMessage && (
        <div
          role="status"
          className={`rounded-lg border px-3.5 py-2 text-[11px] font-medium flex items-center justify-between gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-[#DCFCE7] border-[#166534] text-[#166534]'
              : 'bg-[#FEE2E2] border-[#991B1B] text-[#991B1B]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {statusMessage.type === 'success' ? (
              <Check className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="閉じる"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-[#D1D5DB] rounded-lg p-8 flex items-center justify-center gap-2 text-xs text-[#6B7280]">
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>ピックアップ一次フィルタ設定を読み込んでいます...</span>
        </div>
      ) : (
        /* Main 2-Column Grid on Desktop (07_Desktop) / Tabbed Stack on Mobile (06_Mobile) */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
          {/* LEFT COLUMN: 1. CommonFilterSettings (18 fields) */}
          <div className={mobileTab === 'common' ? 'space-y-3' : 'hidden lg:block space-y-3'}>
            {/* Desktop combined card / Mobile split cards (Card 1 + Card 2) */}
            <section className="bg-white border border-[#D1D5DB] rounded-lg p-3.5 lg:p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[12px] font-bold text-[#111827]">
                  <span className="lg:hidden">1. 共通数値閾値（7項目）</span>
                  <span className="hidden lg:inline">
                    1. 共通ハード除外・数値閾値（CommonFilterSettings 全18項目）
                  </span>
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold tabular-nums ${
                    commonDiffCount > 0
                      ? 'bg-[#FEF3C7] text-[#92400E]'
                      : 'bg-[#E5E7EB] text-[#4B5563]'
                  }`}
                >
                  差分 {commonDiffCount}件
                </span>
              </div>

              {/* Dual-Range Slider for Discount Rate (min_discount_pct ~ max_realistic_discount_pct) */}
              {(() => {
                const minPct = draft.common.min_discount_pct;
                const maxPct = draft.common.max_realistic_discount_pct;
                const defMin = serverData.defaults.common.min_discount_pct;
                const defMax = serverData.defaults.common.max_realistic_discount_pct;
                const isRangeDiff = minPct !== defMin || maxPct !== defMax;
                const clampedMin = Math.max(0, Math.min(95, Number.isFinite(minPct) ? minPct : 0));
                const clampedMax = Math.max(
                  clampedMin + 1,
                  Math.min(99.9, Number.isFinite(maxPct) ? maxPct : 85)
                );
                return (
                  <div
                    className={`rounded-lg border p-3.5 space-y-3 ${
                      isRangeDiff
                        ? 'bg-[#FEF3C7]/40 border-[#92400E]'
                        : 'bg-[#f0f9ff]/60 border-[#0066be]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[12px] font-bold text-[#1a1a1a]">
                          割安率の許容レンジ（下限 〜 上限・安全弁）
                        </div>
                        <p className="text-[11px] text-[#4d4d4d]">
                          下限未満は除外、上限超はデータ異常の安全弁として自動隔離します。
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[#00428c] text-white text-[12px] font-bold font-mono tabular-nums">
                        {clampedMin}% 〜 {clampedMax}%
                      </span>
                    </div>

                    {/* Visual Dual-Range Bar with overlapping range inputs */}
                    <div className="relative pt-3 pb-1">
                      <div className="relative h-2.5 w-full rounded-full bg-[#e6e6e6] border border-[#7f7f7f]">
                        <div
                          className="absolute top-0 bottom-0 bg-[#00428c] rounded-full"
                          style={{
                            left: `${clampedMin}%`,
                            width: `${Math.max(0, clampedMax - clampedMin)}%`,
                          }}
                        />
                        <div
                          className="absolute top-0 bottom-0 right-0 bg-[#fdeeee] rounded-r-full"
                          style={{ width: `${Math.max(0, 100 - clampedMax)}%` }}
                        />
                      </div>
                      <div className="relative -mt-4 h-6">
                        <input
                          type="range"
                          aria-label="割安率下限 (%)"
                          min={0}
                          max={95}
                          step={0.5}
                          value={clampedMin}
                          onChange={(e) => {
                            const next = Math.min(Number(e.target.value), clampedMax - 1);
                            updateCommonNumeric('min_discount_pct', String(next));
                          }}
                          className="pointer-events-none absolute inset-0 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-[#00428c] [&::-webkit-slider-thumb]:cursor-pointer"
                        />
                        <input
                          type="range"
                          aria-label="割安率上限・安全弁 (%)"
                          min={5}
                          max={99.9}
                          step={0.5}
                          value={clampedMax}
                          onChange={(e) => {
                            const next = Math.max(Number(e.target.value), clampedMin + 1);
                            updateCommonNumeric('max_realistic_discount_pct', String(next));
                          }}
                          className="pointer-events-none absolute inset-0 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-[#ce0000] [&::-webkit-slider-thumb]:cursor-pointer"
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-[#666666] font-mono tabular-nums mt-0.5">
                        <span>0%</span>
                        <span>25%</span>
                        <span>50%</span>
                        <span>75%</span>
                        <span>100%</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-[#4B5563]">
                            割安率下限 (min_discount_pct)
                          </span>
                          {minPct !== defMin && (
                            <span className="text-[9px] font-bold text-[#92400E] font-mono tabular-nums">
                              既定:{defMin}%
                            </span>
                          )}
                        </div>
                        <div className="h-9 px-2.5 rounded-[5px] border border-[#0066be] bg-white flex items-center justify-between gap-1.5">
                          <input
                            type="number"
                            step={0.5}
                            min={0}
                            max={95}
                            value={minPct}
                            onChange={(e) => updateCommonNumeric('min_discount_pct', e.target.value)}
                            className="w-full bg-transparent text-[12px] font-bold font-mono tabular-nums text-[#111827] focus:outline-none"
                          />
                          <span className="text-[10px] text-[#6B7280] shrink-0">%</span>
                        </div>
                      </label>

                      <label className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-[#a90000]">
                            割安率上限・安全弁
                          </span>
                          {maxPct !== defMax && (
                            <span className="text-[9px] font-bold text-[#92400E] font-mono tabular-nums">
                              既定:{defMax}%
                            </span>
                          )}
                        </div>
                        <div className="h-9 px-2.5 rounded-[5px] border border-[#ce0000] bg-white flex items-center justify-between gap-1.5">
                          <input
                            type="number"
                            step={0.5}
                            min={5}
                            max={99.9}
                            value={maxPct}
                            onChange={(e) =>
                              updateCommonNumeric('max_realistic_discount_pct', e.target.value)
                            }
                            className="w-full bg-transparent text-[12px] font-bold font-mono tabular-nums text-[#111827] focus:outline-none"
                          />
                          <span className="text-[10px] text-[#6B7280] shrink-0">%</span>
                        </div>
                      </label>
                    </div>
                  </div>
                );
              })()}

              {/* Remaining 5 Numeric Threshold Inputs */}
              <div className="grid grid-cols-2 gap-2.5">
                {COMMON_NUMERIC_FIELDS.filter(
                  (f) => f.key !== 'min_discount_pct' && f.key !== 'max_realistic_discount_pct'
                ).map((field) => {
                  const val = draft.common[field.key];
                  const def = serverData.defaults.common[field.key];
                  const isDiff = val !== def;
                  return (
                    <label
                      key={field.key}
                      className={`space-y-1 ${field.fullWidth ? 'col-span-2' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9px] lg:text-[10px] font-medium text-[#4B5563] truncate">
                          <span className="lg:hidden">{field.mobileLabel}</span>
                          <span className="hidden lg:inline">{field.label}</span>
                        </span>
                        {isDiff && (
                          <span className="text-[8px] font-bold text-[#92400E] shrink-0 font-mono tabular-nums">
                            既定:{def.toLocaleString('ja-JP')}
                          </span>
                        )}
                      </div>
                      <div
                        className={`h-8 px-2.5 rounded-[5px] border flex items-center justify-between gap-1.5 ${
                          isDiff
                            ? 'bg-[#FEF3C7] border-[#92400E]'
                            : 'bg-[#F9FAFB] border-[#D1D5DB]'
                        }`}
                      >
                        <input
                          type="number"
                          step={field.step}
                          min={field.min}
                          max={field.max}
                          value={val}
                          onChange={(e) => updateCommonNumeric(field.key, e.target.value)}
                          className={`w-full bg-transparent text-[11px] font-bold font-mono tabular-nums focus:outline-none ${
                            isDiff ? 'text-[#92400E]' : 'text-[#111827]'
                          }`}
                        />
                        <span className="text-[9px] text-[#6B7280] shrink-0 whitespace-nowrap">
                          <span className="lg:hidden">{field.unit}</span>
                          <span className="hidden lg:inline">{field.hint}</span>
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Divider */}
              <div className="h-px bg-[#E5E7EB]" />

              {/* 10 Hard-Exclusion Toggles */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-bold text-[#111827]">
                    <span className="lg:hidden">2. </span>ハード除外トグル（10項目・既定すべてON）
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold font-mono tabular-nums ${
                      commonOnCount === 10
                        ? 'bg-[#DCFCE7] text-[#166534]'
                        : 'bg-[#FEF3C7] text-[#92400E]'
                    }`}
                  >
                    {commonOnCount}/10 ON
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {COMMON_BOOLEAN_FIELDS.map((field) => {
                    const isOn = draft.common[field.key];
                    const def = serverData.defaults.common[field.key];
                    const isDiff = isOn !== def;
                    return (
                      <button
                        key={field.key}
                        type="button"
                        onClick={() => toggleCommonBoolean(field.key)}
                        className={`min-h-[30px] px-2.5 py-1.5 rounded-[5px] border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                          isDiff
                            ? 'bg-[#FEF3C7] border-[#92400E]'
                            : 'bg-[#F9FAFB] border-[#D1D5DB] hover:bg-[#F3F4F6]'
                        }`}
                      >
                        <span
                          className={`text-[10px] font-medium leading-tight ${
                            isDiff ? 'text-[#92400E]' : 'text-[#111827]'
                          }`}
                        >
                          {field.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${
                            isOn
                              ? 'bg-[#1F2937] text-white'
                              : 'bg-white border border-[#92400E] text-[#92400E]'
                          }`}
                        >
                          {isOn ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Excluded Prefectures Chips */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-[#111827]">
                    除外都道府県リスト（excluded_prefectures・既定: 関西2府4県）
                  </span>
                  {!sameStringList(
                    draft.common.excluded_prefectures,
                    serverData.defaults.common.excluded_prefectures
                  ) && (
                    <span className="text-[8px] font-bold text-[#92400E]">変更あり</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {draft.common.excluded_prefectures.map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      onClick={() => toggleExcludedPref(pref)}
                      className="h-6 px-2.5 rounded-full bg-[#1F2937] hover:bg-[#111827] text-white text-[9px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{pref}</span>
                      <span aria-hidden="true">×</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowPrefPicker((v) => !v)}
                    className="h-6 px-2.5 rounded-full bg-[#E5E7EB] hover:bg-[#D1D5DB] text-[#4B5563] text-[9px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>都道府県追加</span>
                  </button>
                </div>

                {showPrefPicker && (
                  <div className="p-2.5 rounded-md bg-[#F9FAFB] border border-[#D1D5DB] flex flex-wrap gap-1 max-h-36 overflow-y-auto">
                    {ALL_PREFECTURES.map((pref) => {
                      const selected = draft.common.excluded_prefectures.includes(pref);
                      return (
                        <button
                          key={pref}
                          type="button"
                          onClick={() => toggleExcludedPref(pref)}
                          className={`px-2 py-0.5 rounded text-[9px] font-bold cursor-pointer ${
                            selected
                              ? 'bg-[#1F2937] text-white'
                              : 'bg-white border border-[#D1D5DB] text-[#4B5563] hover:bg-[#E5E7EB]'
                          }`}
                        >
                          {pref}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: 2. Category Editor + 3. Default Diff Highlight + 4. Note & Save */}
          <div className="space-y-3">
            {/* 2. Category Threshold Editor (5 categories) */}
            <section
              className={`bg-white border border-[#D1D5DB] rounded-lg p-3.5 lg:p-4 space-y-3 ${
                mobileTab === 'category' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[12px] font-bold text-[#111827]">
                  <span className="lg:hidden">
                    3. カテゴリ別閾値（{CATEGORY_FULL_LABELS[activeCategory]}選択中）
                  </span>
                  <span className="hidden lg:inline">2. カテゴリ別閾値エディタ（5種別）</span>
                </h2>
                <span className="hidden lg:inline-flex px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[9px] font-bold font-mono tabular-nums">
                  有効: {enabledCategoryCount} / 5種別
                </span>
                <span className="lg:hidden px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#075985] text-[9px] font-bold font-mono tabular-nums">
                  S1:{activeCatConfig.stage1_quota} / S2:{activeCatConfig.stage2_quota}
                </span>
              </div>

              {/* 5 Category Tabs */}
              <div className="grid grid-cols-5 gap-1.5">
                {CATEGORY_ORDER.map((catKey) => {
                  const cfg = draft.categories[catKey];
                  const isActive = catKey === activeCategory;
                  const catHasDiff = allDiffs.some((d) => d.section === catKey);
                  return (
                    <button
                      key={catKey}
                      type="button"
                      onClick={() => setActiveCategory(catKey)}
                      className={`rounded-md px-1.5 py-1.5 border text-left transition-colors cursor-pointer relative ${
                        isActive
                          ? 'bg-[#1F2937] border-[#1F2937] text-white'
                          : 'bg-[#F9FAFB] border-[#D1D5DB] text-[#111827] hover:bg-[#E5E7EB]/60'
                      }`}
                    >
                      <div className="text-[9px] lg:text-[10px] font-bold truncate">
                        <span className="lg:hidden">{CATEGORY_SHORT_LABELS[catKey]}</span>
                        <span className="hidden lg:inline">{CATEGORY_FULL_LABELS[catKey]}</span>
                      </div>
                      <div
                        className={`hidden lg:block text-[9px] font-mono tabular-nums mt-0.5 ${
                          isActive ? 'text-[#E5E7EB]' : 'text-[#6B7280]'
                        }`}
                      >
                        S1:{cfg.stage1_quota} / S2:{cfg.stage2_quota}
                      </div>
                      {catHasDiff && (
                        <span
                          className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#F59E0B]"
                          title="既定値から変更あり"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Active Category Subheader */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="text-[10px] lg:text-[11px] font-bold text-[#111827] truncate">
                  {CATEGORY_FULL_LABELS[activeCategory]} ({activeCategory}) — 既定:{' '}
                  {defaultSummaryForCategory(activeCategory)}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateCategoryField(activeCategory, 'enabled', !activeCatConfig.enabled)
                  }
                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 cursor-pointer ${
                    activeCatConfig.enabled
                      ? 'bg-[#DCFCE7] text-[#166534]'
                      : 'bg-[#FEE2E2] text-[#991B1B]'
                  }`}
                >
                  enabled: {activeCatConfig.enabled ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* 6 Category Fields (2-column grid) */}
              <div className="grid grid-cols-2 gap-2.5">
                {/* stage1_quota */}
                <label className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] font-medium text-[#4B5563] truncate">
                      Stage 1 一次選抜上限 (stage1_quota)
                    </span>
                    {activeCatConfig.stage1_quota !== activeCatDefault.stage1_quota && (
                      <span className="text-[8px] font-bold text-[#92400E] shrink-0 font-mono">
                        既定:{activeCatDefault.stage1_quota}
                      </span>
                    )}
                  </div>
                  <div
                    className={`h-8 px-2.5 rounded-[5px] border flex items-center justify-between gap-1.5 ${
                      activeCatConfig.stage1_quota !== activeCatDefault.stage1_quota
                        ? 'bg-[#FEF3C7] border-[#92400E]'
                        : 'bg-[#F9FAFB] border-[#D1D5DB]'
                    }`}
                  >
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={activeCatConfig.stage1_quota}
                      onChange={(e) =>
                        updateCategoryField(activeCategory, 'stage1_quota', Number(e.target.value))
                      }
                      className={`w-full bg-transparent text-[11px] font-bold font-mono tabular-nums focus:outline-none ${
                        activeCatConfig.stage1_quota !== activeCatDefault.stage1_quota
                          ? 'text-[#92400E]'
                          : 'text-[#111827]'
                      }`}
                    />
                    <span className="text-[9px] text-[#6B7280] shrink-0">件</span>
                  </div>
                </label>

                {/* stage2_quota */}
                <label className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] font-medium text-[#4B5563] truncate">
                      Stage 2 日次配信上限 (stage2_quota)
                    </span>
                    {activeCatConfig.stage2_quota !== activeCatDefault.stage2_quota && (
                      <span className="text-[8px] font-bold text-[#92400E] shrink-0 font-mono">
                        既定:{activeCatDefault.stage2_quota}
                      </span>
                    )}
                  </div>
                  <div
                    className={`h-8 px-2.5 rounded-[5px] border flex items-center justify-between gap-1.5 ${
                      activeCatConfig.stage2_quota !== activeCatDefault.stage2_quota
                        ? 'bg-[#FEF3C7] border-[#92400E]'
                        : 'bg-[#F9FAFB] border-[#D1D5DB]'
                    }`}
                  >
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={activeCatConfig.stage2_quota}
                      onChange={(e) =>
                        updateCategoryField(activeCategory, 'stage2_quota', Number(e.target.value))
                      }
                      className={`w-full bg-transparent text-[11px] font-bold font-mono tabular-nums focus:outline-none ${
                        activeCatConfig.stage2_quota !== activeCatDefault.stage2_quota
                          ? 'text-[#92400E]'
                          : 'text-[#111827]'
                      }`}
                    />
                    <span className="text-[9px] text-[#6B7280] shrink-0">件</span>
                  </div>
                </label>

                {/* min_units */}
                <label className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] font-medium text-[#4B5563] truncate">
                      最小総戸数 (min_units)
                    </span>
                    {activeCatConfig.min_units !== activeCatDefault.min_units && (
                      <span className="text-[8px] font-bold text-[#92400E] shrink-0 font-mono">
                        既定:{formatNum(activeCatDefault.min_units)}
                      </span>
                    )}
                  </div>
                  <div
                    className={`h-8 px-2.5 rounded-[5px] border flex items-center justify-between gap-1.5 ${
                      activeCatConfig.min_units !== activeCatDefault.min_units
                        ? 'bg-[#FEF3C7] border-[#92400E]'
                        : 'bg-[#F9FAFB] border-[#D1D5DB]'
                    }`}
                  >
                    <input
                      type="number"
                      min={1}
                      max={500}
                      placeholder="指定なし"
                      value={activeCatConfig.min_units ?? ''}
                      onChange={(e) =>
                        updateCategoryField(
                          activeCategory,
                          'min_units',
                          e.target.value === '' ? null : Number(e.target.value)
                        )
                      }
                      className={`w-full bg-transparent text-[11px] font-bold font-mono tabular-nums focus:outline-none placeholder:font-sans placeholder:font-normal placeholder:text-[#6B7280] ${
                        activeCatConfig.min_units !== activeCatDefault.min_units
                          ? 'text-[#92400E]'
                          : 'text-[#111827]'
                      }`}
                    />
                    <span className="text-[9px] text-[#6B7280] shrink-0 whitespace-nowrap">
                      室 (nullable)
                    </span>
                  </div>
                </label>

                {/* min_price_man */}
                <label className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] font-medium text-[#4B5563] truncate">
                      売出価格下限 (min_price_man)
                    </span>
                    {activeCatConfig.min_price_man !== activeCatDefault.min_price_man && (
                      <span className="text-[8px] font-bold text-[#92400E] shrink-0 font-mono">
                        既定:{formatNum(activeCatDefault.min_price_man)}
                      </span>
                    )}
                  </div>
                  <div
                    className={`h-8 px-2.5 rounded-[5px] border flex items-center justify-between gap-1.5 ${
                      activeCatConfig.min_price_man !== activeCatDefault.min_price_man
                        ? 'bg-[#FEF3C7] border-[#92400E]'
                        : 'bg-[#F9FAFB] border-[#D1D5DB]'
                    }`}
                  >
                    <input
                      type="number"
                      min={1}
                      max={500000}
                      step={500}
                      placeholder="指定なし"
                      value={activeCatConfig.min_price_man ?? ''}
                      onChange={(e) =>
                        updateCategoryField(
                          activeCategory,
                          'min_price_man',
                          e.target.value === '' ? null : Number(e.target.value)
                        )
                      }
                      className={`w-full bg-transparent text-[11px] font-bold font-mono tabular-nums focus:outline-none placeholder:font-sans placeholder:font-normal placeholder:text-[#6B7280] ${
                        activeCatConfig.min_price_man !== activeCatDefault.min_price_man
                          ? 'text-[#92400E]'
                          : 'text-[#111827]'
                      }`}
                    />
                    <span className="text-[9px] text-[#6B7280] shrink-0">万円</span>
                  </div>
                </label>

                {/* max_price_man */}
                <label className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] font-medium text-[#4B5563] truncate">
                      売出価格上限 (max_price_man)
                    </span>
                    {activeCatConfig.max_price_man !== activeCatDefault.max_price_man && (
                      <span className="text-[8px] font-bold text-[#92400E] shrink-0 font-mono">
                        既定:{formatNum(activeCatDefault.max_price_man)}
                      </span>
                    )}
                  </div>
                  <div
                    className={`h-8 px-2.5 rounded-[5px] border flex items-center justify-between gap-1.5 ${
                      activeCatConfig.max_price_man !== activeCatDefault.max_price_man
                        ? 'bg-[#FEF3C7] border-[#92400E]'
                        : 'bg-[#F9FAFB] border-[#D1D5DB]'
                    }`}
                  >
                    <input
                      type="number"
                      min={1}
                      max={500000}
                      step={500}
                      placeholder="指定なし"
                      value={activeCatConfig.max_price_man ?? ''}
                      onChange={(e) =>
                        updateCategoryField(
                          activeCategory,
                          'max_price_man',
                          e.target.value === '' ? null : Number(e.target.value)
                        )
                      }
                      className={`w-full bg-transparent text-[11px] font-bold font-mono tabular-nums focus:outline-none placeholder:font-sans placeholder:font-normal placeholder:text-[#6B7280] ${
                        activeCatConfig.max_price_man !== activeCatDefault.max_price_man
                          ? 'text-[#92400E]'
                          : 'text-[#111827]'
                      }`}
                    />
                    <span className="text-[9px] text-[#6B7280] shrink-0">万円</span>
                  </div>
                </label>

                {/* max_price_inclusive */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] font-medium text-[#4B5563] truncate">
                      価格上限の境界 (max_price_inclusive)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateCategoryField(
                        activeCategory,
                        'max_price_inclusive',
                        !activeCatConfig.max_price_inclusive
                      )
                    }
                    className={`w-full h-8 px-2.5 rounded-[5px] border flex items-center justify-between gap-1.5 cursor-pointer ${
                      activeCatConfig.max_price_inclusive !== activeCatDefault.max_price_inclusive
                        ? 'bg-[#FEF3C7] border-[#92400E]'
                        : 'bg-[#F9FAFB] border-[#D1D5DB] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-bold ${
                        activeCatConfig.max_price_inclusive !== activeCatDefault.max_price_inclusive
                          ? 'text-[#92400E]'
                          : 'text-[#111827]'
                      }`}
                    >
                      {activeCatConfig.max_price_inclusive ? 'ON (以下 <=)' : 'OFF (未満 <)'}
                    </span>
                    <span className="text-[9px] text-[#6B7280] shrink-0">ON=以下</span>
                  </button>
                </div>
              </div>

              {/* Category-Specific Extended Numeric Thresholds (Issue #34 / Crawler #2584) */}
              {(() => {
                type ExtKey =
                  | 'max_units'
                  | 'min_area_per_unit_m2'
                  | 'max_area_per_unit_m2'
                  | 'min_gross_yield_pct'
                  | 'max_gross_yield_pct'
                  | 'max_building_age_years'
                  | 'min_area_m2'
                  | 'max_area_m2'
                  | 'min_land_area_m2'
                  | 'max_land_area_m2'
                  | 'max_monthly_fixed_cost_yen'
                  | 'min_maguchi_m';
                const ALL_EXT_META: Record<
                  ExtKey,
                  { label: string; unit: string; step: number; min: number; max: number }
                > = {
                  max_units: { label: '最大総戸数 (max_units)', unit: '室', step: 1, min: 1, max: 500 },
                  min_area_per_unit_m2: { label: '1戸あたり面積下限', unit: '㎡/戸', step: 1, min: 1, max: 500 },
                  max_area_per_unit_m2: { label: '1戸あたり面積上限', unit: '㎡/戸', step: 1, min: 1, max: 500 },
                  min_gross_yield_pct: { label: '表面利回り下限', unit: '%', step: 0.5, min: 0.1, max: 100 },
                  max_gross_yield_pct: { label: '表面利回り上限', unit: '%', step: 0.5, min: 0.1, max: 100 },
                  max_building_age_years: { label: '築年数上限', unit: '年', step: 1, min: 1, max: 120 },
                  min_area_m2: { label: '専有/建物面積下限', unit: '㎡', step: 5, min: 1, max: 50000 },
                  max_area_m2: { label: '専有/建物面積上限', unit: '㎡', step: 5, min: 1, max: 50000 },
                  min_land_area_m2: { label: '土地面積下限', unit: '㎡', step: 10, min: 1, max: 50000 },
                  max_land_area_m2: { label: '土地面積上限', unit: '㎡', step: 10, min: 1, max: 50000 },
                  max_monthly_fixed_cost_yen: { label: '管理費＋修繕積立金上限', unit: '円/月', step: 1000, min: 1000, max: 500000 },
                  min_maguchi_m: { label: '間口下限 (min_maguchi_m)', unit: 'm', step: 0.5, min: 0.5, max: 100 },
                };
                const BY_CATEGORY: Record<FilterCategoryKey, ExtKey[]> = {
                  invest_apartment: [
                    'max_units',
                    'min_area_per_unit_m2',
                    'max_area_per_unit_m2',
                    'min_gross_yield_pct',
                    'max_gross_yield_pct',
                    'max_building_age_years',
                    'min_area_m2',
                    'max_area_m2',
                    'min_land_area_m2',
                    'max_land_area_m2',
                  ],
                  invest_kodate: [
                    'min_gross_yield_pct',
                    'max_gross_yield_pct',
                    'max_building_age_years',
                    'min_area_m2',
                    'max_area_m2',
                    'min_land_area_m2',
                    'max_land_area_m2',
                  ],
                  mansion: [
                    'min_area_m2',
                    'max_area_m2',
                    'max_monthly_fixed_cost_yen',
                    'max_building_age_years',
                  ],
                  kodate: [
                    'min_land_area_m2',
                    'max_land_area_m2',
                    'min_area_m2',
                    'max_area_m2',
                    'max_building_age_years',
                  ],
                  tochi: ['min_land_area_m2', 'max_land_area_m2', 'min_maguchi_m'],
                };
                const keys = BY_CATEGORY[activeCategory];
                return (
                  <div className="pt-2 border-t border-[#E5E7EB] space-y-2">
                    <div className="text-[10px] font-bold text-[#374151]">
                      種別ごとの詳細数値しきい値（任意・未指定は制限なし）
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {keys.map((k) => {
                        const meta = ALL_EXT_META[k];
                        const curVal = activeCatConfig[k] ?? null;
                        const defVal = activeCatDefault[k] ?? null;
                        const isDiff = curVal !== defVal;
                        return (
                          <label key={k} className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] font-medium text-[#4B5563] truncate">
                                {meta.label}
                              </span>
                              {isDiff && (
                                <span className="text-[8px] font-bold text-[#92400E] shrink-0 font-mono">
                                  既定:{defVal ?? 'なし'}
                                </span>
                              )}
                            </div>
                            <div
                              className={`h-8 px-2.5 rounded-[5px] border flex items-center justify-between gap-1.5 ${
                                isDiff
                                  ? 'bg-[#FEF3C7] border-[#92400E]'
                                  : 'bg-[#F9FAFB] border-[#D1D5DB]'
                              }`}
                            >
                              <input
                                type="number"
                                min={meta.min}
                                max={meta.max}
                                step={meta.step}
                                placeholder="指定なし"
                                value={curVal ?? ''}
                                onChange={(e) =>
                                  updateCategoryField(
                                    activeCategory,
                                    k,
                                    e.target.value === '' ? null : Number(e.target.value)
                                  )
                                }
                                className={`w-full bg-transparent text-[11px] font-bold font-mono tabular-nums focus:outline-none placeholder:font-sans placeholder:font-normal placeholder:text-[#6B7280] ${
                                  isDiff ? 'text-[#92400E]' : 'text-[#111827]'
                                }`}
                              />
                              <span className="text-[9px] text-[#6B7280] shrink-0">
                                {meta.unit}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* require_units_known toggle */}
              <button
                type="button"
                onClick={() =>
                  updateCategoryField(
                    activeCategory,
                    'require_units_known',
                    !activeCatConfig.require_units_known
                  )
                }
                className={`w-full min-h-[30px] px-2.5 py-1.5 rounded-[5px] border flex items-center justify-between gap-2 cursor-pointer ${
                  activeCatConfig.require_units_known !== activeCatDefault.require_units_known
                    ? 'bg-[#FEF3C7] border-[#92400E]'
                    : 'bg-[#F9FAFB] border-[#D1D5DB] hover:bg-[#F3F4F6]'
                }`}
              >
                <span className="text-[10px] font-medium text-[#111827] text-left">
                  総戸数未記載を除外 (require_units_known) — 既定:{' '}
                  {activeCatDefault.require_units_known ? 'ON' : 'OFF'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${
                    activeCatConfig.require_units_known
                      ? 'bg-[#1F2937] text-white'
                      : 'bg-white border border-[#D1D5DB] text-[#4B5563]'
                  }`}
                >
                  {activeCatConfig.require_units_known ? 'ON' : 'OFF'}
                </span>
              </button>
            </section>

            {/* 2.5. 戦略トラック別ピックアップ設定（4大ボリュームゾーン - Issue #85） */}
            <section
              aria-label="戦略トラック別ピックアップ設定"
              className="bg-white border border-[#7f7f7f] rounded-lg p-3.5 lg:p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2 flex-wrap border-b border-[#949494] pb-2">
                <div>
                  <h2 className="text-[14px] font-bold text-[#1a1a1a]">
                    戦略トラック別ピックアップ設定（4大ボリュームゾーン）
                  </h2>
                  <p className="text-[12px] text-[#4d4d4d] mt-0.5">
                    資産割安に加え、高CF・高利回り／積算オーバー／値下げ・指値チャンスの独立クォータ・抽出閾値を管理します。
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#f1eafa] border border-[#5109ad] text-[#5109ad] text-[11px] font-bold es-numeric">
                  {PICKUP_TRACK_ORDER.filter((tid) => getTrackDraft(tid).enabled).length} / 4 トラック有効
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {PICKUP_TRACK_ORDER.map((tid) => {
                  const meta = PICKUP_TRACK_META[tid];
                  const tCfg = getTrackDraft(tid);
                  return (
                    <div
                      key={tid}
                      className="rounded-lg border border-[#7f7f7f] bg-[#fafafa] p-3 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <p className="text-[11px] text-[#4d4d4d] mt-1 leading-relaxed">
                            {meta.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={tCfg.enabled}
                          aria-label={`${meta.label}トラック有効切替`}
                          onClick={() => updateTrackField(tid, 'enabled', !tCfg.enabled)}
                          className={`shrink-0 min-h-[44px] min-w-[68px] px-3 rounded-lg text-[12px] font-bold border cursor-pointer ${
                            tCfg.enabled
                              ? 'bg-[#5109ad] border-[#5109ad] text-white'
                              : 'bg-white border-[#7f7f7f] text-[#4d4d4d]'
                          }`}
                        >
                          {tCfg.enabled ? '有効' : '無効'}
                        </button>
                      </div>

                      <label className="block space-y-1 text-[11px]">
                        <span className="block font-bold text-[#00428c]">
                          サイト掲載 上位%（件数上限なし / 既定 5.0%）
                        </span>
                        <input
                          type="number"
                          step="0.5"
                          min={0.5}
                          max={50}
                          value={tCfg.site_top_percentile ?? 5.0}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) {
                              updateTrackField(tid, 'site_top_percentile', Math.min(50, Math.max(0.5, v)));
                            }
                          }}
                          className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#00428c] text-[13px] text-[#1a1a1a] es-numeric"
                        />
                      </label>

                      {tid === 'asset_bargain' ? (
                        <p className="text-[11px] text-[#4d4d4d] bg-white border border-[#949494] rounded px-2.5 py-2">
                          絶対品質ライン（共通設定の割安率下限）と、Slack通知・AI鑑定枠（上段のカテゴリ別 Stage 1 / Stage 2 枠）が適用されます。
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <label className="space-y-1">
                            <span className="block font-bold text-[#1a1a1a]">Slack 一次選抜上限 (件)</span>
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={tCfg.stage1_quota}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v)) updateTrackField(tid, 'stage1_quota', Math.max(0, Math.round(v)));
                              }}
                              className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block font-bold text-[#1a1a1a]">Slack 日次枠 (件)</span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={tCfg.stage2_quota}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v)) updateTrackField(tid, 'stage2_quota', Math.max(0, Math.round(v)));
                              }}
                              className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                            />
                          </label>

                          {tid === 'high_cf' && (
                            <>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">一棟AP実質利回り下限 (%)</span>
                                <input
                                  type="number"
                                  step="0.1"
                                  min={1}
                                  max={40}
                                  value={tCfg.min_net_yield_apartment_pct ?? 7.5}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'min_net_yield_apartment_pct', v);
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">投資戸建実質利回り下限 (%)</span>
                                <input
                                  type="number"
                                  step="0.1"
                                  min={1}
                                  max={40}
                                  value={tCfg.min_net_yield_kodate_pct ?? 9.0}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'min_net_yield_kodate_pct', v);
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">DSCR下限 (倍)</span>
                                <input
                                  type="number"
                                  step="0.05"
                                  min={0.5}
                                  max={10}
                                  value={tCfg.min_dscr ?? 1.3}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'min_dscr', v);
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">DCF割安率下限 (%)</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={1}
                                  max={80}
                                  value={tCfg.min_dcf_discount_pct ?? 15}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'min_dcf_discount_pct', v);
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                            </>
                          )}

                          {tid === 'sekisan_over' && (
                            <>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">推定積算比率下限 (%)</span>
                                <input
                                  type="number"
                                  step="1"
                                  min={50}
                                  max={300}
                                  value={tCfg.min_sekisan_ratio_pct ?? 100}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'min_sekisan_ratio_pct', v);
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                              <div className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">旗竿地ガード</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTrackField(tid, 'exclude_flagpole', !(tCfg.exclude_flagpole ?? true))
                                  }
                                  className={`w-full min-h-[44px] px-2.5 rounded-md text-[12px] font-bold border cursor-pointer ${
                                    tCfg.exclude_flagpole ?? true
                                      ? 'bg-[#1a1a1a] border-[#1a1a1a] text-white'
                                      : 'bg-white border-[#7f7f7f] text-[#4d4d4d]'
                                  }`}
                                >
                                  {(tCfg.exclude_flagpole ?? true) ? '旗竿地を除外 ON' : '旗竿地を除外 OFF'}
                                </button>
                              </div>
                            </>
                          )}

                          {tid === 'price_drop' && (
                            <>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">最小値下げ回数 (回)</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={20}
                                  value={tCfg.min_price_drop_count ?? 2}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'min_price_drop_count', Math.max(1, Math.round(v)));
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">直近値下げ率下限 (%)</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0.5}
                                  max={50}
                                  value={tCfg.min_latest_drop_pct ?? 5}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'min_latest_drop_pct', v);
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">直近値下げ額下限 (万円)</span>
                                <input
                                  type="number"
                                  step="50"
                                  min={10}
                                  max={50000}
                                  value={tCfg.min_latest_drop_man ?? 200}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'min_latest_drop_man', Math.max(10, Math.round(v)));
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block font-bold text-[#1a1a1a]">仮指値ディスカウント (%)</span>
                                <input
                                  type="number"
                                  step="1"
                                  min={1}
                                  max={40}
                                  value={tCfg.hypothetical_bid_discount_pct ?? 10}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) updateTrackField(tid, 'hypothetical_bid_discount_pct', v);
                                  }}
                                  className="w-full min-h-[44px] px-2.5 rounded-md bg-white border border-[#7f7f7f] text-[13px] text-[#1a1a1a] es-numeric"
                                />
                              </label>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. Current vs Default Diff Highlight */}
            <section className="bg-white border border-[#D1D5DB] rounded-lg p-3.5 lg:p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[12px] font-bold text-[#111827]">
                  3. 現在値 vs デフォルト差分ハイライト
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold tabular-nums ${
                    allDiffs.length > 0
                      ? 'bg-[#FEF3C7] text-[#92400E]'
                      : 'bg-[#E5E7EB] text-[#4B5563]'
                  }`}
                >
                  {allDiffs.length} 項目カスタマイズ中
                </span>
              </div>

              {allDiffs.length === 0 ? (
                <p className="text-[10px] text-[#6B7280] bg-[#F9FAFB] border border-[#E5E7EB] rounded-[5px] px-3 py-2">
                  すべての項目が既定値（default）と一致しています。数値を変更するとここに差分が表示されます。
                </p>
              ) : (
                <div className="space-y-1.5">
                  {allDiffs.map((diff) => (
                    <div
                      key={diff.id}
                      className="rounded-[5px] bg-[#FEF3C7] border border-[#92400E] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="font-bold text-[#111827] truncate">
                        {diff.scopeLabel} / {diff.fieldLabel}{' '}
                        <span className="font-mono font-normal text-[#4B5563]">
                          ({diff.fieldKey})
                        </span>
                      </span>
                      <span className="font-bold text-[#92400E] font-mono tabular-nums shrink-0">
                        {diff.fromText} → {diff.toText}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 4. Audit Note & Persist / Reset */}
            <section className="bg-white border border-[#D1D5DB] rounded-lg p-3.5 lg:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-[12px] font-bold text-[#111827]">
                  4. 変更メモ（note）＆ 保存 / 初期値リセット
                </h2>
                <span className="text-[9px] lg:text-[10px] text-[#6B7280] font-mono">
                  expected_version: {serverData.version} / {currentUser?.email || 'X-Viewer-User-Email'} 監査
                </span>
              </div>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="note: 例）年末相場向けに一棟アパート価格帯と徒歩上限を微調整"
                className="w-full h-9 px-3 rounded-md bg-[#F9FAFB] border border-[#D1D5DB] text-[11px] text-[#111827] placeholder:text-[#6B7280]"
              />

              <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleReset()}
                  className="h-8 px-3 rounded-md bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#991B1B] text-[#991B1B] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                >
                  初期値リセット (reset: true)
                </button>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave('PUT')}
                    className="hidden sm:inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] text-[#1a1a1a] text-[12px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    全量保存 (PUT)
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave('PATCH')}
                    className="min-h-[44px] px-4 rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[12px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? '保存中...' : `差分保存 (PATCH / v${serverData.version})`}
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
