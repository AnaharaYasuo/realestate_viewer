import type {
  DcfBreakdown,
  DcfBuildingResidualBasis,
  DcfLandResidualBasis,
  DcfTerminalValueBreakdown,
  DcfYearlyCashFlow,
  ViewerPropertyItem,
} from '@/types/estatescope';

const HOLDING_YEARS = 10;
const ILLIQUIDITY_SPREAD_PCT = 0.4;
const SELLING_COST_RATIO = 0.035;
const PHYSICAL_FLOOR_HAIRCUT = 0.85;
const RENT_DECAY_RATE = 0.007;
const MIN_DEMOLITION_COST_MAN = 80;

const LIFESPAN_BY_STRUCT: Record<string, number> = {
  SRC: 47,
  RC: 47,
  S: 34,
  LS: 27,
  W: 22,
};

const REPLACEMENT_UNIT_COST_MAN: Record<string, number> = {
  SRC: 26,
  RC: 24,
  S: 20,
  LS: 17,
  W: 15,
};

const DEMOLITION_UNIT_COST_MAN: Record<string, number> = {
  SRC: 3.5,
  RC: 3.0,
  S: 2.2,
  LS: 1.8,
  W: 1.5,
};

function normalizeStructureCode(
  structure: string | null | undefined,
  propertyType: ViewerPropertyItem['propertyType']
): string {
  const s = (structure ?? '').toUpperCase();
  if (s.includes('SRC') || s.includes('鉄骨鉄筋')) return 'SRC';
  if (s.includes('RC') || s.includes('鉄筋コンクリート')) return 'RC';
  if (s.includes('軽量鉄骨') || s === 'LS') return 'LS';
  if (s.includes('鉄骨') || s === 'S') return 'S';
  if (s.includes('木造') || s === 'W') return 'W';
  return propertyType === 'mansion' || propertyType === 'tochi' ? 'RC' : 'W';
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function isRcOrSrc(structure: string | null | undefined): boolean {
  const s = (structure ?? '').toUpperCase();
  return s.includes('RC') || s.includes('SRC');
}

function resolveCapexRatio(ageYears?: number | null): number {
  const age = ageYears ?? 15;
  if (age < 10) return 0.03;
  if (age < 25) return 0.045;
  return 0.06;
}

function resolveOpexRatio(propertyType: ViewerPropertyItem['propertyType']): number {
  if (propertyType === 'tochi') return 0.13;
  if (propertyType === 'mansion') return 0.15;
  return 0.17;
}

function buildFallbackLandBasis(
  item: ViewerPropertyItem,
  landResidualMan: number
): DcfLandResidualBasis {
  const isMansion = item.propertyType === 'mansion';
  const rawLandOrSenyu = isMansion ? (item.buildingAreaM2 ?? 0) : (item.landAreaM2 ?? 0);
  const landAreaEstimated = rawLandOrSenyu <= 0;
  const defaultArea = isMansion ? 55 : 100;
  const landBaseArea = round1(landAreaEstimated ? defaultArea : rawLandOrSenyu);
  const effLandArea = round2(isMansion ? landBaseArea * 0.2 : landBaseArea);
  const impliedUnitMan =
    effLandArea > 0 && landResidualMan > 0 ? round2(landResidualMan / effLandArea) : 0;

  return {
    valuation_mode: isMansion ? 'mansion_land_share' : 'direct_land_appraisal',
    area_m2: landBaseArea,
    area_is_estimated: landAreaEstimated,
    mansion_land_share_ratio: isMansion ? 0.2 : 1.0,
    effective_land_area_m2: effLandArea,
    avg_land_price_yen_m2: Math.round(impliedUnitMan * 10_000),
    land_unit_price_man_per_m2: impliedUnitMan,
    scale_discount: 1.0,
    road_frontage_mult: 1.0,
    rights_label: item.riskFlags.isLeasehold ? '普通借地' : '所有権',
    rights_ratio: item.riskFlags.isLeasehold ? 0.65 : 1.0,
    unbuildable_discount: item.riskFlags.isUnbuildable ? 0.55 : 1.0,
    effective_land_price_multiplier: 1.0,
    land_residual_man: landResidualMan,
  };
}

function buildFallbackBuildingBasis(
  item: ViewerPropertyItem,
  structCode: string,
  lifespanYears: number,
  demoUnitCost: number
): DcfBuildingResidualBasis {
  const replacementUnitCost = REPLACEMENT_UNIT_COST_MAN[structCode] ?? 20;
  const isTochi = item.propertyType === 'tochi';
  const isMansion = item.propertyType === 'mansion';
  const currentAge = round1(Math.max(0, item.ageYears ?? 15));
  const ageAtY10 = round1(isTochi ? HOLDING_YEARS : currentAge + HOLDING_YEARS);
  const rawBldgArea = item.buildingAreaM2 ?? 0;
  const bldgAreaEstimated = rawBldgArea <= 0;
  const bldgAreaM2 = round1(bldgAreaEstimated ? 60 : rawBldgArea);

  let bldgMode: DcfBuildingResidualBasis['valuation_mode'] = 'depreciated_replacement';
  let remLifeY10 = 0;
  let remRatioY10 = 0;
  let bldgResY10 = 0;
  let demoCostMan = 0;
  let minDemoFloorApplied = false;

  if (isTochi) {
    bldgMode = 'tochi_dev_new_build';
    remLifeY10 = round1(Math.max(0, lifespanYears - HOLDING_YEARS));
    remRatioY10 = round4(Math.max(0.15, (lifespanYears - HOLDING_YEARS) / lifespanYears));
    bldgResY10 = round1(bldgAreaM2 * replacementUnitCost * remRatioY10);
  } else if (ageAtY10 >= lifespanYears && isMansion) {
    bldgMode = 'mansion_zero_residual';
  } else if (ageAtY10 >= lifespanYears) {
    bldgMode = 'demolition_cost';
    const rawDemo = bldgAreaM2 * demoUnitCost;
    demoCostMan = round1(Math.max(MIN_DEMOLITION_COST_MAN, rawDemo));
    minDemoFloorApplied = rawDemo < MIN_DEMOLITION_COST_MAN;
    bldgResY10 = round1(-demoCostMan);
  } else {
    remLifeY10 = round1(lifespanYears - ageAtY10);
    remRatioY10 = round4(remLifeY10 / lifespanYears);
    bldgResY10 = round1(bldgAreaM2 * replacementUnitCost * remRatioY10);
  }

  return {
    valuation_mode: bldgMode,
    structure: structCode,
    lifespan_years: lifespanYears,
    current_age_years: isTochi ? 0 : currentAge,
    age_at_year10_years: ageAtY10,
    remaining_life_y10_years: remLifeY10,
    remaining_ratio_y10: remRatioY10,
    area_m2: bldgAreaM2,
    area_is_estimated: bldgAreaEstimated,
    replacement_unit_cost_man_per_m2: replacementUnitCost,
    demolition_unit_cost_man_per_m2: demoUnitCost,
    min_demolition_cost_man: MIN_DEMOLITION_COST_MAN,
    min_demolition_floor_applied: minDemoFloorApplied,
    bldg_residual_y10_man: bldgResY10,
    demolition_cost_man: demoCostMan,
  };
}

/**
 * Build a mathematically consistent fallback 10-year DCF breakdown when the live
 * backend `/api/viewer/properties/<id>/dcf-breakdown` endpoint is unavailable
 * (e.g. mock mode or network fallback).
 *
 * Unlike the legacy frontend approximation, this never mixes asking-price
 * `grossYieldPct` into DCF theoretical price and mirrors the backend's 10-year
 * decaying NCF + terminal value (net of 3.5% selling cost) structure.
 */
export function buildFallbackDcfBreakdown(item: ViewerPropertyItem): DcfBreakdown {
  const dcfMan = Math.max(0, Math.round(item.evaluation.dcfPriceMan ?? 0));
  const netYieldPct =
    item.evaluation.expectedNetYieldPct && item.evaluation.expectedNetYieldPct > 0
      ? item.evaluation.expectedNetYieldPct
      : 6.5;

  const vacBase = 0.055;
  const opexRatio = resolveOpexRatio(item.propertyType);
  const capexRatio = resolveCapexRatio(item.ageYears);
  const ncfMargin = Math.max(0.56, 1 - vacBase - opexRatio);
  const expectedGrossYieldPct = round2(
    Math.min(22, Math.max(netYieldPct + 0.5, netYieldPct / ncfMargin))
  );

  const discountRatePct = round2(Math.max(3.0, netYieldPct + ILLIQUIDITY_SPREAD_PCT));
  const discountRate = discountRatePct / 100;
  const exitSpreadPct = isRcOrSrc(item.structure) ? 0.5 : 0.75;
  const exitCapRatePct = round2(netYieldPct + exitSpreadPct);
  const exitCapRate = exitCapRatePct / 100;

  const year1NetFactor = Math.max(0.45, 1 - vacBase - opexRatio - capexRatio);
  const g0Man =
    item.annualRentMan && item.annualRentMan > 0
      ? item.annualRentMan
      : (dcfMan * (netYieldPct / 100)) / year1NetFactor;

  const yearlyCashFlows: DcfYearlyCashFlow[] = [];
  let pvNcfSum = 0;
  for (let t = 1; t <= HOLDING_YEARS; t += 1) {
    const gt = g0Man * Math.pow(1 - RENT_DECAY_RATE, t - 1);
    const vt = Math.min(0.28, vacBase + 0.0025 * (t - 1));
    const effRent = gt * (1 - vt);
    const opex = gt * opexRatio;
    const capex = gt * capexRatio;
    const ncf = gt * (1 - vt - opexRatio - capexRatio);
    const df = 1 / Math.pow(1 + discountRate, t);
    const pv = ncf * df;
    pvNcfSum += pv;
    yearlyCashFlows.push({
      year: t,
      gross_rent_man: round1(gt),
      vacancy_rate_pct: round2(vt * 100),
      effective_rent_man: round1(effRent),
      opex_man: round1(opex),
      capex_man: round1(capex),
      land_rent_man: 0,
      ncf_man: round1(ncf),
      discount_factor: round4(df),
      pv_ncf_man: round1(pv),
    });
  }

  const g11 = g0Man * Math.pow(1 - RENT_DECAY_RATE, HOLDING_YEARS);
  const v11 = Math.min(0.3, vacBase + 0.0025 * HOLDING_YEARS);
  const ncf11 = Math.max(0, g11 * (1 - v11 - opexRatio - capexRatio));
  const incomeTvBeforeCost = ncf11 / exitCapRate;
  const incomeTvNet = incomeTvBeforeCost * (1 - SELLING_COST_RATIO);
  const df10 = 1 / Math.pow(1 + discountRate, HOLDING_YEARS);
  const pvIncomeTv = incomeTvNet * df10;

  // If the stored DCF price exceeds income-only DCF significantly, infer physical floor contribution
  const residualExitPv = Math.max(0, dcfMan - pvNcfSum);
  const usePhysicalFloor = dcfMan > 0 && residualExitPv > pvIncomeTv * 1.12;
  const pvTerminal = usePhysicalFloor ? residualExitPv : pvIncomeTv;
  const adoptedTv = df10 > 0 ? pvTerminal / df10 : incomeTvNet;
  const impliedPhysicalFloorHaircutTv = usePhysicalFloor ? adoptedTv : 0;
  const impliedPhysicalFloorNetTv = usePhysicalFloor
    ? impliedPhysicalFloorHaircutTv / PHYSICAL_FLOOR_HAIRCUT
    : 0;
  const impliedInitialCapex =
    !usePhysicalFloor && pvNcfSum + pvIncomeTv > dcfMan + 50
      ? Math.max(0, pvNcfSum + pvIncomeTv - dcfMan)
      : 0;

  const landResidualMan = round1(
    usePhysicalFloor ? impliedPhysicalFloorNetTv / (1 - SELLING_COST_RATIO) : 0
  );
  const structCode = normalizeStructureCode(item.structure, item.propertyType);
  const lifespanYears = LIFESPAN_BY_STRUCT[structCode] ?? 30;
  const demoUnitCost = DEMOLITION_UNIT_COST_MAN[structCode] ?? 2.0;

  const landBasis = buildFallbackLandBasis(item, landResidualMan);
  const buildingBasis = buildFallbackBuildingBasis(item, structCode, lifespanYears, demoUnitCost);

  const terminalValue: DcfTerminalValueBreakdown = {
    adopted_basis: usePhysicalFloor ? 'physical_floor' : 'income',
    adopted_tv_man: round1(adoptedTv),
    discount_factor_y10: round4(df10),
    pv_terminal_man: round1(pvTerminal),
    year11_gross_rent_man: round1(g11),
    year11_vacancy_rate_pct: round2(v11 * 100),
    year11_ncf_man: round1(ncf11),
    exit_cap_rate_pct: exitCapRatePct,
    exit_spread_pct: exitSpreadPct,
    selling_cost_ratio_pct: round2(SELLING_COST_RATIO * 100),
    income_tv_before_cost_man: round1(incomeTvBeforeCost),
    income_tv_net_man: round1(incomeTvNet),
    land_residual_man: landResidualMan,
    bldg_residual_y10_man: buildingBasis.bldg_residual_y10_man,
    demolition_cost_man: buildingBasis.demolition_cost_man,
    physical_floor_tv_net_man: round1(impliedPhysicalFloorNetTv),
    physical_floor_haircut_ratio: PHYSICAL_FLOOR_HAIRCUT,
    physical_floor_haircut_tv_man: round1(impliedPhysicalFloorHaircutTv),
    land_basis: landBasis,
    building_basis: buildingBasis,
  };

  return {
    dcf_theoretical_price_man: dcfMan > 0 ? dcfMan : Math.max(0, Math.round(pvNcfSum + pvTerminal)),
    pv_ncf_total_man: round1(pvNcfSum),
    pv_terminal_man: round1(pvTerminal),
    initial_capex_man: round1(impliedInitialCapex),
    land_floor_fallback_applied: false,
    unbuildable_tochi_cap_applied: false,
    holding_years: HOLDING_YEARS,
    expected_gross_yield_pct: expectedGrossYieldPct,
    expected_net_yield_pct: round2(netYieldPct),
    discount_rate_pct: discountRatePct,
    discount_illiquidity_spread_pct: ILLIQUIDITY_SPREAD_PCT,
    rent_decay_rate_pct: round2(RENT_DECAY_RATE * 100),
    initial_vacancy_rate_pct: round2(vacBase * 100),
    opex_ratio_pct: round2(opexRatio * 100),
    capex_ratio_pct: round2(capexRatio * 100),
    estimated_annual_rent_yen: Math.round(g0Man * 10_000),
    estimated_annual_rent_man: round1(g0Man),
    annual_land_rent_man: 0,
    terminal_value: terminalValue,
    yearly_cash_flows: yearlyCashFlows,
    property_assumptions: {
      property_type: item.propertyType,
      structure: structCode,
      age_years: item.ageYears ?? null,
      lifespan_years: lifespanYears,
      land_area_m2: item.landAreaM2 ?? null,
      building_area_m2: item.buildingAreaM2 ?? null,
      demolition_unit_cost_man_per_m2: demoUnitCost,
    },
  };
}

function reconstructLandBasisFromAssumptions(
  tv: DcfTerminalValueBreakdown,
  pa: Record<string, string | number | null | undefined>,
  ptype: string
): DcfLandResidualBasis | null {
  const avgLandYen = Number(pa.avg_land_price_yen_m2 ?? 0);
  if (avgLandYen <= 0 && tv.land_residual_man <= 0) {
    return null;
  }
  const isMansion = ptype === 'mansion';
  const rawArea = isMansion ? Number(pa.building_area_m2 ?? 0) : Number(pa.land_area_m2 ?? 0);
  const areaEstimated = rawArea <= 0;
  const fallbackArea = isMansion ? 55 : 100;
  const areaM2 = round1(areaEstimated ? fallbackArea : rawArea);
  const effLand = round2(isMansion ? areaM2 * 0.2 : areaM2);
  return {
    valuation_mode: isMansion ? 'mansion_land_share' : 'direct_land_appraisal',
    area_m2: areaM2,
    area_is_estimated: areaEstimated,
    mansion_land_share_ratio: isMansion ? 0.2 : 1.0,
    effective_land_area_m2: effLand,
    avg_land_price_yen_m2: Math.round(avgLandYen),
    land_unit_price_man_per_m2: round2(avgLandYen / 10_000),
    scale_discount: 1.0,
    road_frontage_mult: 1.0,
    rights_label: '所有権',
    rights_ratio: 1.0,
    unbuildable_discount: 1.0,
    effective_land_price_multiplier: 1.0,
    land_residual_man: tv.land_residual_man,
  };
}

function resolveReconstructedBuildingMode(
  ptype: string,
  demolitionCostMan: number,
  ageY10: number,
  lifespan: number
): DcfBuildingResidualBasis['valuation_mode'] {
  if (ptype === 'tochi') return 'tochi_dev_new_build';
  if (demolitionCostMan > 0) return 'demolition_cost';
  if (ptype === 'mansion' && ageY10 >= lifespan) return 'mansion_zero_residual';
  return 'depreciated_replacement';
}

function resolveReconstructedRemainingRatio(
  mode: DcfBuildingResidualBasis['valuation_mode'],
  lifespan: number,
  holding: number,
  remLife: number
): number {
  const safeLifespan = Math.max(1, lifespan);
  if (mode === 'tochi_dev_new_build') {
    return round4(Math.max(0.15, (lifespan - holding) / safeLifespan));
  }
  if (mode === 'depreciated_replacement') {
    return round4(remLife / safeLifespan);
  }
  return 0;
}

function reconstructBuildingBasisFromAssumptions(
  breakdown: DcfBreakdown,
  pa: Record<string, string | number | null | undefined>,
  ptype: string
): DcfBuildingResidualBasis {
  const tv = breakdown.terminal_value;
  const struct = String(pa.structure ?? 'W');
  const lifespan = Number(pa.lifespan_years ?? LIFESPAN_BY_STRUCT[struct] ?? 30);
  const curAge = Number(pa.age_years ?? 0);
  const holding = breakdown.holding_years || HOLDING_YEARS;
  const ageY10 = round1(ptype === 'tochi' ? holding : curAge + holding);
  const rawArea = Number(pa.building_area_m2 ?? 0);
  const areaEst = rawArea <= 0;
  const areaM2 = round1(areaEst ? 60 : rawArea);
  const demoUnit = Number(
    pa.demolition_unit_cost_man_per_m2 ?? DEMOLITION_UNIT_COST_MAN[struct] ?? 2.0
  );
  const replUnit = REPLACEMENT_UNIT_COST_MAN[struct] ?? 20;
  const mode = resolveReconstructedBuildingMode(ptype, tv.demolition_cost_man, ageY10, lifespan);
  const hasRemaining = mode === 'depreciated_replacement' || mode === 'tochi_dev_new_build';
  const remLife = hasRemaining ? round1(Math.max(0, lifespan - ageY10)) : 0;
  const remRatio = resolveReconstructedRemainingRatio(mode, lifespan, holding, remLife);

  return {
    valuation_mode: mode,
    structure: struct,
    lifespan_years: lifespan,
    current_age_years: ptype === 'tochi' ? 0 : round1(curAge),
    age_at_year10_years: ageY10,
    remaining_life_y10_years: remLife,
    remaining_ratio_y10: remRatio,
    area_m2: areaM2,
    area_is_estimated: areaEst,
    replacement_unit_cost_man_per_m2: replUnit,
    demolition_unit_cost_man_per_m2: demoUnit,
    min_demolition_cost_man: MIN_DEMOLITION_COST_MAN,
    min_demolition_floor_applied:
      mode === 'demolition_cost' && areaM2 * demoUnit < MIN_DEMOLITION_COST_MAN,
    bldg_residual_y10_man: tv.bldg_residual_y10_man,
    demolition_cost_man: tv.demolition_cost_man,
  };
}

/**
 * Resolve land & building exit valuation bases from a DcfBreakdown.
 * Prefers backend SSOT `terminal_value.land_basis` / `building_basis`, and falls
 * back to reconstructing from `property_assumptions` when reading older payloads.
 */
export function resolveTerminalResidualBases(breakdown: DcfBreakdown): {
  landBasis: DcfLandResidualBasis | null;
  buildingBasis: DcfBuildingResidualBasis | null;
} {
  const tv = breakdown.terminal_value;
  const pa = breakdown.property_assumptions ?? {};
  const ptype = String(pa.property_type ?? '');

  const landBasis = tv.land_basis ?? reconstructLandBasisFromAssumptions(tv, pa, ptype);
  const buildingBasis = tv.building_basis ?? reconstructBuildingBasisFromAssumptions(breakdown, pa, ptype);
  return { landBasis, buildingBasis };
}
