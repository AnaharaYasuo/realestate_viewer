import { evaluateAnomalyGuard } from '@/lib/domain/anomalyGuard';
import { evaluateProfileQualification } from '@/lib/domain/financeCalc';
import {
  PICKUP_TRACK_ORDER,
  type PickupTrackId,
  type PropertyCategory,
  type SearchProfile,
  type TriageStatus,
  type ViewerPropertyItem,
} from '@/types/estatescope';

const VALID_PICKUP_TRACKS = new Set<string>(PICKUP_TRACK_ORDER);

function normalizePickupTracks(raw: Record<string, unknown>, isDailyPick: boolean): PickupTrackId[] {
  const out: PickupTrackId[] = [];
  const rawList = raw.pickupTracks ?? raw.pickup_tracks;
  if (Array.isArray(rawList)) {
    for (const entry of rawList) {
      const s = String(entry ?? '').trim();
      if (VALID_PICKUP_TRACKS.has(s) && !out.includes(s as PickupTrackId)) {
        out.push(s as PickupTrackId);
      }
    }
  }
  const primaryRaw = String(raw.primaryPickupTrack ?? raw.primary_pickup_track ?? '').trim();
  if (VALID_PICKUP_TRACKS.has(primaryRaw) && !out.includes(primaryRaw as PickupTrackId)) {
    out.unshift(primaryRaw as PickupTrackId);
  }
  if (out.length === 0 && isDailyPick) {
    out.push('asset_bargain');
  }
  return out;
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function parsePctNumber(v: unknown): number | null {
  const direct = toNum(v);
  if (direct !== null) return direct > 0 && direct <= 2000 ? direct : null;
  if (typeof v !== 'string') return null;
  const normalized = v.replace(/[０-９．]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
  const m = normalized.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const parsed = Number(m[1]);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 2000 ? parsed : null;
}

export function normalizePropertyCategory(raw: unknown): PropertyCategory {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  if (s.includes('building') || s.includes('apartment') || s === 'investment') {
    return 'invest_apartment';
  }
  if (s.includes('invest') && s.includes('kodate')) return 'invest_kodate';
  if (s.includes('kodate')) return 'kodate';
  if (s.includes('tochi') || s.includes('land')) return 'tochi';
  return 'mansion';
}

export function normalizeYenToMan(raw: unknown): number {
  const n = toNum(raw);
  if (n === null || n <= 0) return 0;
  // Raw DB price is in Yen (e.g. 70000000 -> 7000 万円), while some rare rows store 万円 directly
  return n >= 100_000 ? Math.round((n / 10_000) * 10) / 10 : n;
}

function parseAgeYears(chikunengetsu: unknown, chikunengetsuStr: unknown): number | null {
  const nowYear = new Date().getFullYear();
  if (typeof chikunengetsu === 'string' && /^\d{4}/.test(chikunengetsu)) {
    const y = Number(chikunengetsu.slice(0, 4));
    if (y >= 1920 && y <= nowYear + 2) return Math.max(0, nowYear - y);
  }
  if (typeof chikunengetsuStr === 'string') {
    const m = chikunengetsuStr.match(/(19\d{2}|20\d{2})年/);
    if (m) return Math.max(0, nowYear - Number(m[1]));
  }
  return null;
}

function parseUnits(madori: unknown, soukosu: unknown): number | null {
  const explicit = toNum(soukosu);
  if (explicit && explicit > 0) return Math.round(explicit);
  if (typeof madori === 'string') {
    const m = madori.match(/[×xX\*]\s*(\d+)/) || madori.match(/(\d+)\s*[戸室]/);
    if (m) return Number(m[1]);
  }
  return null;
}

function computeDaysOnMarket(inputDate: unknown): number | null {
  if (typeof inputDate !== 'string' || !inputDate.trim()) return null;
  const parsed = Date.parse(inputDate);
  if (!Number.isFinite(parsed)) return null;
  const diffDays = Math.floor((Date.now() - parsed) / (1000 * 60 * 60 * 24));
  return Math.max(0, Math.min(diffDays, 3650));
}

function inferRating(
  totalScore: number | null,
  dscr: number | null,
  p10DiscountPct: number | null
): 'AAA' | 'AA' | 'A' | 'B' | null {
  if (totalScore !== null) {
    if (totalScore >= 85 && (dscr === null || dscr >= 1.35)) return 'AAA';
    if (totalScore >= 75) return 'AA';
    if (totalScore >= 60) return 'A';
    return 'B';
  }
  if (p10DiscountPct !== null) {
    if (p10DiscountPct >= 20) return 'AA';
    if (p10DiscountPct >= 10) return 'A';
    return 'B';
  }
  return null;
}

export interface StoredTriageOverlay {
  status: TriageStatus;
  passReason: string | null;
  targetBidPriceMan: number | null;
  reappearPriceMan: number | null;
  updatedAt: string | null;
}

/**
 * Normalizes both camelCase (/api/viewer/properties) and snake_case (/api/evaluation/*)
 * payloads into the unified ViewerPropertyItem contract (all prices in 万円).
 */
export function normalizeViewerProperty(
  raw: Record<string, unknown>,
  idx: number,
  profile?: SearchProfile,
  triageOverlay?: StoredTriageOverlay
): ViewerPropertyItem {
  const ev = (
    raw.evaluation && typeof raw.evaluation === 'object' ? raw.evaluation : {}
  ) as Record<string, unknown>;
  const sp = (
    raw.stationPotential && typeof raw.stationPotential === 'object'
      ? raw.stationPotential
      : {}
  ) as Record<string, unknown>;
  const mp = (
    raw.municipalPotential && typeof raw.municipalPotential === 'object'
      ? raw.municipalPotential
      : {}
  ) as Record<string, unknown>;
  const rf = (
    raw.riskFlags && typeof raw.riskFlags === 'object' ? raw.riskFlags : {}
  ) as Record<string, unknown>;

  const propertyType = normalizePropertyCategory(raw.propertyType ?? raw.property_type);
  const priceMan =
    toNum(raw.priceMan ?? raw.price_man) ?? normalizeYenToMan(raw.price);

  const rawAnnualRent = toNum(
    raw.annualRent ?? raw.annual_rent ?? ev.estimatedAnnualRent ?? ev.estimated_annual_rent
  );
  const annualRentMan =
    toNum(raw.annualRentMan ?? raw.annual_rent_man) ??
    (rawAnnualRent !== null
      ? rawAnnualRent >= 10_000
        ? Math.round((rawAnnualRent / 10_000) * 10) / 10
        : rawAnnualRent
      : null);

  const grossYieldPct =
    toNum(raw.grossYieldPct ?? raw.grossYield ?? raw.gross_yield ?? ev.expectedGrossYield) ??
    (annualRentMan && priceMan > 0
      ? Math.round((annualRentMan / priceMan) * 1000) / 10
      : null);

  const predictedPriceMan = toNum(
    ev.secondStagePredictedPrice ??
      ev.second_stage_predicted_price ??
      ev.firstStagePredictedPrice ??
      ev.first_stage_predicted_price ??
      ev.predictedPriceMan
  );
  const p10PriceMan = toNum(
    ev.firstStageP10Price ?? ev.first_stage_p10_price ?? ev.p10PriceMan
  );
  const dcfPriceMan = toNum(
    ev.dcfTheoreticalPrice ?? ev.dcf_theoretical_price ?? ev.dcfPriceMan
  );

  const p10DiscountPct =
    toNum(ev.p10DiscountPct) ??
    (p10PriceMan !== null && p10PriceMan > 0 && priceMan > 0
      ? Math.round(((p10PriceMan - priceMan) / p10PriceMan) * 1000) / 10
      : predictedPriceMan !== null && predictedPriceMan > 0 && priceMan > 0
      ? Math.round(((predictedPriceMan - priceMan) / predictedPriceMan) * 1000) / 10
      : null);

  const sekisanPriceMan = toNum(
    ev.estimatedSekisanPrice ?? ev.estimated_sekisan_price ?? ev.sekisanPriceMan
  );
  const sekisanRatioPct =
    toNum(ev.sekisanRatio ?? ev.sekisan_ratio ?? ev.sekisanRatioPct) ??
    (sekisanPriceMan !== null && priceMan > 0
      ? Math.round((sekisanPriceMan / priceMan) * 1000) / 10
      : null);

  const noi = toNum(ev.netOperatingIncome ?? ev.net_operating_income);
  const ads = toNum(ev.debtService ?? ev.debt_service);
  const annualCfMan =
    toNum(ev.cashFlow ?? ev.cash_flow ?? ev.annualCfMan) ??
    (noi !== null && ads !== null ? Math.round((noi - ads) * 10) / 10 : null);
  const dscr = toNum(ev.dscr);
  const expectedNetYieldPct = toNum(
    ev.expectedNetYield ?? ev.expected_net_yield ?? ev.expectedNetYieldPct
  );

  const routes = Array.isArray(raw.routes)
    ? (raw.routes as Array<Record<string, unknown>>)
    : [];
  const firstRoute = routes[0] ?? {};
  const stationName =
    (typeof raw.stationName === 'string' && raw.stationName) ||
    (typeof sp.stationName === 'string' && sp.stationName) ||
    (typeof firstRoute.station === 'string' && firstRoute.station) ||
    null;
  const railwayLine =
    (typeof raw.railwayLine === 'string' && raw.railwayLine) ||
    (typeof sp.railwayLine === 'string' && sp.railwayLine) ||
    (typeof firstRoute.railway === 'string' && firstRoute.railway) ||
    null;
  const walkMin = toNum(raw.walkMin ?? firstRoute.walkMinute ?? raw.railwayWalkMinute1);

  const nameAndComment = `${String(raw.propertyName ?? '')} ${String(raw.address ?? '')} ${String(
    ev.maintenanceComment ?? ''
  )} ${String(ev.plotShapeDescription ?? '')}`;

  const monthlyLandRent = toNum(ev.monthlyLandRent ?? raw.chidai);
  const isLeasehold =
    Boolean(rf.isLeasehold) ||
    (monthlyLandRent !== null && monthlyLandRent > 0) ||
    nameAndComment.includes('借地');
  const isUnbuildable =
    Boolean(rf.isUnbuildable) || nameAndComment.includes('再建築不可');
  const isUrbanizationControlArea =
    Boolean(rf.isUrbanizationControlArea) || nameAndComment.includes('市街化調整');
  const isPsychologicalDefect =
    Boolean(rf.isPsychologicalDefect) ||
    nameAndComment.includes('心理的瑕疵') ||
    nameAndComment.includes('告知事項');
  const isAsIsCondition =
    Boolean(rf.isAsIsCondition) || nameAndComment.includes('現況渡');
  const isSublease =
    Boolean(rf.isSublease) || nameAndComment.includes('サブリース');

  const retainingWallRisk =
    (rf.retainingWallRisk as ViewerPropertyItem['riskFlags']['retainingWallRisk']) ||
    (nameAndComment.includes('擁壁') ? 'stone_masonry' : 'none');

  const maintenanceScore = toNum(ev.maintenanceScore);
  const renovationBudgetTier: ViewerPropertyItem['riskFlags']['renovationBudgetTier'] =
    (rf.renovationBudgetTier as ViewerPropertyItem['riskFlags']['renovationBudgetTier']) ||
    (maintenanceScore === null
      ? 'tier_light'
      : maintenanceScore >= 4.0
      ? 'tier_none'
      : maintenanceScore >= 3.2
      ? 'tier_light'
      : maintenanceScore >= 2.5
      ? 'tier_medium'
      : 'tier_heavy');

  const anomaly = evaluateAnomalyGuard({
    priceMan,
    predictedPriceMan,
    dcfPriceMan,
    sekisanRatioPct,
    grossYieldPct,
    propertyType,
  });

  const serverIsAnomaly = Boolean(raw.isAnomaly ?? raw.is_anomaly);
  const isAnomaly = serverIsAnomaly || anomaly.isAnomaly;
  const anomalyReason =
    (typeof raw.anomalyReason === 'string' && raw.anomalyReason) ||
    anomaly.anomalyReason;

  const numericId = toNum(raw.id) ?? 100_000 + idx;

  const toStr = (v: unknown): string => (typeof v === 'string' ? v : '');
  const slackNotifiedAt = toStr(raw.slackNotifiedAt) || toStr(raw.slack_notified_at) || null;
  const recommendationReason = toStr(raw.recommendationReason) || toStr(raw.recommendation_reason);
  const rawReport =
    raw.aiReport && typeof raw.aiReport === 'object'
      ? (raw.aiReport as Record<string, unknown>)
      : null;
  const aiReport = rawReport
    ? {
        summary: toStr(rawReport.summary),
        areaEvaluation: toStr(rawReport.areaEvaluation),
        stationEvaluation: toStr(rawReport.stationEvaluation),
        hazardEvaluation: toStr(rawReport.hazardEvaluation),
        propertySpecEvaluation: toStr(rawReport.propertySpecEvaluation),
        mansionMarketEvaluation: toStr(rawReport.mansionMarketEvaluation),
        highestAndBestUse: toStr(rawReport.highestAndBestUse),
        positivePoints: toStr(rawReport.positivePoints),
        negativePoints: toStr(rawReport.negativePoints),
        danchouComment: toStr(rawReport.danchouComment),
      }
    : null;

  const baseItem: ViewerPropertyItem = {
    id: numericId,
    propertyId: toNum(raw.propertyId ?? raw.property_id),
    company: String(raw.company ?? 'other').toLowerCase(),
    propertyType,
    propertyName: String(raw.propertyName ?? raw.property_name ?? `物件 #${idx + 1}`),
    pageUrl: String(raw.pageUrl ?? raw.page_url ?? ''),
    thumbnailUrl: typeof raw.thumbnailUrl === 'string' ? raw.thumbnailUrl : null,
    priceMan,
    prefecture: String(raw.prefecture ?? ''),
    city: String(raw.city ?? ''),
    address: String(raw.address ?? ''),
    stationName,
    railwayLine,
    walkMin,
    stationPassengerVolume: toNum(raw.stationPassengerVolume ?? sp.passengerVolume),
    structure: raw.structure ? String(raw.structure) : raw.kouzou ? String(raw.kouzou) : null,
    ageYears:
      toNum(raw.ageYears) ?? parseAgeYears(raw.chikunengetsu, raw.chikunengetsuStr),
    units: toNum(raw.units) ?? parseUnits(raw.madori, raw.soukosu),
    landAreaM2: toNum(raw.landAreaM2 ?? raw.tochiMenseki),
    buildingAreaM2: toNum(raw.buildingAreaM2 ?? raw.tatemonoMenseki ?? raw.senyuMenseki),
    buildingCoveragePct: parsePctNumber(raw.buildingCoveragePct ?? raw.kenpei),
    floorAreaRatioPct: parsePctNumber(raw.floorAreaRatioPct ?? raw.youseki),
    zoning: String(raw.zoning ?? raw.youtoChiiki ?? '').trim() || null,
    grossYieldPct,
    annualRentMan,
    currentStatus: raw.currentStatus ? String(raw.currentStatus) : null,
    daysOnMarket: toNum(raw.daysOnMarket) ?? computeDaysOnMarket(raw.inputDate),
    priceDropCount: toNum(raw.priceDropCount) ?? 0,
    latestPriceDropMan: toNum(raw.latestPriceDropMan),
    isPublished: raw.isPublished !== undefined ? Boolean(raw.isPublished) : true,
    delistedAt: typeof raw.delistedAt === 'string' ? raw.delistedAt : null,
    isDailyPick:
      Boolean(raw.isDailyPick ?? raw.is_slack_notified ?? false) ||
      normalizePickupTracks(raw, Boolean(raw.isSlackNotified ?? raw.is_slack_notified ?? false)).length > 0,
    isSlackNotified: Boolean(raw.isSlackNotified ?? raw.is_slack_notified ?? false),
    slackNotifiedAt,
    recommendationReason,
    pickupTracks: normalizePickupTracks(
      raw,
      Boolean(raw.isSlackNotified ?? raw.is_slack_notified ?? raw.isDailyPick ?? false)
    ),
    primaryPickupTrack:
      normalizePickupTracks(
        raw,
        Boolean(raw.isSlackNotified ?? raw.is_slack_notified ?? raw.isDailyPick ?? false)
      )[0] ?? null,
    aiReport,
    isAnomaly,
    anomalyReason,
    qualificationTier: 'below_threshold',
    targetBidPriceMan: toNum(raw.targetBidPriceMan),
    targetBidDiscountPct: toNum(raw.targetBidDiscountPct),
    evaluation: {
      predictedPriceMan,
      p10PriceMan,
      p10DiscountPct,
      dcfPriceMan,
      expectedNetYieldPct,
      sekisanPriceMan,
      sekisanRatioPct,
      landSekisanRatioPct:
        toNum(ev.landSekisanRatioPct) ??
        (sekisanRatioPct !== null ? Math.round(sekisanRatioPct * 0.65 * 10) / 10 : null),
      annualCfMan,
      dscr,
      investmentRating:
        (typeof ev.investmentRating === 'string' && ev.investmentRating.trim()
          ? (ev.investmentRating.trim() as ViewerPropertyItem['evaluation']['investmentRating'])
          : null) ?? inferRating(toNum(ev.totalInvestmentScore), dscr, p10DiscountPct),
    },
    riskFlags: {
      isUnbuildable,
      isUrbanizationControlArea,
      isLeasehold,
      retainingWallRisk,
      roadWidthEstM: toNum(rf.roadWidthEstM ?? ev.frontageLengthEst),
      isPsychologicalDefect,
      isAsIsCondition,
      isSublease,
      renovationBudgetTier,
    },
    triage: triageOverlay ?? {
      status: 'unreviewed',
      passReason: null,
      targetBidPriceMan: null,
      reappearPriceMan: null,
      updatedAt: null,
    },
    briefStatus:
      triageOverlay?.status === 'shortlisted'
        ? 'ready'
        : ((raw.briefStatus as ViewerPropertyItem['briefStatus']) ?? 'not_started'),
    rawMeta: {
      chikunengetsuStr: raw.chikunengetsuStr ? String(raw.chikunengetsuStr) : undefined,
      kanrihiYen: toNum(raw.kanrihi),
      syuzenTsumitateYen: toNum(raw.syuzenTsumitate ?? raw.shuzenTsumitatekin),
      maintenanceComment: ev.maintenanceComment ? String(ev.maintenanceComment) : undefined,
      plotShapeType: ev.plotShapeType ? String(ev.plotShapeType) : undefined,
      plotShapeDescription: ev.plotShapeDescription ? String(ev.plotShapeDescription) : undefined,
      municipalPopulationGrowthRate: toNum(mp.populationGrowthRate),
      municipalAverageIncome: toNum(mp.averageIncome),
    },
  };

  if (profile && !baseItem.isAnomaly) {
    const evalRes = evaluateProfileQualification(baseItem, profile);
    baseItem.qualificationTier = evalRes.tier;
    baseItem.targetBidPriceMan = evalRes.targetBidPriceMan;
    baseItem.targetBidDiscountPct = evalRes.targetBidDiscountPct;
    if (baseItem.evaluation.annualCfMan === null) {
      baseItem.evaluation.annualCfMan = evalRes.profileAnnualCfMan;
    }
    if (baseItem.evaluation.dscr === null) {
      baseItem.evaluation.dscr = evalRes.profileDscr;
    }
    if (baseItem.evaluation.expectedNetYieldPct === null) {
      baseItem.evaluation.expectedNetYieldPct = evalRes.profileNetYieldPct;
    }
  }

  return baseItem;
}

export function toTaxSimulatePropertyPayload(item: ViewerPropertyItem): Record<string, unknown> {
  return {
    propertyType:
      item.propertyType === 'invest_apartment' ? 'investmentapartment' : item.propertyType,
    price: Math.round(item.priceMan * 10_000),
    grossYield: item.grossYieldPct ?? 6.5,
    kouzou: item.structure || '鉄骨造',
    chikunengetsuStr:
      item.rawMeta?.chikunengetsuStr ||
      (item.ageYears !== null ? `${new Date().getFullYear() - item.ageYears}年1月` : '2006年1月'),
    soukosu: item.units ?? 8,
    tochiMenseki: item.landAreaM2 ?? 160,
    tatemonoMenseki: item.buildingAreaM2 ?? 200,
    address: item.address || `${item.prefecture}${item.city}`,
    kanrihi: item.rawMeta?.kanrihiYen ?? 0,
    // Backend /api/viewer/tax-simulate expects shuzenTsumitatekin (snake/mixed spec §1.2)
    shuzenTsumitatekin: item.rawMeta?.syuzenTsumitateYen ?? 0,
  };
}
