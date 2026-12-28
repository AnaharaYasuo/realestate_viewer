import type {
  DcfBreakdown,
  DcfTerminalValueBreakdown,
  DcfYearlyCashFlow,
  ViewerPropertyItem,
} from '@/types/estatescope';

const HOLDING_YEARS = 10;
const ILLIQUIDITY_SPREAD_PCT = 0.4;
const SELLING_COST_RATIO = 0.035;
const PHYSICAL_FLOOR_HAIRCUT = 0.85;
const RENT_DECAY_RATE = 0.007;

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

function resolveCapexRatio(ageYears: number | null | undefined): number {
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
  const expectedGrossYieldPct = round2(Math.min(22, Math.max(netYieldPct + 0.5, netYieldPct / ncfMargin)));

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
    land_residual_man: round1(
      usePhysicalFloor ? impliedPhysicalFloorNetTv / (1 - SELLING_COST_RATIO) : 0
    ),
    bldg_residual_y10_man: 0,
    demolition_cost_man: 0,
    physical_floor_tv_net_man: round1(impliedPhysicalFloorNetTv),
    physical_floor_haircut_ratio: PHYSICAL_FLOOR_HAIRCUT,
    physical_floor_haircut_tv_man: round1(impliedPhysicalFloorHaircutTv),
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
      structure: item.structure ?? '—',
      age_years: item.ageYears ?? null,
      land_area_m2: item.landAreaM2 ?? null,
      building_area_m2: item.buildingAreaM2 ?? null,
    },
  };
}
