'use client';

import { useState } from 'react';
import { AlertCircle, Calculator, ExternalLink, PlusCircle, RefreshCw, Sparkles } from 'lucide-react';
import {
  COMPANY_LABELS,
  type CompanyCode,
  type PropertyRecord,
  type PropertyTypeCode,
} from '@/types/realestate';
import type {
  PredictByConditionsResponse,
  PredictByUrlResponse,
  PredictConditionType,
} from '@/lib/upstream-api';
import {
  formatManYen,
  formatPercent,
  formatYen,
  isSafeHttpUrl,
} from '@/lib/formatters';

interface UrlValuationViewProps {
  upstreamConfigured: boolean;
  onAddToExplorer: (record: PropertyRecord) => void;
}

type ValuationMode = 'url' | 'conditions';

interface UnifiedValuationResult {
  mode: ValuationMode;
  endpointLabel: string;
  dataSource: string;
  site?: string;
  propertyType: string;
  propertyName: string;
  address: string;
  prefecture: string;
  city: string;
  traffic: string;
  url?: string;
  askingPriceMan: number | null; // 万円
  firstStagePrice: number | null; // 万円
  secondStagePrice: number | null; // 万円
  dcfTheoreticalPrice: number | null; // 万円
  priceGap: number | null; // 万円
  divergenceRatio: number | null; // ratio e.g. 0.08
  isBargain: boolean | null;
  expectedGrossYield: number | null; // %
  expectedNetYield: number | null; // %
  estimatedAnnualRent: number | null; // 円/年
  senyuMenseki: number | null;
  tochiMenseki: number | null;
  tatemonoMenseki: number | null;
  madori: string;
  kouzou: string;
  chikunengetsuStr: string;
  kanrihi: number | null;
  syuzenTsumitate: number | null;
  interiorScore: number;
  layoutScore: number;
}

interface HistoryEntry {
  id: string;
  requestedAt: string;
  subtitle: string;
  result: UnifiedValuationResult;
}

interface ConditionFormState {
  propertyName: string;
  priceMan: string;
  address1: string;
  address2: string;
  address: string;
  railway1: string;
  station1: string;
  railwayWalkMinute1: string;
  chikunengetsuStr: string;
  kouzou: string;
  floorPlan: string;
  senyuMenseki: string;
  balconyMenseki: string;
  shozaikai: string;
  souKaisu: string;
  kanrihi: string;
  syuzenTsumitate: string;
  tochiMenseki: string;
  tatemonoMenseki: string;
  grossYield: string;
  annualRent: string;
  roadWidth: string;
  maguchi: string;
  kenri: string;
  biko: string;
}

const CONDITION_PRESETS: Record<PredictConditionType, ConditionFormState> = {
  mansion: {
    propertyName: '世田谷区桜丘 区分マンション（試算）',
    priceMan: '4500',
    address1: '東京都',
    address2: '世田谷区',
    address: '東京都世田谷区桜丘1-1',
    railway1: '小田急小田原線',
    station1: '経堂',
    railwayWalkMinute1: '8',
    chikunengetsuStr: '2003年10月',
    kouzou: 'RC',
    floorPlan: '3LDK',
    senyuMenseki: '72.5',
    balconyMenseki: '11.2',
    shozaikai: '5',
    souKaisu: '12',
    kanrihi: '12000',
    syuzenTsumitate: '15000',
    tochiMenseki: '',
    tatemonoMenseki: '',
    grossYield: '',
    annualRent: '',
    roadWidth: '',
    maguchi: '',
    kenri: '所有権',
    biko: '日当たり良好、管理体制良好',
  },
  kodate: {
    propertyName: '杉並区荻窪 戸建（試算）',
    priceMan: '6800',
    address1: '東京都',
    address2: '杉並区',
    address: '東京都杉並区荻窪3-12',
    railway1: 'JR中央線',
    station1: '荻窪',
    railwayWalkMinute1: '9',
    chikunengetsuStr: '2014年6月',
    kouzou: '木造',
    floorPlan: '4LDK',
    senyuMenseki: '',
    balconyMenseki: '',
    shozaikai: '',
    souKaisu: '',
    kanrihi: '',
    syuzenTsumitate: '',
    tochiMenseki: '115.0',
    tatemonoMenseki: '98.5',
    grossYield: '',
    annualRent: '',
    roadWidth: '4.5',
    maguchi: '7.2',
    kenri: '所有権',
    biko: '南側公道・角地',
  },
  tochi: {
    propertyName: '目黒区柿の木坂 土地（試算）',
    priceMan: '9200',
    address1: '東京都',
    address2: '目黒区',
    address: '東京都目黒区柿の木坂2-8',
    railway1: '東急東横線',
    station1: '都立大学',
    railwayWalkMinute1: '7',
    chikunengetsuStr: '',
    kouzou: '',
    floorPlan: '',
    senyuMenseki: '',
    balconyMenseki: '',
    shozaikai: '',
    souKaisu: '',
    kanrihi: '',
    syuzenTsumitate: '',
    tochiMenseki: '105.0',
    tatemonoMenseki: '',
    grossYield: '',
    annualRent: '',
    roadWidth: '4.2',
    maguchi: '6.8',
    kenri: '所有権',
    biko: '整形地・更地渡し',
  },
  apartment: {
    propertyName: '川崎市中原区 一棟アパート（試算）',
    priceMan: '12000',
    address1: '神奈川県',
    address2: '川崎市中原区',
    address: '神奈川県川崎市中原区新丸子東2-5',
    railway1: '東急東横線',
    station1: '武蔵小杉',
    railwayWalkMinute1: '8',
    chikunengetsuStr: '2016年3月',
    kouzou: '木造',
    floorPlan: '1K×8戸',
    senyuMenseki: '',
    balconyMenseki: '',
    shozaikai: '',
    souKaisu: '',
    kanrihi: '',
    syuzenTsumitate: '',
    tochiMenseki: '180.0',
    tatemonoMenseki: '220.0',
    grossYield: '6.8',
    annualRent: '8160000',
    roadWidth: '5.0',
    maguchi: '12.0',
    kenri: '所有権',
    biko: '満室賃貸中',
  },
};

const VALID_COMPANIES = new Set<string>(Object.keys(COMPANY_LABELS));

function mapSiteToCompany(site?: string): CompanyCode {
  const normalized = (site || '').toLowerCase();
  return (VALID_COMPANIES.has(normalized) ? normalized : 'other') as CompanyCode;
}

function mapTypeCode(raw?: string): PropertyTypeCode {
  const t = (raw || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (t.includes('building')) return 'invest_building';
  if (t.includes('apartment') || t === 'investment') return 'invest_apartment';
  if (t.includes('invest') && t.includes('kodate')) return 'invest_kodate';
  if (t.includes('kodate')) return 'kodate';
  if (t.includes('tochi') || t.includes('land')) return 'tochi';
  return 'mansion';
}

function readNum(obj: Record<string, unknown> | undefined, keys: string[]): number | null {
  if (!obj) return null;
  for (const k of keys) {
    const v = obj[k];
    if (v !== null && v !== undefined && v !== '') {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function readStr(obj: Record<string, unknown> | undefined, keys: string[]): string {
  if (!obj) return '';
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

function dataSourceLabel(src?: string): string {
  if (src === 'cached_evaluation' || src === 'evaluation_cache') return 'Cloud SQL 評価キャッシュ';
  if (src === 'db_property') return 'Cloud SQL 登録済物件';
  if (src === 'live_crawl') return 'リアルタイム取得 + ML推論';
  if (src === 'direct_predict') return '本番 ML / DCF リアルタイム推論';
  return src || 'realestate-api';
}

function optNum(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

export default function UrlValuationView({
  upstreamConfigured,
  onAddToExplorer,
}: UrlValuationViewProps) {
  const [mode, setMode] = useState<ValuationMode>('url');

  // URL mode state
  const [urlInput, setUrlInput] = useState('');
  const [urlPropertyType, setUrlPropertyType] = useState<string>('');
  const [forceRefresh, setForceRefresh] = useState(false);

  // Condition mode state
  const [conditionType, setConditionType] = useState<PredictConditionType>('mansion');
  const [form, setForm] = useState<ConditionFormState>(CONDITION_PRESETS.mansion);

  // Shared scores
  const [interiorScore, setInteriorScore] = useState('3.0');
  const [layoutScore, setLayoutScore] = useState('3.0');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UnifiedValuationResult | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [addedNotice, setAddedNotice] = useState<string | null>(null);

  function updateForm<K extends keyof ConditionFormState>(key: K, value: ConditionFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSwitchConditionType(nextType: PredictConditionType) {
    setConditionType(nextType);
    setForm(CONDITION_PRESETS[nextType]);
    setError(null);
  }

  async function handleUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setAddedNotice(null);

    try {
      const res = await fetch('/api/evaluation/predict-by-url', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'estatescope-web',
        },
        body: JSON.stringify({
          url: urlInput.trim(),
          property_type: urlPropertyType || null,
          interior_score: Number(interiorScore),
          layout_score: Number(layoutScore),
          force_refresh: forceRefresh,
        }),
      });
      const data = (await res.json()) as PredictByUrlResponse;
      if (!res.ok || !data.success) {
        setError(data.message || `査定 API がエラーを返しました（HTTP ${res.status}）。`);
        return;
      }

      const info = data.property_info;
      const pred = data.prediction;
      const rawAsking = readNum(info, ['price', 'asking_price']);
      const askingMan =
        rawAsking !== null && rawAsking >= 100_000 ? Math.round(rawAsking / 10000) : rawAsking;
      const firstStage =
        pred?.first_stage_predicted_price && pred.first_stage_predicted_price > 0
          ? pred.first_stage_predicted_price
          : null;
      const secondStage =
        pred?.second_stage_predicted_price && pred.second_stage_predicted_price > 0
          ? pred.second_stage_predicted_price
          : null;
      const dcfPrice =
        pred?.dcf_theoretical_price && pred.dcf_theoretical_price > 0
          ? pred.dcf_theoretical_price
          : null;
      const refPred = secondStage ?? firstStage ?? dcfPrice;
      const computedDiscountRatio =
        refPred !== null && askingMan !== null && askingMan > 0
          ? (refPred - askingMan) / refPred
          : pred?.divergence_ratio ?? null;
      const pType = mapTypeCode(data.property_type);
      const unified: UnifiedValuationResult = {
        mode: 'url',
        endpointLabel: '/api/evaluation/predict-by-url',
        dataSource: data.data_source || 'live_crawl',
        site: data.site,
        propertyType: data.property_type || 'mansion',
        propertyName:
          readStr(info, ['propertyName', 'property_name', 'name', 'title']) ||
          `${data.site || 'API'} 査定物件`,
        address: readStr(info, ['address']) || '住所未取得',
        prefecture: readStr(info, ['address1', 'prefecture']),
        city: readStr(info, ['address2', 'city']),
        traffic: readStr(info, ['traffic', 'access']),
        url: data.url || urlInput.trim(),
        askingPriceMan: askingMan,
        firstStagePrice: firstStage,
        secondStagePrice: secondStage,
        dcfTheoreticalPrice: dcfPrice,
        priceGap:
          pred?.price_gap ??
          (refPred !== null && askingMan !== null ? Math.round((refPred - askingMan) * 10) / 10 : null),
        divergenceRatio: computedDiscountRatio,
        isBargain: pred?.is_bargain ?? null,
        expectedGrossYield: pred?.expected_gross_yield ?? null,
        expectedNetYield: pred?.expected_net_yield ?? null,
        estimatedAnnualRent: pred?.estimated_annual_rent ?? null,
        senyuMenseki: pType === 'mansion' ? readNum(info, ['senyuMenseki', 'senyu_menseki', 'area']) : null,
        tochiMenseki: pType !== 'mansion' ? readNum(info, ['tochiMenseki', 'tochi_menseki', 'land_area']) : null,
        tatemonoMenseki:
          pType !== 'mansion' && pType !== 'tochi'
            ? readNum(info, ['tatemonoMenseki', 'tatemono_menseki', 'building_area'])
            : null,
        madori: readStr(info, ['madori', 'layout', 'floorPlan']),
        kouzou: readStr(info, ['kouzou', 'structure']),
        chikunengetsuStr: readStr(info, ['chikunengetsuStr', 'chikunengetsu', 'built_date']) || '—',
        kanrihi: readNum(info, ['kanrihi']),
        syuzenTsumitate: readNum(info, ['syuzenTsumitate', 'syuzen_tsumitate']),
        interiorScore: Number(interiorScore) || 3.0,
        layoutScore: Number(layoutScore) || 3.0,
      };

      setResult(unified);
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          requestedAt: new Date().toLocaleTimeString('ja-JP', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          subtitle: unified.url || unified.address,
          result: unified,
        },
        ...prev.slice(0, 9),
      ]);
    } catch {
      setError('サーバーとの通信に失敗しました。');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConditionSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setAddedNotice(null);

    const priceMan = Number(form.priceMan);
    if (!Number.isFinite(priceMan) || priceMan <= 0) {
      setError('検討価格（万円）を正の数値で入力してください。');
      setSubmitting(false);
      return;
    }

    const propertyData: Record<string, string | number> = {
      price: Math.round(priceMan * 10000), // OpenAPI CommonPropertyData requires Yen
      address: form.address.trim(),
    };

    if (form.address1.trim()) propertyData.address1 = form.address1.trim();
    if (form.address2.trim()) propertyData.address2 = form.address2.trim();
    if (form.railway1.trim()) propertyData.railway1 = form.railway1.trim();
    if (form.station1.trim()) propertyData.station1 = form.station1.trim();
    const walk = optNum(form.railwayWalkMinute1);
    if (walk !== undefined) propertyData.railwayWalkMinute1 = walk;
    if (form.chikunengetsuStr.trim()) propertyData.chikunengetsuStr = form.chikunengetsuStr.trim();
    if (form.kouzou.trim()) propertyData.kouzou = form.kouzou.trim();
    if (form.kenri.trim()) propertyData.kenri = form.kenri.trim();
    if (form.biko.trim()) propertyData.biko = form.biko.trim();

    if (conditionType === 'mansion') {
      const senyu = optNum(form.senyuMenseki);
      if (senyu !== undefined) propertyData.senyuMenseki = senyu;
      const balcony = optNum(form.balconyMenseki);
      if (balcony !== undefined) propertyData.balconyMenseki = balcony;
      if (form.floorPlan.trim()) propertyData.floorPlan = form.floorPlan.trim();
      const floor = optNum(form.shozaikai);
      if (floor !== undefined) propertyData.shozaikai = floor;
      const totalFloors = optNum(form.souKaisu);
      if (totalFloors !== undefined) propertyData.souKaisu = totalFloors;
      const kanri = optNum(form.kanrihi);
      if (kanri !== undefined) propertyData.kanrihi = kanri;
      const syuzen = optNum(form.syuzenTsumitate);
      if (syuzen !== undefined) propertyData.syuzenTsumitate = syuzen;
    } else if (conditionType === 'kodate') {
      const land = optNum(form.tochiMenseki);
      const bldg = optNum(form.tatemonoMenseki);
      if (land !== undefined) propertyData.tochiMenseki = land;
      if (bldg !== undefined) propertyData.tatemonoMenseki = bldg;
      if (form.floorPlan.trim()) propertyData.floorPlan = form.floorPlan.trim();
      const rw = optNum(form.roadWidth);
      const mg = optNum(form.maguchi);
      if (rw !== undefined) propertyData.roadWidth = rw;
      if (mg !== undefined) propertyData.maguchi = mg;
    } else if (conditionType === 'tochi') {
      const land = optNum(form.tochiMenseki);
      if (land !== undefined) propertyData.tochiMenseki = land;
      const rw = optNum(form.roadWidth);
      const mg = optNum(form.maguchi);
      if (rw !== undefined) propertyData.roadWidth = rw;
      if (mg !== undefined) propertyData.maguchi = mg;
    } else if (conditionType === 'apartment') {
      const land = optNum(form.tochiMenseki);
      const bldg = optNum(form.tatemonoMenseki);
      const gy = optNum(form.grossYield);
      const ar = optNum(form.annualRent);
      if (land !== undefined) propertyData.tochiMenseki = land;
      if (bldg !== undefined) propertyData.tatemonoMenseki = bldg;
      if (gy !== undefined) propertyData.grossYield = gy;
      if (ar !== undefined) propertyData.annualRent = ar;
      const rw = optNum(form.roadWidth);
      const mg = optNum(form.maguchi);
      if (rw !== undefined) propertyData.roadWidth = rw;
      if (mg !== undefined) propertyData.maguchi = mg;
    }

    try {
      const res = await fetch('/api/evaluation/predict', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'estatescope-web',
        },
        body: JSON.stringify({
          property_type: conditionType,
          property_data: propertyData,
          interior_score: Number(interiorScore),
          layout_score: Number(layoutScore),
        }),
      });
      const data = (await res.json()) as PredictByConditionsResponse;
      if (!res.ok || !data.success) {
        setError(data.message || data.error || `条件査定 API がエラーを返しました（HTTP ${res.status}）。`);
        return;
      }

      const firstStage =
        data.first_stage_predicted_price && data.first_stage_predicted_price > 0
          ? data.first_stage_predicted_price
          : null;
      const secondStage =
        data.second_stage_predicted_price && data.second_stage_predicted_price > 0
          ? data.second_stage_predicted_price
          : null;
      const dcfPrice =
        data.dcf_theoretical_price && data.dcf_theoretical_price > 0
          ? data.dcf_theoretical_price
          : null;
      const refPred = secondStage ?? firstStage ?? dcfPrice;
      const gap = refPred !== null ? Math.round((refPred - priceMan) * 10) / 10 : null;
      const divRatio = refPred !== null && priceMan > 0 ? (refPred - priceMan) / priceMan : null;
      const trafficParts = [
        form.railway1.trim(),
        form.station1.trim() ? `${form.station1.trim()}駅` : '',
        form.railwayWalkMinute1.trim() ? `徒歩${form.railwayWalkMinute1.trim()}分` : '',
      ].filter(Boolean);

      const unified: UnifiedValuationResult = {
        mode: 'conditions',
        endpointLabel: `/api/evaluation/predict/${conditionType}`,
        dataSource: 'direct_predict',
        propertyType: data.property_type || conditionType,
        propertyName: form.propertyName.trim() || `${form.address2 || form.address} 試算物件`,
        address: form.address.trim(),
        prefecture: form.address1.trim(),
        city: form.address2.trim(),
        traffic: trafficParts.join(' '),
        askingPriceMan: priceMan,
        firstStagePrice: firstStage,
        secondStagePrice: secondStage,
        dcfTheoreticalPrice: dcfPrice,
        priceGap: gap,
        divergenceRatio: divRatio,
        isBargain: divRatio !== null ? divRatio >= 0.05 : null,
        expectedGrossYield: data.expected_gross_yield ?? null,
        expectedNetYield: data.expected_net_yield ?? null,
        estimatedAnnualRent: data.estimated_annual_rent ?? null,
        senyuMenseki: conditionType === 'mansion' ? optNum(form.senyuMenseki) ?? null : null,
        tochiMenseki: conditionType !== 'mansion' ? optNum(form.tochiMenseki) ?? null : null,
        tatemonoMenseki:
          conditionType === 'kodate' || conditionType === 'apartment'
            ? optNum(form.tatemonoMenseki) ?? null
            : null,
        madori: form.floorPlan.trim(),
        kouzou: form.kouzou.trim(),
        chikunengetsuStr: form.chikunengetsuStr.trim() || '—',
        kanrihi: optNum(form.kanrihi) ?? null,
        syuzenTsumitate: optNum(form.syuzenTsumitate) ?? null,
        interiorScore: Number(interiorScore) || 3.0,
        layoutScore: Number(layoutScore) || 3.0,
      };

      setResult(unified);
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          requestedAt: new Date().toLocaleTimeString('ja-JP', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          subtitle: `${unified.address} · ${formatManYen(unified.askingPriceMan)}`,
          result: unified,
        },
        ...prev.slice(0, 9),
      ]);
    } catch {
      setError('サーバーとの通信に失敗しました。');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSaveToExplorer(res: UnifiedValuationResult) {
    const pType = mapTypeCode(res.propertyType);
    const now = new Date().toISOString();
    const price = res.askingPriceMan ?? 0;

    const record: PropertyRecord = {
      id: `live-${res.mode}-${Date.now()}`,
      propertyId: Math.floor(Date.now() / 1000) % 1000000,
      company: mapSiteToCompany(res.site),
      propertyType: pType,
      propertyName: res.propertyName,
      pageUrl: res.url || '',
      price,
      priceStr: formatManYen(price),
      address: res.address,
      prefecture: res.prefecture,
      city: res.city,
      traffic: res.traffic,
      routes: [],
      senyuMenseki: res.senyuMenseki,
      tochiMenseki: res.tochiMenseki,
      tatemonoMenseki: res.tatemonoMenseki,
      madori: res.madori,
      kouzou: res.kouzou,
      kaisu: '',
      chikunengetsu: null,
      chikunengetsuStr: res.chikunengetsuStr,
      kanrihi: res.kanrihi,
      syuzenTsumitate: res.syuzenTsumitate,
      chidai: null,
      grossYield: res.expectedGrossYield,
      annualRent: res.estimatedAnnualRent,
      currentStatus: '',
      inputDate: now.slice(0, 10),
      updateDateTime: now,
      evaluation: {
        firstStagePredictedPrice: res.firstStagePrice,
        firstStageP10Price: null,
        predictionUncertaintyRatio: null,
        isFirstStagePassed: Boolean(res.isBargain),
        secondStagePredictedPrice: res.secondStagePrice,
        interiorScore: res.interiorScore,
        layoutScore: res.layoutScore,
        maintenanceScore: null,
        maintenanceComment: `realestate-api (${res.endpointLabel}) により査定`,
        investmentScore: null,
        cashflowScore: null,
        financeScore: null,
        totalInvestmentScore: null,
        monthlyLandRent: null,
        landRentLiability: null,
        estimatedSekisanPrice: null,
        sekisanRatio: null,
        netOperatingIncome: null,
        debtService: null,
        cashFlow: null,
        dscr: null,
        cocReturn: null,
        expectedGrossYield: res.expectedGrossYield,
        expectedNetYield: res.expectedNetYield,
        estimatedAnnualRent: res.estimatedAnnualRent,
        dcfTheoreticalPrice: res.dcfTheoreticalPrice,
        plotShapeType: 'unknown',
        plotShapeDescription: '',
        shadowAreaRatio: null,
        frontageLengthEst: null,
      },
    };

    onAddToExplorer(record);
    setAddedNotice(`「${record.propertyName}」を物件一覧へ追加しました。`);
  }

  const bars = result
    ? [
        { label: '検討・掲載価格', value: result.askingPriceMan, tone: 'bg-slate-900' },
        { label: 'ML 一次予測価格', value: result.firstStagePrice, tone: 'bg-slate-500' },
        { label: 'ML 二次予測価格', value: result.secondStagePrice, tone: 'bg-[#0F4C81]' },
        { label: '10年DCF 理論価格', value: result.dcfTheoreticalPrice, tone: 'bg-emerald-700' },
      ].filter((b): b is { label: string; value: number; tone: string } => b.value !== null && b.value > 0)
    : [];
  const maxBar = Math.max(...bars.map((b) => b.value), 1);

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Valuation Input Section */}
      <section className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              本番 realestate-api ML / DCF 価格査定
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              稼働中の <span className="font-mono">realestate-api-prod</span>（URL指定 /
              区分マンション・戸建・土地・一棟アパート条件指定）の全5エンドポイントを直接実行します。
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => {
                setMode('url');
                setError(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'url'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              URL で査定
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('conditions');
                setError(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'conditions'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              条件入力で査定
            </button>
          </div>
        </div>

        {!upstreamConfigured && (
          <div className="p-3.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900">
            現在 <span className="font-mono">REALESTATE_API_BASE_URL</span> が未設定です。AI Studio の
            Settings → Secrets に <span className="font-mono">REALESTATE_API_BASE_URL</span> と{' '}
            <span className="font-mono">REALESTATE_API_KEY</span>{' '}
            を登録してから再読み込みすると本番 API で査定できます。
          </div>
        )}

        {mode === 'url' ? (
          <form onSubmit={handleUrlSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="valuation-url" className="block text-xs font-medium text-slate-700">
                物件詳細ページ URL（住友・三井・東急・野村・HOME&apos;S・アットホーム・健美家等）
              </label>
              <input
                id="valuation-url"
                type="url"
                required
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.stepon.co.jp/mansion/detail_..."
                className="w-full h-11 px-3.5 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="val-type" className="block text-xs text-slate-600 mb-1">
                  物件種別ヒント（任意）
                </label>
                <select
                  id="val-type"
                  value={urlPropertyType}
                  onChange={(e) => setUrlPropertyType(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                >
                  <option value="">自動判定</option>
                  <option value="mansion">区分マンション</option>
                  <option value="kodate">戸建</option>
                  <option value="tochi">土地</option>
                  <option value="apartment">一棟アパート</option>
                </select>
              </div>

              <div>
                <label htmlFor="val-interior" className="block text-xs text-slate-600 mb-1">
                  内装スコア（1.0 - 5.0）
                </label>
                <input
                  id="val-interior"
                  type="number"
                  min={1}
                  max={5}
                  step={0.1}
                  value={interiorScore}
                  onChange={(e) => setInteriorScore(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div>
                <label htmlFor="val-layout" className="block text-xs text-slate-600 mb-1">
                  間取りスコア（1.0 - 5.0）
                </label>
                <input
                  id="val-layout"
                  type="number"
                  min={1}
                  max={5}
                  step={0.1}
                  value={layoutScore}
                  onChange={(e) => setLayoutScore(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10 px-4 bg-[#0F4C81] hover:bg-[#0c3d68] disabled:opacity-60 text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {submitting ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Calculator className="w-3.5 h-3.5" />
                  )}
                  <span>{submitting ? '査定を実行中...' : 'URLで本番査定'}</span>
                </button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={forceRefresh}
                onChange={(e) => setForceRefresh(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Cloud SQL キャッシュを使わず最新ページを再取得する（force_refresh）</span>
            </label>
          </form>
        ) : (
          <form onSubmit={handleConditionSubmit} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['mansion', '区分マンション'],
                    ['kodate', '戸建'],
                    ['tochi', '土地'],
                    ['apartment', '一棟アパート'],
                  ] as Array<[PredictConditionType, string]>
                ).map(([t, label]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleSwitchConditionType(t)}
                    className={`h-8 px-3 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      conditionType === t
                        ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setForm(CONDITION_PRESETS[conditionType])}
                className="h-8 px-2.5 text-xs text-[#0F4C81] hover:bg-slate-50 rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>サンプル条件を再セット</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-600 mb-1">物件メモ名（表示用）</label>
                <input
                  type="text"
                  value={form.propertyName}
                  onChange={(e) => updateForm('propertyName', e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">検討価格（万円）※必須</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={form.priceMan}
                  onChange={(e) => updateForm('priceMan', e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">構造</label>
                <input
                  type="text"
                  value={form.kouzou}
                  onChange={(e) => updateForm('kouzou', e.target.value)}
                  placeholder="RC / SRC / 木造"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">都道府県</label>
                <input
                  type="text"
                  value={form.address1}
                  onChange={(e) => updateForm('address1', e.target.value)}
                  placeholder="東京都"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">市区町村</label>
                <input
                  type="text"
                  value={form.address2}
                  onChange={(e) => updateForm('address2', e.target.value)}
                  placeholder="世田谷区"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-600 mb-1">住所 ※必須</label>
                <input
                  type="text"
                  required
                  value={form.address}
                  onChange={(e) => updateForm('address', e.target.value)}
                  placeholder="東京都世田谷区桜丘1-1"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">沿線</label>
                <input
                  type="text"
                  value={form.railway1}
                  onChange={(e) => updateForm('railway1', e.target.value)}
                  placeholder="小田急小田原線"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">最寄駅</label>
                <input
                  type="text"
                  value={form.station1}
                  onChange={(e) => updateForm('station1', e.target.value)}
                  placeholder="経堂"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">徒歩（分）</label>
                <input
                  type="number"
                  min={0}
                  value={form.railwayWalkMinute1}
                  onChange={(e) => updateForm('railwayWalkMinute1', e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">築年月</label>
                <input
                  type="text"
                  value={form.chikunengetsuStr}
                  onChange={(e) => updateForm('chikunengetsuStr', e.target.value)}
                  placeholder="2003年10月"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
            </div>

            {/* Type-specific inputs */}
            {conditionType === 'mansion' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">専有面積（㎡）※必須</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={form.senyuMenseki}
                    onChange={(e) => updateForm('senyuMenseki', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">間取り</label>
                  <input
                    type="text"
                    value={form.floorPlan}
                    onChange={(e) => updateForm('floorPlan', e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">管理費（円/月）</label>
                  <input
                    type="number"
                    value={form.kanrihi}
                    onChange={(e) => updateForm('kanrihi', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">修繕積立金（円/月）</label>
                  <input
                    type="number"
                    value={form.syuzenTsumitate}
                    onChange={(e) => updateForm('syuzenTsumitate', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
              </div>
            )}

            {(conditionType === 'kodate' || conditionType === 'tochi') && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">土地面積（㎡）※必須</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={form.tochiMenseki}
                    onChange={(e) => updateForm('tochiMenseki', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                {conditionType === 'kodate' && (
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">建物延床（㎡）※必須</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={form.tatemonoMenseki}
                      onChange={(e) => updateForm('tatemonoMenseki', e.target.value)}
                      className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs text-slate-600 mb-1">前面道路幅員（m）</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.roadWidth}
                    onChange={(e) => updateForm('roadWidth', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">接道間口（m）</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.maguchi}
                    onChange={(e) => updateForm('maguchi', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
              </div>
            )}

            {conditionType === 'apartment' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">土地面積（㎡）※必須</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={form.tochiMenseki}
                    onChange={(e) => updateForm('tochiMenseki', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">建物延床（㎡）※必須</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={form.tatemonoMenseki}
                    onChange={(e) => updateForm('tatemonoMenseki', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">表面利回り（%）※必須</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={form.grossYield}
                    onChange={(e) => updateForm('grossYield', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">年間想定賃料（円）※必須</label>
                  <input
                    type="number"
                    required
                    value={form.annualRent}
                    onChange={(e) => updateForm('annualRent', e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-xs text-slate-600 mb-1">内装スコア（1.0 - 5.0）</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  step={0.1}
                  value={interiorScore}
                  onChange={(e) => setInteriorScore(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">間取りスコア（1.0 - 5.0）</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  step={0.1}
                  value={layoutScore}
                  onChange={(e) => setLayoutScore(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10 px-4 bg-[#0F4C81] hover:bg-[#0c3d68] disabled:opacity-60 text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {submitting ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Calculator className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {submitting
                      ? '本番 ML / DCF 推論を実行中...'
                      : `本番 API (/predict/${conditionType}) で査定`}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-800"
          >
            <AlertCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {addedNotice && (
          <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {addedNotice}
          </div>
        )}
      </section>

      {/* Live Valuation Result */}
      {result && (
        <section className="bg-white border border-slate-200 rounded-md p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span>{dataSourceLabel(result.dataSource)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{result.endpointLabel}</span>
                {result.site && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{result.site}</span>
                  </>
                )}
              </div>
              <h3 className="text-lg font-semibold text-slate-900">{result.propertyName}</h3>
              <p className="text-xs text-slate-600">
                {result.address}
                {result.traffic ? ` · ${result.traffic}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSaveToExplorer(result)}
                className="h-9 px-3.5 bg-[#0F4C81] hover:bg-[#0c3d68] text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>物件一覧へ追加</span>
              </button>

              {(() => {
                if (!result.url || !isSafeHttpUrl(result.url)) return null;
                let safeHref: string | null = null;
                try {
                  const parsed = new URL(result.url);
                  if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                    safeHref = parsed.href;
                  }
                } catch {
                  safeHref = null;
                }
                if (!safeHref) return null;
                return (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>元ページ</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                );
              })()}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-4">
              <p className="text-xs text-slate-500">検討・掲載価格</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatManYen(result.askingPriceMan)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">理論価格との差額</p>
              <p
                className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
                  (result.priceGap ?? 0) > 0
                    ? 'text-emerald-700'
                    : (result.priceGap ?? 0) < 0
                    ? 'text-red-700'
                    : 'text-slate-900'
                }`}
              >
                {result.priceGap !== null
                  ? `${result.priceGap >= 0 ? '+' : ''}${formatManYen(result.priceGap)}`
                  : '—'}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                {result.divergenceRatio !== null
                  ? `乖離率 ${(result.divergenceRatio * 100).toFixed(1)}%`
                  : ''}
                {result.isBargain ? ' · 割安判定' : ''}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">期待実質 / 表面利回り</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatPercent(result.expectedNetYield)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                表面 {formatPercent(result.expectedGrossYield)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">推定適正年間賃料</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatYen(result.estimatedAnnualRent)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                DCF {formatManYen(result.dcfTheoreticalPrice)}
              </p>
            </div>
          </div>

          {bars.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-700">推定価格比較</h4>
              {bars.map((bar) => (
                <div key={bar.label} className="grid grid-cols-12 items-center gap-3 text-xs">
                  <span className="col-span-4 text-slate-600">{bar.label}</span>
                  <div className="col-span-5 h-2 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className={`h-full ${bar.tone}`}
                      style={{ width: `${Math.max(8, Math.min(100, (bar.value / maxBar) * 100))}%` }}
                    />
                  </div>
                  <span className="col-span-3 text-right font-mono tabular-nums font-medium text-slate-900">
                    {formatManYen(bar.value)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Session Valuation History */}
      {history.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">このセッションの査定履歴</h3>
          </div>
          <div className="divide-y divide-slate-200 text-xs">
            {history.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setResult(entry.result)}
                className="w-full px-5 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-4 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{entry.result.propertyName}</p>
                  <p className="text-slate-500 font-mono truncate">
                    {entry.result.endpointLabel} · {entry.subtitle}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <p className="text-slate-900">
                    予測{' '}
                    {formatManYen(
                      entry.result.secondStagePrice ??
                        entry.result.firstStagePrice ??
                        entry.result.dcfTheoreticalPrice
                    )}
                  </p>
                  <p className="text-slate-500">{entry.requestedAt}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
