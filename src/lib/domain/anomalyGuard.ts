import type { PropertyCategory } from '@/types/estatescope';

export interface AnomalyCheckInput {
  priceMan: number;
  predictedPriceMan: number | null;
  dcfPriceMan: number | null;
  sekisanRatioPct: number | null;
  grossYieldPct: number | null;
  propertyType: PropertyCategory | string;
}

export interface AnomalyCheckResult {
  isAnomaly: boolean;
  anomalyReason: string | null;
}

export interface AnomalyGuardRuleSpec {
  id:
    | 'price_range'
    | 'predicted_price_ratio'
    | 'dcf_price_ratio'
    | 'sekisan_ratio'
    | 'invest_gross_yield';
  metricLabel: string;
  scopeLabel: string;
  thresholdLabel: string;
  description: string;
}

export const ANOMALY_GUARD_THRESHOLDS = {
  priceManMinExclusive: 50,
  priceManMaxExclusive: 500_000,
  predictedPriceRatioMax: 3.0,
  predictedPriceRatioMin: 0.33,
  dcfPriceRatioMax: 4.0,
  sekisanRatioPctMax: 500,
  investGrossYieldPctMax: 35,
  investGrossYieldPctMin: 1.0,
} as const;

export const ANOMALY_GUARD_RULES: readonly AnomalyGuardRuleSpec[] = [
  {
    id: 'price_range',
    metricLabel: '売出価格レンジ',
    scopeLabel: '全物件',
    thresholdLabel: `${ANOMALY_GUARD_THRESHOLDS.priceManMinExclusive}万円以下 または 50億円（${ANOMALY_GUARD_THRESHOLDS.priceManMaxExclusive.toLocaleString('ja-JP')}万円）以上`,
    description: '単位誤り・パース破損による極端価格（数値不正含む）を除外',
  },
  {
    id: 'predicted_price_ratio',
    metricLabel: 'ML予測価格の乖離倍率',
    scopeLabel: 'ML予測値あり',
    thresholdLabel: `売出価格比 ${ANOMALY_GUARD_THRESHOLDS.predictedPriceRatioMax.toFixed(1)}倍超 または ${ANOMALY_GUARD_THRESHOLDS.predictedPriceRatioMin.toFixed(2)}倍未満`,
    description: '予測価格と売出価格の極端な乖離を除外',
  },
  {
    id: 'dcf_price_ratio',
    metricLabel: 'DCF理論価格の乖離倍率',
    scopeLabel: 'DCF理論価格あり',
    thresholdLabel: `売出価格比 ${ANOMALY_GUARD_THRESHOLDS.dcfPriceRatioMax.toFixed(1)}倍超`,
    description: '賃料・利回り入力異常による過大評価を除外',
  },
  {
    id: 'sekisan_ratio',
    metricLabel: '積算比率',
    scopeLabel: '積算比率あり',
    thresholdLabel: `${ANOMALY_GUARD_THRESHOLDS.sekisanRatioPctMax}%超`,
    description: '面積・路線価の桁違いによる過大積算を除外',
  },
  {
    id: 'invest_gross_yield',
    metricLabel: '表面利回りレンジ',
    scopeLabel: '投資物件（アパート・戸建等）',
    thresholdLabel: `${ANOMALY_GUARD_THRESHOLDS.investGrossYieldPctMax}%超 または ${ANOMALY_GUARD_THRESHOLDS.investGrossYieldPctMin.toFixed(1)}%未満`,
    description: '満室想定賃料の年額/月額誤認等を除外',
  },
] as const;

const INVEST_TYPES = new Set<string>([
  'invest_apartment',
  'invest_kodate',
  'investmentapartment',
  'investment',
]);

/**
 * Client-side anomaly guard per master spec §2.
 * Quarantines broken parser / unit-mismatch / extreme outlier rows before rendering feeds.
 */
export function evaluateAnomalyGuard(input: AnomalyCheckInput): AnomalyCheckResult {
  const { priceMan, predictedPriceMan, dcfPriceMan, sekisanRatioPct, grossYieldPct, propertyType } =
    input;

  if (
    !Number.isFinite(priceMan) ||
    priceMan <= ANOMALY_GUARD_THRESHOLDS.priceManMinExclusive ||
    priceMan >= ANOMALY_GUARD_THRESHOLDS.priceManMaxExclusive
  ) {
    return {
      isAnomaly: true,
      anomalyReason: `売出価格が異常レンジ（${priceMan.toLocaleString('ja-JP')}万円：${ANOMALY_GUARD_THRESHOLDS.priceManMinExclusive}万円以下または50億円以上）`,
    };
  }

  if (predictedPriceMan !== null && Number.isFinite(predictedPriceMan) && predictedPriceMan > 0) {
    const ratio = predictedPriceMan / priceMan;
    if (
      ratio > ANOMALY_GUARD_THRESHOLDS.predictedPriceRatioMax ||
      ratio < ANOMALY_GUARD_THRESHOLDS.predictedPriceRatioMin
    ) {
      return {
        isAnomaly: true,
        anomalyReason: `ML予測価格の乖離が極端（予測 ${Math.round(predictedPriceMan).toLocaleString('ja-JP')}万円 / 売出比 ${ratio.toFixed(1)}倍）`,
      };
    }
  }

  if (dcfPriceMan !== null && Number.isFinite(dcfPriceMan) && dcfPriceMan > 0) {
    const dcfRatio = dcfPriceMan / priceMan;
    if (dcfRatio > ANOMALY_GUARD_THRESHOLDS.dcfPriceRatioMax) {
      return {
        isAnomaly: true,
        anomalyReason: `DCF理論価格が売出価格の${ANOMALY_GUARD_THRESHOLDS.dcfPriceRatioMax}倍超（${Math.round(dcfPriceMan).toLocaleString('ja-JP')}万円 / ${dcfRatio.toFixed(1)}倍）`,
      };
    }
  }

  if (
    sekisanRatioPct !== null &&
    Number.isFinite(sekisanRatioPct) &&
    sekisanRatioPct > ANOMALY_GUARD_THRESHOLDS.sekisanRatioPctMax
  ) {
    return {
      isAnomaly: true,
      anomalyReason: `積算比率が${ANOMALY_GUARD_THRESHOLDS.sekisanRatioPctMax}%超の異常値（${sekisanRatioPct.toFixed(1)}%）`,
    };
  }

  if (
    INVEST_TYPES.has(String(propertyType).toLowerCase()) &&
    grossYieldPct !== null &&
    Number.isFinite(grossYieldPct) &&
    (grossYieldPct > ANOMALY_GUARD_THRESHOLDS.investGrossYieldPctMax ||
      grossYieldPct < ANOMALY_GUARD_THRESHOLDS.investGrossYieldPctMin)
  ) {
    return {
      isAnomaly: true,
      anomalyReason: `投資物件の表面利回りが異常レンジ（${grossYieldPct.toFixed(1)}%）`,
    };
  }

  return { isAnomaly: false, anomalyReason: null };
}
