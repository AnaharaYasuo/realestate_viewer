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

  if (!Number.isFinite(priceMan) || priceMan <= 50 || priceMan >= 500_000) {
    return {
      isAnomaly: true,
      anomalyReason: `売出価格が異常レンジ（${priceMan.toLocaleString('ja-JP')}万円：50万円以下または50億円以上）`,
    };
  }

  if (predictedPriceMan !== null && Number.isFinite(predictedPriceMan) && predictedPriceMan > 0) {
    const ratio = predictedPriceMan / priceMan;
    if (ratio > 3.0 || ratio < 0.33) {
      return {
        isAnomaly: true,
        anomalyReason: `ML予測価格の乖離が極端（予測 ${Math.round(predictedPriceMan).toLocaleString('ja-JP')}万円 / 売出比 ${ratio.toFixed(1)}倍）`,
      };
    }
  }

  if (dcfPriceMan !== null && Number.isFinite(dcfPriceMan) && dcfPriceMan > 0) {
    const dcfRatio = dcfPriceMan / priceMan;
    if (dcfRatio > 4.0) {
      return {
        isAnomaly: true,
        anomalyReason: `DCF理論価格が売出価格の4倍超（${Math.round(dcfPriceMan).toLocaleString('ja-JP')}万円 / ${dcfRatio.toFixed(1)}倍）`,
      };
    }
  }

  if (sekisanRatioPct !== null && Number.isFinite(sekisanRatioPct) && sekisanRatioPct > 500) {
    return {
      isAnomaly: true,
      anomalyReason: `積算比率が500%超の異常値（${sekisanRatioPct.toFixed(1)}%）`,
    };
  }

  if (
    INVEST_TYPES.has(String(propertyType).toLowerCase()) &&
    grossYieldPct !== null &&
    Number.isFinite(grossYieldPct) &&
    (grossYieldPct > 35 || grossYieldPct < 1.0)
  ) {
    return {
      isAnomaly: true,
      anomalyReason: `投資物件の表面利回りが異常レンジ（${grossYieldPct.toFixed(1)}%）`,
    };
  }

  return { isAnomaly: false, anomalyReason: null };
}
