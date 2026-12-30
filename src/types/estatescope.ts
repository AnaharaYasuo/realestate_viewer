export type EstateScopeRole = 'guest' | 'member' | 'owner';

export type PickupTrackId =
  | 'asset_bargain'
  | 'high_cf'
  | 'sekisan_over'
  | 'price_drop';

export const PICKUP_TRACK_ORDER: readonly PickupTrackId[] = [
  'asset_bargain',
  'high_cf',
  'sekisan_over',
  'price_drop',
] as const;

export const PICKUP_TRACK_META: Record<
  PickupTrackId,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
    activeChipClass: string;
    inactiveChipClass: string;
  }
> = {
  asset_bargain: {
    label: '資産割安',
    shortLabel: '資産割安',
    description: '市場予測価格・P10下限予測に対して割安なキャピタルゲイン重視物件',
    badgeClass: 'bg-[#f0f9ff] border-[#00428c] text-[#00428c]',
    activeChipClass: 'bg-[#00428c] border-[#00428c] text-white',
    inactiveChipClass: 'bg-white border-[#00428c] text-[#00428c] hover:bg-[#f0f9ff]',
  },
  high_cf: {
    label: '高CF・高利回り',
    shortLabel: '高CF・高利回り',
    description: '実質利回り・DSCR・年間CFまたはDCF収益還元が突出するインカム重視物件',
    badgeClass: 'bg-[#e6f5ec] border-[#115a36] text-[#115a36]',
    activeChipClass: 'bg-[#115a36] border-[#115a36] text-white',
    inactiveChipClass: 'bg-white border-[#115a36] text-[#115a36] hover:bg-[#e6f5ec]',
  },
  sekisan_over: {
    label: '積算オーバー',
    shortLabel: '積算オーバー',
    description: '推定積算比率100%超で担保余力・土地値防衛力が高い融資拡大向け物件',
    badgeClass: 'bg-[#f1eafa] border-[#5109ad] text-[#5109ad]',
    activeChipClass: 'bg-[#5109ad] border-[#5109ad] text-white',
    inactiveChipClass: 'bg-white border-[#5109ad] text-[#5109ad] hover:bg-[#f1eafa]',
  },
  price_drop: {
    label: '値下げ・指値チャンス',
    shortLabel: '値下げ・指値',
    description: '複数回/大幅値下げ済みで仮指値により割安・高CF準合格水準に達する交渉チャンス物件',
    badgeClass: 'bg-[#fbf5e0] border-[#8b3200] text-[#8b3200]',
    activeChipClass: 'bg-[#8b3200] border-[#8b3200] text-white',
    inactiveChipClass: 'bg-white border-[#8b3200] text-[#8b3200] hover:bg-[#fbf5e0]',
  },
};

export type OfficialChannelId =
  | 'daily_picks'
  | 'all'
  | 'p10_bargains'
  | 'price_drops'
  | 'kanto_core'
  | 'invest_apartment'
  | 'high_yield_vintage';

export interface AiMultiFacetedReport {
  summary: string;
  areaEvaluation: string;
  stationEvaluation: string;
  hazardEvaluation: string;
  propertySpecEvaluation: string;
  mansionMarketEvaluation: string;
  highestAndBestUse: string;
  positivePoints: string;
  negativePoints: string;
  danchouComment: string;
}

export type FeedDensity = 'card' | 'row';

export type PropertyCategory =
  | 'invest_apartment'
  | 'invest_kodate'
  | 'mansion'
  | 'kodate'
  | 'tochi';

export type TriageStatus = 'unreviewed' | 'shortlisted' | 'watching' | 'passed';
export type QualificationTier = 'exact_pass' | 'near_pass' | 'below_threshold';
export type SecondOpinionVerdict = 'buy_now' | 'buy_with_bid' | 'pass';
export type BriefGenerationStatus = 'not_started' | 'queued' | 'ready' | 'failed';
export type PassReasonCode =
  | 'yield_low'
  | 'location_weak'
  | 'risk_defect'
  | 'overpriced'
  | 'finance_hard'
  | 'other';

export interface SearchProfile {
  id: string;
  name: string;
  isDefault: boolean;
  constraints: {
    prefectures: string[];
    cities?: string[];
    propertyTypes: PropertyCategory[];
    maxPriceMan: number;
    minPriceMan?: number;
    minUnits?: number;
    maxWalkMin?: number;
    maxAgeYears?: number;
    structures?: ('RC' | 'SRC' | 'S' | 'W')[];
    excludeUnbuildable: boolean;
    excludeLeasehold: boolean;
    excludeRetainingWall: boolean;
    minRoadWidthM?: number;
  };
  financing: {
    downPaymentRatio: number;
    interestRate: number;
    loanTermYears?: number | null;
    taxProfileOverride?: Record<string, unknown>;
  };
  criteria: {
    minNetYieldPct: number;
    minAnnualCfMan: number;
    minDscr: number;
    minSekisanRatioPct?: number;
    discountRangePct: [number, number];
    nearPassBidGapPct: number;
  };
}

export interface ViewerPropertyItem {
  id: number;
  propertyId: number | null;
  company: string;
  propertyType: PropertyCategory | string;
  propertyName: string;
  pageUrl: string;
  thumbnailUrl?: string | null;
  priceMan: number;
  prefecture: string;
  city: string;
  address: string;
  stationName: string | null;
  railwayLine: string | null;
  walkMin: number | null;
  stationPassengerVolume: number | null;
  structure: string | null;
  ageYears: number | null;
  units: number | null;
  landAreaM2: number | null;
  buildingAreaM2: number | null;
  buildingCoveragePct?: number | null;
  floorAreaRatioPct?: number | null;
  zoning?: string | null;
  grossYieldPct: number | null;
  annualRentMan: number | null;
  currentStatus: string | null;
  daysOnMarket: number | null;
  priceDropCount: number;
  latestPriceDropMan: number | null;
  isPublished: boolean;
  delistedAt: string | null;
  isDailyPick?: boolean;
  isSlackNotified?: boolean;
  slackNotifiedAt?: string | null;
  recommendationReason?: string;
  pickupTracks?: PickupTrackId[];
  primaryPickupTrack?: PickupTrackId | null;
  aiReport?: AiMultiFacetedReport | null;
  isAnomaly: boolean;
  anomalyReason: string | null;
  qualificationTier: QualificationTier;
  targetBidPriceMan: number | null;
  targetBidDiscountPct: number | null;
  evaluation: {
    predictedPriceMan: number | null;
    p10PriceMan: number | null;
    p10DiscountPct: number | null;
    dcfPriceMan: number | null;
    expectedNetYieldPct: number | null;
    sekisanPriceMan: number | null;
    sekisanRatioPct: number | null;
    landSekisanRatioPct: number | null;
    annualCfMan: number | null;
    dscr: number | null;
    investmentRating: 'S' | 'AAA' | 'AA' | 'A' | 'B' | 'C' | null;
  };
  dcfBreakdown?: DcfBreakdown | null;
  riskFlags: {
    isUnbuildable: boolean;
    isUrbanizationControlArea: boolean;
    isLeasehold: boolean;
    retainingWallRisk: 'none' | 'rc_legal' | 'stone_masonry' | 'two_tier_illegal';
    roadWidthEstM: number | null;
    isPsychologicalDefect: boolean;
    isAsIsCondition: boolean;
    isSublease: boolean;
    renovationBudgetTier:
      | 'tier_none'
      | 'tier_light'
      | 'tier_medium'
      | 'tier_heavy'
      | 'tier_full';
  };
  triage: {
    status: TriageStatus;
    passReason: string | null;
    targetBidPriceMan: number | null;
    reappearPriceMan: number | null;
    updatedAt: string | null;
  };
  briefStatus: BriefGenerationStatus;
  rawMeta?: {
    chikunengetsuStr?: string;
    kanrihiYen?: number | null;
    syuzenTsumitateYen?: number | null;
    maintenanceComment?: string;
    plotShapeType?: string;
    plotShapeDescription?: string;
    municipalPopulationGrowthRate?: number | null;
    municipalAverageIncome?: number | null;
  };
}

export interface PropertyFeedResponse {
  items: ViewerPropertyItem[];
  nextCursor: string | null;
  summary: {
    unreviewedCount: number;
    priceDroppedCount: number;
    nearPassCount: number;
    quarantinedAnomalyCount: number;
    dailyPicksCount?: number;
    todayDailyPicksCount?: number;
    latestSlackNotifiedAt?: string | null;
    pickupTrackCounts?: Partial<Record<PickupTrackId, number>>;
  };
  syncedAt: string;
}

export interface PropertyCountResponse {
  exactPassCount: number;
  nearPassCount: number;
  quarantinedAnomalyCount: number;
  totalActiveMarketCount: number;
}

export interface TriageUpdateRequest {
  status: TriageStatus;
  passReason?: PassReasonCode;
  passReasonMemo?: string;
  targetBidPriceMan?: number | null;
  reappearPriceMan?: number | null;
  triggerAiBrief?: boolean;
}

export interface AiInvestmentBrief {
  evaluationId: number;
  status: BriefGenerationStatus;
  verdict: SecondOpinionVerdict;
  priorityRankReason: string;
  targetBidPriceMan: number;
  discountGrounds: string;
  landmineHypotheses: string[];
  brokerQuestions: string[];
  exitStrategy: string;
  danchouComment: string;
  generatedAt: string;
}

export interface PropertyNote {
  id: string;
  evaluationId: number;
  category: 'broker_reply' | 'site_visit' | 'bank_consult' | 'general';
  body: string;
  createdAt: string;
}

export interface TaxProfileSchemaGroup {
  id: string;
  label_ja: string;
  description?: string;
}

export interface TaxProfileSchemaField {
  key: string;
  group: string;
  label_ja: string;
  input_type: 'percent' | 'integer' | 'currency' | 'boolean' | 'number';
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  default: number | boolean;
  description?: string;
}

export interface TaxProfileSchemaResponse {
  schema: {
    version: string;
    groups: TaxProfileSchemaGroup[];
    fields: TaxProfileSchemaField[];
  };
  profile: Record<string, Record<string, unknown>>;
}

export interface TaxSimulateRequest {
  property: Record<string, unknown>;
  asking_price_man: number;
  annual_rent_man: number;
  building_ratio_override?: number | null;
  depreciation_years_override?: number | null;
  profile_override?: Record<string, unknown>;
}

export interface SharedApartmentSchemeResult {
  required_spouse_equity_man: number;
  primary_loan_man: number;
  corp_loan_man: number;
  primary_achieves_business_scale: boolean;
  spouse_achieves_business_scale: boolean;
  total_pre_deduction_profit_yen: number;
  spouse_profit_yen: number;
  primary_profit_yen: number;
  corp_profit_yen: number;
  spouse_income_tax_yen: number;
  spouse_resident_tax_yen: number;
  primary_tax_yen: number;
  corp_tax_yen: number;
  total_tax_yen: number;
  combined_effective_tax_rate_pct: number;
  marginal_effective_tax_rate_pct: number;
  combined_tax_and_social_burden_pct: number;
  post_tax_net_cashflow_man: number;
  post_depreciation_net_cashflow_man: number;
  financing_warnings: string[];
}

export interface SpouseDependentFitResult {
  property_gross_rent_yen: number;
  property_direct_expenses_yen: number;
  property_kenpo_profit_yen: number;
  existing_kenpo_income_yen: number;
  projected_kenpo_income_yen: number;
  kenpo_limit_yen: number;
  safe_ceiling_yen: number;
  remaining_before_limit_yen: number;
  remaining_before_safe_yen: number;
  depreciation_excluded_from_kenpo: boolean;
  status: 'safe' | 'borderline' | 'exceeds';
}

export interface TaxSimulationResult {
  mode: 'shared_apartment_scheme' | 'spouse_dependent_fit';
  asking_price_man: number;
  annual_rent_yen: number;
  annual_noi_yen: number;
  depreciation: {
    struct_type: string;
    age: number;
    lifespan: number;
    building_ratio: number;
    land_sekisan_ratio?: number | null;
    building_cost_yen: number;
    depreciation_years: number;
    annual_depreciation_yen: number;
    loan_term_years: number;
    dead_cross_year: number | null;
  };
  shared_scheme: SharedApartmentSchemeResult | null;
  spouse_dependent_fit: SpouseDependentFitResult | null;
}

export interface TaxSimulateResponse {
  simulation: TaxSimulationResult;
  profile: Record<string, Record<string, unknown>>;
}

export interface SecondOpinionResult {
  source: 'url' | 'manual';
  dataSource: string;
  propertyName: string;
  pageUrl: string;
  propertyType: PropertyCategory;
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
  verdict: SecondOpinionVerdict;
  verdictSummary: string;
  targetBidPriceMan: number;
  targetBidDiscountPct: number | null;
  landmineHypotheses: string[];
  brokerQuestions: string[];
  taxSimulation: TaxSimulationResult | null;
  linkedProperty: ViewerPropertyItem;
}

export const PROPERTY_CATEGORY_LABELS: Record<PropertyCategory, string> = {
  invest_apartment: '一棟アパート・収益',
  invest_kodate: '投資用戸建',
  mansion: '区分マンション',
  kodate: '戸建',
  tochi: '土地',
};

export const PASS_REASON_LABELS: Record<PassReasonCode, string> = {
  yield_low: '利回り不足',
  location_weak: 'エリア・立地弱め',
  risk_defect: 'ワケあり・地雷',
  overpriced: '価格が高すぎる',
  finance_hard: '融資がつきにくい',
  other: 'その他',
};

export const NOTE_CATEGORY_LABELS: Record<PropertyNote['category'], string> = {
  broker_reply: '仲介回答',
  site_visit: '現地確認',
  bank_consult: '銀行相談',
  general: '所感メモ',
};

export type FilterCategoryKey =
  | 'invest_apartment'
  | 'invest_kodate'
  | 'mansion'
  | 'kodate'
  | 'tochi';

export interface CommonFilterSettings {
  lookback_days: number;
  min_discount_pct: number;
  max_realistic_discount_pct: number;
  max_realistic_valuation_ratio: number;
  max_walk_minutes: number;
  min_station_passenger_volume: number;
  min_road_width_m: number;
  exclude_already_reported: boolean;
  exclude_leasehold: boolean;
  exclude_non_rebuildable: boolean;
  exclude_missing_road_frontage: boolean;
  exclude_narrow_road: boolean;
  exclude_retaining_wall: boolean;
  exclude_urbanization_control_area: boolean;
  exclude_severe_cliff_or_hazard: boolean;
  exclude_rural_area: boolean;
  exclude_bus_access: boolean;
  excluded_prefectures: string[];
}

export interface CategoryFilterSettings {
  enabled: boolean;
  stage1_quota: number;
  stage2_quota: number;
  min_units: number | null;
  max_units?: number | null;
  require_units_known: boolean;
  min_price_man: number | null;
  max_price_man: number | null;
  max_price_inclusive: boolean;
  min_area_per_unit_m2?: number | null;
  max_area_per_unit_m2?: number | null;
  min_gross_yield_pct?: number | null;
  max_gross_yield_pct?: number | null;
  max_building_age_years?: number | null;
  min_area_m2?: number | null;
  max_area_m2?: number | null;
  min_land_area_m2?: number | null;
  max_land_area_m2?: number | null;
  max_monthly_fixed_cost_yen?: number | null;
  min_maguchi_m?: number | null;
}

export interface TrackFilterSettings {
  enabled: boolean;
  site_top_percentile?: number;
  stage1_quota: number;
  stage2_quota: number;
  min_net_yield_apartment_pct?: number | null;
  min_net_yield_kodate_pct?: number | null;
  max_realistic_net_yield_pct?: number | null;
  min_dscr?: number | null;
  min_dcf_discount_pct?: number | null;
  min_sekisan_ratio_pct?: number | null;
  exclude_flagpole?: boolean;
  min_price_drop_count?: number | null;
  min_latest_drop_pct?: number | null;
  min_latest_drop_man?: number | null;
  min_days_on_market?: number | null;
  hypothetical_bid_discount_pct?: number | null;
  min_hypothetical_discount_pct?: number | null;
  min_hypothetical_net_yield_pct?: number | null;
  min_hypothetical_dscr?: number | null;
}

export interface RecommendationFilterConfig {
  common: CommonFilterSettings;
  categories: Record<FilterCategoryKey, CategoryFilterSettings>;
  tracks?: Partial<Record<PickupTrackId, TrackFilterSettings>>;
}

export interface FilterSchemaField {
  key: string;
  label: string;
  type: 'integer' | 'number' | 'boolean' | 'string_list';
  min?: number;
  max?: number;
  unit?: string;
  nullable?: boolean;
}

export interface RecommendationFiltersResponse {
  config_key: string;
  source: 'db' | 'default' | string;
  version: number;
  updated_at: string | null;
  updated_by: string;
  note: string;
  config: RecommendationFilterConfig;
  defaults: RecommendationFilterConfig;
  schema: {
    common: FilterSchemaField[];
    categories: Record<FilterCategoryKey, { label: string }>;
    category_fields: FilterSchemaField[];
    tracks?: Partial<Record<PickupTrackId, { label: string; description?: string }>>;
    track_fields?: FilterSchemaField[];
  };
}

export interface RecommendationFilterConflict {
  expected_version: number;
  actual_version: number;
  message: string;
}

export interface DcfYearlyCashFlow {
  year: number;
  gross_rent_man: number;
  vacancy_rate_pct: number;
  effective_rent_man: number;
  opex_man: number;
  capex_man: number;
  land_rent_man: number;
  ncf_man: number;
  discount_factor: number;
  pv_ncf_man: number;
}

export interface DcfLandResidualBasis {
  valuation_mode: 'mansion_land_share' | 'direct_land_appraisal';
  area_m2: number;
  area_is_estimated: boolean;
  mansion_land_share_ratio: number;
  effective_land_area_m2: number;
  avg_land_price_yen_m2: number;
  land_unit_price_man_per_m2: number;
  scale_discount: number;
  road_frontage_mult: number;
  rights_label: string;
  rights_ratio: number;
  unbuildable_discount: number;
  effective_land_price_multiplier: number;
  land_residual_man: number;
}

export interface DcfBuildingResidualBasis {
  valuation_mode:
    | 'depreciated_replacement'
    | 'demolition_cost'
    | 'mansion_zero_residual'
    | 'tochi_dev_new_build';
  structure: string;
  lifespan_years: number;
  current_age_years: number;
  age_at_year10_years: number;
  remaining_life_y10_years: number;
  remaining_ratio_y10: number;
  area_m2: number;
  area_is_estimated: boolean;
  replacement_unit_cost_man_per_m2: number;
  demolition_unit_cost_man_per_m2: number;
  min_demolition_cost_man: number;
  min_demolition_floor_applied: boolean;
  bldg_residual_y10_man: number;
  demolition_cost_man: number;
}

export interface DcfTerminalValueBreakdown {
  adopted_basis: 'income' | 'physical_floor';
  adopted_tv_man: number;
  discount_factor_y10: number;
  pv_terminal_man: number;
  year11_gross_rent_man: number;
  year11_vacancy_rate_pct: number;
  year11_ncf_man: number;
  exit_cap_rate_pct: number;
  exit_spread_pct: number;
  selling_cost_ratio_pct: number;
  income_tv_before_cost_man: number;
  income_tv_net_man: number;
  land_residual_man: number;
  bldg_residual_y10_man: number;
  demolition_cost_man: number;
  physical_floor_tv_net_man: number;
  physical_floor_haircut_ratio: number;
  physical_floor_haircut_tv_man: number;
  land_basis?: DcfLandResidualBasis | null;
  building_basis?: DcfBuildingResidualBasis | null;
}

export interface DcfBreakdown {
  dcf_theoretical_price_man: number;
  pv_ncf_total_man: number;
  pv_terminal_man: number;
  initial_capex_man: number;
  land_floor_fallback_applied: boolean;
  unbuildable_tochi_cap_applied: boolean;
  holding_years: number;
  expected_gross_yield_pct: number;
  expected_net_yield_pct: number;
  discount_rate_pct: number;
  discount_illiquidity_spread_pct: number;
  rent_decay_rate_pct: number;
  initial_vacancy_rate_pct: number;
  opex_ratio_pct: number;
  capex_ratio_pct: number;
  estimated_annual_rent_yen: number;
  estimated_annual_rent_man: number;
  annual_land_rent_man: number;
  terminal_value: DcfTerminalValueBreakdown;
  yearly_cash_flows: DcfYearlyCashFlow[];
  property_assumptions: Record<string, string | number | null | undefined>;
}

export interface DcfBreakdownResponse {
  success: boolean;
  evaluation_id: number;
  company: string;
  property_type: string;
  property_name: string;
  stored_dcf_theoretical_price_man: number | null;
  breakdown: DcfBreakdown;
}


