import type {
  PropertyCategory,
  QualificationTier,
  SearchProfile,
  TaxSimulationResult,
  ViewerPropertyItem,
} from '@/types/estatescope';

/**
 * 1. 年間元利均等返済額（万円）
 */
export function calcAnnualPmtMan(
  principalMan: number,
  annualRate: number,
  years: number
): number {
  if (principalMan <= 0 || years <= 0) return 0;
  if (annualRate <= 0) return principalMan / years;
  const r = annualRate / 12;
  const n = years * 12;
  const monthly = (principalMan * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);
  return monthly * 12;
}

/**
 * 2. 厳しめストレステスト（空室率加算 + 金利加算）
 */
export function calcStressTest(params: {
  priceMan: number;
  annualRentMan: number;
  opexRatio: number;
  downPaymentRatio: number;
  interestRate: number;
  loanTermYears: number;
  stressVacancyAdd: number;
  stressRateAdd: number;
}) {
  const effectiveRent = params.annualRentMan * (1 - params.stressVacancyAdd);
  const noi = effectiveRent * (1 - params.opexRatio);
  const loanPrincipal = params.priceMan * (1 - params.downPaymentRatio);
  const ads = calcAnnualPmtMan(
    loanPrincipal,
    params.interestRate + params.stressRateAdd,
    params.loanTermYears
  );
  const preTaxCf = noi - ads;
  const dscr = ads > 0 ? noi / ads : 9.99;
  const netYieldPct = params.priceMan > 0 ? (noi / params.priceMan) * 100 : 0;
  return { noi, ads, preTaxCf, dscr, netYieldPct };
}

/**
 * 3. 目標指値額の逆算（最低実質利回り・DSCR下限・最低年間CFをすべて満たす上限価格）
 */
export function calcTargetBidPriceMan(params: {
  annualRentMan: number;
  opexRatio: number;
  downPaymentRatio: number;
  interestRate: number;
  loanTermYears: number;
  minNetYieldPct: number;
  minDscr: number;
  minAnnualCfMan: number;
}): number {
  const noi = params.annualRentMan * (1 - params.opexRatio);
  if (noi <= 0) return 0;
  const capByYield =
    params.minNetYieldPct > 0 ? noi / (params.minNetYieldPct / 100) : Infinity;
  const k = calcAnnualPmtMan(1, params.interestRate, params.loanTermYears);
  const loanRatio = Math.max(0.01, 1 - params.downPaymentRatio);
  const maxAdsByDscr = params.minDscr > 0 ? noi / params.minDscr : Infinity;
  const maxAdsByCf = Math.max(0, noi - params.minAnnualCfMan);
  const maxAds = Math.min(maxAdsByDscr, maxAdsByCf);
  const capByFinance = k > 0 ? maxAds / (loanRatio * k) : Infinity;
  const target = Math.floor(Math.min(capByYield, capByFinance) / 10) * 10;
  return Math.max(0, Number.isFinite(target) ? target : 0);
}

export function inferStructureCode(
  structure: string | null | undefined
): 'RC' | 'SRC' | 'S' | 'W' {
  const s = String(structure ?? '').toUpperCase();
  if (s.includes('SRC') || s.includes('鉄骨鉄筋')) return 'SRC';
  if (s.includes('RC') || s.includes('鉄筋コンクリート')) return 'RC';
  if (s.includes('鉄骨') || s.includes('軽量') || s === 'S') return 'S';
  return 'W';
}

export function inferLifespanYears(structCode: 'RC' | 'SRC' | 'S' | 'W'): number {
  if (structCode === 'RC' || structCode === 'SRC') return 47;
  if (structCode === 'S') return 34;
  return 22;
}

export function inferLoanTermYears(
  structure: string | null | undefined,
  ageYears: number | null | undefined,
  overrideTerm?: number | null
): number {
  if (overrideTerm && overrideTerm > 0) return overrideTerm;
  const lifespan = inferLifespanYears(inferStructureCode(structure));
  const age = Math.max(0, ageYears ?? 15);
  return Math.max(10, Math.min(35, lifespan - age + 5));
}

export function matchesSearchConstraints(
  item: ViewerPropertyItem,
  profile: SearchProfile
): boolean {
  const c = profile.constraints;
  if (c.prefectures.length > 0 && item.prefecture && !c.prefectures.includes(item.prefecture)) {
    return false;
  }
  if (
    c.propertyTypes.length > 0 &&
    !c.propertyTypes.includes(item.propertyType as PropertyCategory)
  ) {
    return false;
  }
  if (c.maxPriceMan > 0 && item.priceMan > c.maxPriceMan) return false;
  if (c.minPriceMan && item.priceMan < c.minPriceMan) return false;
  if (c.minUnits && item.units !== null && item.units < c.minUnits) return false;
  if (c.maxWalkMin && item.walkMin !== null && item.walkMin > c.maxWalkMin) return false;
  if (c.maxAgeYears && item.ageYears !== null && item.ageYears > c.maxAgeYears) return false;
  if (c.structures && c.structures.length > 0) {
    const code = inferStructureCode(item.structure);
    if (!c.structures.includes(code)) return false;
  }
  if (c.excludeUnbuildable && item.riskFlags.isUnbuildable) return false;
  if (c.excludeLeasehold && item.riskFlags.isLeasehold) return false;
  if (
    c.excludeRetainingWall &&
    (item.riskFlags.retainingWallRisk === 'stone_masonry' ||
      item.riskFlags.retainingWallRisk === 'two_tier_illegal')
  ) {
    return false;
  }
  if (
    c.minRoadWidthM &&
    item.riskFlags.roadWidthEstM !== null &&
    item.riskFlags.roadWidthEstM < c.minRoadWidthM
  ) {
    return false;
  }
  return true;
}

export function evaluateProfileQualification(
  item: ViewerPropertyItem,
  profile: SearchProfile
): {
  tier: QualificationTier;
  targetBidPriceMan: number | null;
  targetBidDiscountPct: number | null;
  profileAnnualCfMan: number;
  profileDscr: number;
  profileNetYieldPct: number;
} {
  const annualRentMan =
    item.annualRentMan ??
    (item.grossYieldPct && item.priceMan > 0
      ? (item.priceMan * item.grossYieldPct) / 100
      : 0);
  const loanTermYears = inferLoanTermYears(
    item.structure,
    item.ageYears,
    profile.financing.loanTermYears
  );

  const base = calcStressTest({
    priceMan: item.priceMan,
    annualRentMan,
    opexRatio: 0.18,
    downPaymentRatio: profile.financing.downPaymentRatio,
    interestRate: profile.financing.interestRate,
    loanTermYears,
    stressVacancyAdd: 0,
    stressRateAdd: 0,
  });

  const targetBid = calcTargetBidPriceMan({
    annualRentMan,
    opexRatio: 0.18,
    downPaymentRatio: profile.financing.downPaymentRatio,
    interestRate: profile.financing.interestRate,
    loanTermYears,
    minNetYieldPct: profile.criteria.minNetYieldPct,
    minDscr: profile.criteria.minDscr,
    minAnnualCfMan: profile.criteria.minAnnualCfMan,
  });

  const targetBidPriceMan = targetBid > 0 ? targetBid : null;
  const targetBidDiscountPct =
    targetBidPriceMan && item.priceMan > 0
      ? Math.round(((targetBidPriceMan - item.priceMan) / item.priceMan) * 1000) / 10
      : null;

  if (!matchesSearchConstraints(item, profile)) {
    return {
      tier: 'below_threshold',
      targetBidPriceMan,
      targetBidDiscountPct,
      profileAnnualCfMan: Math.round(base.preTaxCf * 10) / 10,
      profileDscr: Math.round(base.dscr * 100) / 100,
      profileNetYieldPct: Math.round(base.netYieldPct * 10) / 10,
    };
  }

  const meetsYield = base.netYieldPct >= profile.criteria.minNetYieldPct;
  const meetsCf = base.preTaxCf >= profile.criteria.minAnnualCfMan;
  const meetsDscr = base.dscr >= profile.criteria.minDscr;
  const meetsSekisan =
    !profile.criteria.minSekisanRatioPct ||
    item.evaluation.sekisanRatioPct === null ||
    item.evaluation.sekisanRatioPct >= profile.criteria.minSekisanRatioPct;

  const p10Disc = item.evaluation.p10DiscountPct;
  const [minDisc, maxDisc] = profile.criteria.discountRangePct;
  const meetsDiscount =
    p10Disc === null ? true : p10Disc >= minDisc && p10Disc <= maxDisc;

  if (meetsYield && meetsCf && meetsDscr && meetsSekisan && meetsDiscount) {
    return {
      tier: 'exact_pass',
      targetBidPriceMan,
      targetBidDiscountPct,
      profileAnnualCfMan: Math.round(base.preTaxCf * 10) / 10,
      profileDscr: Math.round(base.dscr * 100) / 100,
      profileNetYieldPct: Math.round(base.netYieldPct * 10) / 10,
    };
  }

  // Near pass: within configured nearPassBidGapPct of target bid price
  if (
    targetBidPriceMan &&
    item.priceMan > 0 &&
    ((item.priceMan - targetBidPriceMan) / item.priceMan) * 100 <=
      profile.criteria.nearPassBidGapPct
  ) {
    return {
      tier: 'near_pass',
      targetBidPriceMan,
      targetBidDiscountPct,
      profileAnnualCfMan: Math.round(base.preTaxCf * 10) / 10,
      profileDscr: Math.round(base.dscr * 100) / 100,
      profileNetYieldPct: Math.round(base.netYieldPct * 10) / 10,
    };
  }

  return {
    tier: 'below_threshold',
    targetBidPriceMan,
    targetBidDiscountPct,
    profileAnnualCfMan: Math.round(base.preTaxCf * 10) / 10,
    profileDscr: Math.round(base.dscr * 100) / 100,
    profileNetYieldPct: Math.round(base.netYieldPct * 10) / 10,
  };
}

/**
 * Deterministic fallback for tax simulation when running in mock mode.
 * Mirrors POST /api/viewer/tax-simulate output structure accurately.
 */
export function computeLocalTaxSimulation(params: {
  propertyType: PropertyCategory | string;
  askingPriceMan: number;
  annualRentMan: number;
  structure?: string | null;
  ageYears?: number | null;
  units?: number | null;
  interestRate?: number;
  downPaymentRatio?: number;
  spouseEquityShare?: number;
  primaryLoanShare?: number;
  corpLoanShare?: number;
}): TaxSimulationResult {
  const structCode = inferStructureCode(params.structure);
  const lifespan = inferLifespanYears(structCode);
  const age = Math.max(0, params.ageYears ?? 18);
  const depYears =
    age >= lifespan
      ? Math.max(2, Math.floor(lifespan * 0.2))
      : Math.max(2, Math.floor(lifespan - age + age * 0.2));
  const buildingRatio = structCode === 'W' ? 0.35 : 0.5;
  const buildingCostYen = Math.round(params.askingPriceMan * 10_000 * buildingRatio);
  const annualDepYen = Math.round(buildingCostYen / depYears);
  const annualRentYen = Math.round(params.annualRentMan * 10_000);
  const annualNoiYen = Math.round(annualRentYen * 0.82);
  const loanTermYears = inferLoanTermYears(params.structure, age);
  const rate = params.interestRate ?? 0.018;
  const isApartment =
    params.propertyType === 'invest_apartment' ||
    params.propertyType === 'investmentapartment';

  if (isApartment) {
    const spouseShare = params.spouseEquityShare ?? 0.3;
    const primaryShare = params.primaryLoanShare ?? 0.35;
    const corpShare = params.corpLoanShare ?? 0.35;
    const requiredSpouseEquityMan = Math.round(params.askingPriceMan * spouseShare * 1.07 * 10) / 10;
    const primaryLoanMan = Math.round(params.askingPriceMan * primaryShare * 10) / 10;
    const corpLoanMan = Math.round(params.askingPriceMan * corpShare * 10) / 10;
    const totalLoanMan = primaryLoanMan + corpLoanMan;
    const annualAdsYen = Math.round(calcAnnualPmtMan(totalLoanMan, rate, loanTermYears) * 10_000);
    const annualInterestYen = Math.round(totalLoanMan * 10_000 * rate);
    const totalPreDeductionProfitYen = Math.max(
      0,
      annualNoiYen - annualInterestYen - annualDepYen
    );
    const spouseProfitYen = Math.round(totalPreDeductionProfitYen * spouseShare);
    const primaryProfitYen = Math.round(totalPreDeductionProfitYen * primaryShare);
    const corpProfitYen = Math.round(totalPreDeductionProfitYen * corpShare);

    const spouseIncomeTaxYen = Math.max(0, Math.round((spouseProfitYen - 480_000) * 0.05));
    const spouseResidentTaxYen = spouseProfitYen > 450_000 ? Math.round((spouseProfitYen - 450_000) * 0.1) : 5000;
    const primaryTaxYen = Math.round(primaryProfitYen * 0.23);
    const corpTaxYen = Math.max(70_000, Math.round(corpProfitYen * 0.23));
    const totalTaxYen = spouseIncomeTaxYen + spouseResidentTaxYen + primaryTaxYen + corpTaxYen;
    const effectiveTaxPct =
      totalPreDeductionProfitYen > 0
        ? Math.round((totalTaxYen / totalPreDeductionProfitYen) * 10_000) / 100
        : 0;
    const postTaxCfMan = Math.round(((annualNoiYen - annualAdsYen - totalTaxYen) / 10_000) * 10) / 10;
    const postDepTaxYen = Math.round(totalTaxYen + annualDepYen * 0.22);
    const postDepCfMan = Math.round(((annualNoiYen - annualAdsYen - postDepTaxYen) / 10_000) * 10) / 10;
    const deadCrossYear = Math.min(depYears, Math.max(4, Math.round(depYears * 0.72)));

    return {
      mode: 'shared_apartment_scheme',
      asking_price_man: params.askingPriceMan,
      annual_rent_yen: annualRentYen,
      annual_noi_yen: annualNoiYen,
      depreciation: {
        struct_type: structCode,
        age,
        lifespan,
        building_ratio: buildingRatio,
        land_sekisan_ratio: Math.round((1 - buildingRatio + 0.12) * 100) / 100,
        building_cost_yen: buildingCostYen,
        depreciation_years: depYears,
        annual_depreciation_yen: annualDepYen,
        loan_term_years: loanTermYears,
        dead_cross_year: deadCrossYear,
      },
      shared_scheme: {
        required_spouse_equity_man: requiredSpouseEquityMan,
        primary_loan_man: primaryLoanMan,
        corp_loan_man: corpLoanMan,
        primary_achieves_business_scale: (params.units ?? 8) >= 8,
        spouse_achieves_business_scale: (params.units ?? 8) >= 8,
        total_pre_deduction_profit_yen: totalPreDeductionProfitYen,
        spouse_profit_yen: spouseProfitYen,
        primary_profit_yen: primaryProfitYen,
        corp_profit_yen: corpProfitYen,
        spouse_income_tax_yen: spouseIncomeTaxYen,
        spouse_resident_tax_yen: spouseResidentTaxYen,
        primary_tax_yen: primaryTaxYen,
        corp_tax_yen: corpTaxYen,
        total_tax_yen: totalTaxYen,
        combined_effective_tax_rate_pct: effectiveTaxPct,
        marginal_effective_tax_rate_pct: Math.max(0.5, Math.round(effectiveTaxPct * 0.25 * 100) / 100),
        combined_tax_and_social_burden_pct: Math.round((effectiveTaxPct + 11.4) * 100) / 100,
        post_tax_net_cashflow_man: postTaxCfMan,
        post_depreciation_net_cashflow_man: postDepCfMan,
        financing_warnings:
          age > lifespan
            ? ['法定耐用年数超過のため金融機関の融資期間短縮リスクあり']
            : [],
      },
      spouse_dependent_fit: null,
    };
  }

  // Spouse dependent fit mode for mansion / kodate
  const directExpensesYen = Math.round(annualRentYen * 0.24);
  const propertyKenpoProfitYen = Math.max(0, annualRentYen - directExpensesYen);
  const existingKenpoIncomeYen = 420_000;
  const projectedKenpoIncomeYen = existingKenpoIncomeYen + propertyKenpoProfitYen;
  const kenpoLimitYen = 1_300_000;
  const safeCeilingYen = 1_150_000;
  const remainingLimit = kenpoLimitYen - projectedKenpoIncomeYen;
  const remainingSafe = safeCeilingYen - projectedKenpoIncomeYen;
  const status: 'safe' | 'borderline' | 'exceeds' =
    remainingSafe >= 0 ? 'safe' : remainingLimit >= 0 ? 'borderline' : 'exceeds';

  return {
    mode: 'spouse_dependent_fit',
    asking_price_man: params.askingPriceMan,
    annual_rent_yen: annualRentYen,
    annual_noi_yen: annualNoiYen,
    depreciation: {
      struct_type: structCode,
      age,
      lifespan,
      building_ratio: buildingRatio,
      land_sekisan_ratio: 0.45,
      building_cost_yen: buildingCostYen,
      depreciation_years: depYears,
      annual_depreciation_yen: annualDepYen,
      loan_term_years: loanTermYears,
      dead_cross_year: Math.min(depYears, 12),
    },
    shared_scheme: null,
    spouse_dependent_fit: {
      property_gross_rent_yen: annualRentYen,
      property_direct_expenses_yen: directExpensesYen,
      property_kenpo_profit_yen: propertyKenpoProfitYen,
      existing_kenpo_income_yen: existingKenpoIncomeYen,
      projected_kenpo_income_yen: projectedKenpoIncomeYen,
      kenpo_limit_yen: kenpoLimitYen,
      safe_ceiling_yen: safeCeilingYen,
      remaining_before_limit_yen: remainingLimit,
      remaining_before_safe_yen: remainingSafe,
      depreciation_excluded_from_kenpo: true,
      status,
    },
  };
}
