import type {
  SearchProfile,
  SecondOpinionResult,
  ViewerPropertyItem,
} from '@/types/estatescope';

export type ExternalAiProviderId = 'chatgpt' | 'perplexity' | 'claude' | 'grok';

export type ExternalAiTemplateId =
  | 'overall'
  | 'area_hazard'
  | 'negotiation'
  | 'bank_consult';

export interface ExternalAiProviderMeta {
  id: ExternalAiProviderId;
  name: string;
  actionLabel: string;
  badge: string;
  baseUrl: string;
  queryParam: string;
  recommendedFor?: ExternalAiTemplateId;
}

export interface ExternalAiTemplateMeta {
  id: ExternalAiTemplateId;
  shortLabel: string;
  title: string;
  description: string;
}

export interface ExternalAiPropertyContext {
  propertyName: string;
  address?: string | null;
  stationName?: string | null;
  walkMin?: number | null;
  askingPriceMan: number;
  annualRentMan?: number | null;
  grossYieldPct?: number | null;
  structure?: string | null;
  ageYears?: number | null;
  units?: number | null;
  landAreaM2?: number | null;
  buildingAreaM2?: number | null;
  buildingCoveragePct?: number | null;
  floorAreaRatioPct?: number | null;
  pageUrl?: string | null;
  predictedPriceMan?: number | null;
  p10PriceMan?: number | null;
  p10DiscountPct?: number | null;
  dcfPriceMan?: number | null;
  expectedNetYieldPct?: number | null;
  sekisanRatioPct?: number | null;
  /** Owner-exclusive diagnostic fields (omitted for Guest / Member sessions) */
  includeOwnerContext: boolean;
  targetBidPriceMan?: number | null;
  targetBidDiscountPct?: number | null;
  annualCfMan?: number | null;
  dscr?: number | null;
  interestRatePct?: number | null;
  downPaymentRatioPct?: number | null;
  loanTermYears?: number | null;
  landmineHypotheses?: string[];
  verdictLabel?: string | null;
}

export const EXTERNAL_AI_PROVIDERS: readonly ExternalAiProviderMeta[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    actionLabel: 'ChatGPT で相談',
    badge: '汎用・分析',
    baseUrl: 'https://chatgpt.com/',
    queryParam: 'q',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    actionLabel: 'Perplexity で裏取り',
    badge: 'Web検索特化',
    baseUrl: 'https://www.perplexity.ai/search',
    queryParam: 'q',
    recommendedFor: 'area_hazard',
  },
  {
    id: 'claude',
    name: 'Claude',
    actionLabel: 'Claude で相談',
    badge: '長文・構造化',
    baseUrl: 'https://claude.ai/new',
    queryParam: 'q',
  },
  {
    id: 'grok',
    name: 'Grok',
    actionLabel: 'Grok で相談',
    badge: 'リアルタイム',
    baseUrl: 'https://grok.com/',
    queryParam: 'q',
  },
] as const;

export const EXTERNAL_AI_TEMPLATES: readonly ExternalAiTemplateMeta[] = [
  {
    id: 'overall',
    shortLabel: '総合判定',
    title: '総合セカンドオピニオン（買い／指値／見送り）',
    description: '厳しめの不動産投資コンサル視点で価格妥当性・収益性・出口リスクを総合検証します。',
  },
  {
    id: 'area_hazard',
    shortLabel: 'エリア・ハザード裏取り',
    title: 'エリア需要・相場・ハザード裏取り',
    description: '最寄駅の賃貸需要・空室リスク・ハザードマップ・周辺再開発をWeb情報ベースで検証します。',
  },
  {
    id: 'negotiation',
    shortLabel: '指値・仲介交渉',
    title: '指値・仲介ヒアリング作戦立案',
    description: '懸念点や理論価格との乖離をもとに、値下げ交渉ロジックと仲介への確認質問を整理します。',
  },
  {
    id: 'bank_consult',
    shortLabel: '銀行持ち込み相談',
    title: '金融機関への融資相談メモ作成',
    description: '融資前提・収益性・担保評価の観点から、銀行担当者へ説明すべきポイントと想定質問を整理します。',
  },
] as const;

/** Safe maximum encoded URL length across browsers and AI web gateways. */
export const MAX_PRESET_URL_LENGTH = 3600;

function formatNum(val: number | null | undefined, suffix = ''): string | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return `${val.toLocaleString('ja-JP')}${suffix}`;
}

function formatSigned(val: number, digits: number, suffix: string): string {
  const sign = val >= 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}${suffix}`;
}

function formatStationText(
  stationName: string | null | undefined,
  walkMin: number | null | undefined,
  separator = ' '
): string | null {
  if (!stationName) return null;
  if (walkMin === null || walkMin === undefined) return stationName;
  return `${stationName}${separator}徒歩${walkMin}分`;
}

function collectPropertyLandmines(item: ViewerPropertyItem): string[] {
  const landmines: string[] = [];
  if (item.riskFlags.isUnbuildable) landmines.push('再建築不可・接道リスク');
  if (item.riskFlags.isLeasehold) landmines.push('借地権（地代・承諾料要確認）');
  if (item.riskFlags.retainingWallRisk !== 'none') landmines.push('擁壁・がけ条例リスク');
  if ((item.ageYears ?? 0) >= 28) landmines.push(`築${item.ageYears}年（大規模修繕履歴確認）`);
  if (item.riskFlags.isAsIsCondition) landmines.push('現況渡し・契約不適合免責');
  return landmines;
}

function extractOwnerFinancing(
  profile: SearchProfile | null | undefined
): Pick<
  ExternalAiPropertyContext,
  'interestRatePct' | 'downPaymentRatioPct' | 'loanTermYears'
> {
  if (!profile) {
    return { interestRatePct: null, downPaymentRatioPct: null, loanTermYears: null };
  }
  return {
    interestRatePct: Math.round(profile.financing.interestRate * 10000) / 100,
    downPaymentRatioPct: Math.round(profile.financing.downPaymentRatio * 100),
    loanTermYears: profile.financing.loanTermYears ?? null,
  };
}

export function buildExternalAiContextFromProperty(
  item: ViewerPropertyItem,
  profile: SearchProfile | null | undefined,
  includeOwnerContext: boolean
): ExternalAiPropertyContext {
  const ownerFields = includeOwnerContext
    ? {
        targetBidPriceMan: item.targetBidPriceMan,
        targetBidDiscountPct: item.targetBidDiscountPct,
        annualCfMan: item.evaluation.annualCfMan,
        dscr: item.evaluation.dscr,
        ...extractOwnerFinancing(profile),
        landmineHypotheses: collectPropertyLandmines(item),
      }
    : {
        targetBidPriceMan: null,
        targetBidDiscountPct: null,
        annualCfMan: null,
        dscr: null,
        interestRatePct: null,
        downPaymentRatioPct: null,
        loanTermYears: null,
        landmineHypotheses: undefined,
      };

  return {
    propertyName: item.propertyName,
    address: item.address || [item.prefecture, item.city].filter(Boolean).join(''),
    stationName: item.stationName,
    walkMin: item.walkMin,
    askingPriceMan: item.priceMan,
    annualRentMan: item.annualRentMan,
    grossYieldPct: item.grossYieldPct,
    structure: item.structure,
    ageYears: item.ageYears,
    units: item.units,
    landAreaM2: item.landAreaM2,
    buildingAreaM2: item.buildingAreaM2,
    buildingCoveragePct: item.buildingCoveragePct ?? null,
    floorAreaRatioPct: item.floorAreaRatioPct ?? null,
    pageUrl: item.pageUrl,
    predictedPriceMan: item.evaluation.predictedPriceMan,
    p10PriceMan: item.evaluation.p10PriceMan,
    p10DiscountPct: item.evaluation.p10DiscountPct,
    dcfPriceMan: item.evaluation.dcfPriceMan,
    expectedNetYieldPct: item.evaluation.expectedNetYieldPct,
    sekisanRatioPct: item.evaluation.sekisanRatioPct,
    includeOwnerContext,
    ...ownerFields,
  };
}

export function buildExternalAiContextFromSecondOpinion(
  result: SecondOpinionResult,
  profile: SearchProfile | null | undefined
): ExternalAiPropertyContext {
  const verdictMap: Record<SecondOpinionResult['verdict'], string> = {
    buy_now: '即買付検討（基準達成）',
    buy_with_bid: '指値前提で検討',
    pass: '見送り推奨',
  };
  const linked = result.linkedProperty;
  return {
    propertyName: result.propertyName,
    address: result.address,
    stationName: linked?.stationName || result.stationSummary || null,
    walkMin: linked?.walkMin ?? null,
    askingPriceMan: result.askingPriceMan,
    annualRentMan: result.annualRentMan,
    grossYieldPct: result.expectedGrossYieldPct ?? linked?.grossYieldPct ?? null,
    structure: result.structure,
    ageYears: result.ageYears,
    units: result.units ?? linked?.units ?? null,
    landAreaM2: linked?.landAreaM2 ?? null,
    buildingAreaM2: linked?.buildingAreaM2 ?? null,
    buildingCoveragePct: linked?.buildingCoveragePct ?? null,
    floorAreaRatioPct: linked?.floorAreaRatioPct ?? null,
    pageUrl: result.pageUrl || linked?.pageUrl || null,
    predictedPriceMan: result.predictedPriceMan,
    p10PriceMan: linked?.evaluation.p10PriceMan ?? null,
    p10DiscountPct: linked?.evaluation.p10DiscountPct ?? null,
    dcfPriceMan: result.dcfPriceMan,
    expectedNetYieldPct:
      result.expectedNetYieldPct ?? linked?.evaluation.expectedNetYieldPct ?? null,
    sekisanRatioPct: linked?.evaluation.sekisanRatioPct ?? null,
    includeOwnerContext: true,
    targetBidPriceMan: result.targetBidPriceMan,
    targetBidDiscountPct: result.targetBidDiscountPct,
    annualCfMan:
      result.taxSimulation?.shared_scheme?.post_tax_net_cashflow_man ??
      linked?.evaluation.annualCfMan ??
      null,
    dscr: linked?.evaluation.dscr ?? null,
    ...extractOwnerFinancing(profile),
    landmineHypotheses: result.landmineHypotheses,
    verdictLabel: verdictMap[result.verdict],
  };
}

function getTemplateInstructions(templateId: ExternalAiTemplateId): {
  fullRole: string;
  fullQuestions: string[];
  compactAsk: string;
} {
  switch (templateId) {
    case 'area_hazard':
      return {
        fullRole:
          '不動産投資エリア調査アナリストとして立地・賃貸需要・ハザードマップ・出口を簡潔に裏取りしてください。',
        fullQuestions: [
          '観点: ①賃貸需要・空室リスク ②ハザードマップ注意点 ③再開発・出口流動性 ④現地確認3点',
        ],
        compactAsk:
          'エリア賃貸需要・空室・ハザードマップ・出口・現地確認3点を簡潔に検証してください。',
      };
    case 'negotiation':
      return {
        fullRole:
          '不動産投資の買付交渉アドバイザーとして指値戦略と仲介ヒアリング作戦を簡潔に立案してください。',
        fullQuestions: [
          '観点: ①妥当指値レンジと根拠 ②仲介への優先質問5点 ③修繕・法規の交渉切り口 ④初回問合せ文面',
        ],
        compactAsk:
          '買付交渉アドバイザー視点で妥当指値根拠・仲介質問3〜5点・交渉切り口を簡潔に提案してください。',
      };
    case 'bank_consult':
      return {
        fullRole:
          '元銀行融資審査担当者として融資見通しと金融機関向け相談メモを簡潔に作成してください。',
        fullQuestions: [
          '観点: ①想定融資条件(期間/LTV/金融機関) ②審査弱点と補強策 ③持参資料・説明軸 ④承認率UP条件',
        ],
        compactAsk:
          '元銀行融資審査担当者視点で想定融資条件・弱点補強・相談ポイントを簡潔にまとめてください。',
      };
    case 'overall':
    default:
      return {
        fullRole:
          '厳格な不動産投資コンサル視点で「買い／指値なら買い／見送り」を辛口評価してください。',
        fullQuestions: [
          '観点: ①結論と理由3点 ②価格・利回り・CF耐性 ③隠れリスク(修繕/出口/法規) ④次アクション・指値目安',
        ],
        compactAsk:
          '厳格な不動産投資コンサル視点で「買い／指値なら買い／見送り」結論・価格CF妥当性・隠れリスク・次アクションを簡潔評価してください。',
      };
  }
}

function getValidPageUrl(pageUrl: string | null | undefined): string | null {
  if (!pageUrl) return null;
  const trimmed = pageUrl.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function formatCoverageFar(ctx: ExternalAiPropertyContext): string | null {
  if (ctx.buildingCoveragePct == null && ctx.floorAreaRatioPct == null) return null;
  const cov = ctx.buildingCoveragePct != null ? `${ctx.buildingCoveragePct}%` : '—';
  const far = ctx.floorAreaRatioPct != null ? `${ctx.floorAreaRatioPct}%` : '—';
  return `建ぺい${cov}/容積${far}`;
}

function buildOverviewLines(ctx: ExternalAiPropertyContext): string[] {
  const lines: string[] = [];
  const validUrl = getValidPageUrl(ctx.pageUrl);
  if (validUrl) {
    lines.push(`URL: ${validUrl}`);
  }
  const stationText = formatStationText(ctx.stationName, ctx.walkMin);
  const locParts = [ctx.address, stationText].filter(Boolean);
  const locSuffix = locParts.length > 0 ? `（${locParts.join(' / ')}）` : '';
  lines.push(`物件: ${ctx.propertyName}${locSuffix}`);

  const specParts = [
    `${ctx.askingPriceMan.toLocaleString('ja-JP')}万`,
    ctx.annualRentMan ? `年賃${ctx.annualRentMan.toLocaleString('ja-JP')}万` : null,
    ctx.grossYieldPct != null ? `表面${ctx.grossYieldPct.toFixed(1)}%` : null,
    ctx.structure || null,
    ctx.ageYears != null ? `築${ctx.ageYears}年` : null,
    ctx.units ? `${ctx.units}戸` : null,
    ctx.landAreaM2 ? `土地${ctx.landAreaM2}㎡` : null,
    ctx.buildingAreaM2 ? `建物${ctx.buildingAreaM2}㎡` : null,
    formatCoverageFar(ctx),
  ].filter(Boolean);
  if (specParts.length > 0) {
    lines.push(`条件: ${specParts.join(' / ')}`);
  }
  return lines;
}

function buildEvaluationLines(ctx: ExternalAiPropertyContext): string[] {
  const parts: string[] = [];
  const p50 = formatNum(ctx.predictedPriceMan, '万');
  const p10 = formatNum(ctx.p10PriceMan, '万');
  const dcf = formatNum(ctx.dcfPriceMan, '万');
  if (p50) parts.push(`P50:${p50}`);
  if (p10) {
    const disc =
      ctx.p10DiscountPct != null ? `(${formatSigned(ctx.p10DiscountPct, 1, '%')})` : '';
    parts.push(`P10:${p10}${disc}`);
  }
  if (dcf) parts.push(`DCF:${dcf}`);
  if (ctx.expectedNetYieldPct != null) {
    parts.push(`実質:${ctx.expectedNetYieldPct.toFixed(1)}%`);
  }
  if (ctx.sekisanRatioPct != null) {
    parts.push(`積算:${ctx.sekisanRatioPct.toFixed(0)}%`);
  }
  return parts.length > 0 ? [`査定: ${parts.join(' / ')}`] : [];
}

function buildOwnerContextLines(ctx: ExternalAiPropertyContext): string[] {
  if (!ctx.includeOwnerContext) return [];
  const ownerParts: string[] = [];
  if (ctx.verdictLabel) ownerParts.push(`判定:${ctx.verdictLabel}`);
  if (ctx.targetBidPriceMan) {
    const gap =
      ctx.targetBidDiscountPct != null ? `(${ctx.targetBidDiscountPct.toFixed(1)}%)` : '';
    ownerParts.push(`目標指値:${ctx.targetBidPriceMan.toLocaleString('ja-JP')}万${gap}`);
  }
  if (ctx.annualCfMan != null) {
    ownerParts.push(`税引後年間CF:${formatSigned(ctx.annualCfMan, 1, '万')}`);
  }
  if (ctx.dscr != null) {
    ownerParts.push(`DSCR:${ctx.dscr.toFixed(2)}x`);
  }
  const finParts = [
    ctx.interestRatePct != null ? `金利${ctx.interestRatePct.toFixed(2)}%` : null,
    ctx.downPaymentRatioPct != null ? `頭金${ctx.downPaymentRatioPct}%` : null,
    ctx.loanTermYears ? `${ctx.loanTermYears}年` : null,
  ].filter(Boolean);
  if (finParts.length > 0) ownerParts.push(`融資前提:${finParts.join('・')}`);

  const out: string[] = [];
  if (ownerParts.length > 0) {
    out.push(`投資家条件: ${ownerParts.join(' / ')}`);
  }
  if (ctx.landmineHypotheses && ctx.landmineHypotheses.length > 0) {
    out.push(`懸念: ${ctx.landmineHypotheses.join('・')}`);
  }
  return out;
}

export function buildFullAiPrompt(
  ctx: ExternalAiPropertyContext,
  templateId: ExternalAiTemplateId,
  customNote?: string
): string {
  const inst = getTemplateInstructions(templateId);
  const lines: string[] = [
    inst.fullRole,
    ...buildOverviewLines(ctx),
    ...buildEvaluationLines(ctx),
    ...buildOwnerContextLines(ctx),
  ];

  const trimmedNote = customNote?.trim();
  if (trimmedNote) {
    lines.push(`補足: ${trimmedNote}`);
  }

  lines.push(...inst.fullQuestions);
  return lines.join('\n');
}

function collectCompactOwnerParts(ctx: ExternalAiPropertyContext): string[] {
  if (!ctx.includeOwnerContext) return [];
  const parts: string[] = [];
  if (ctx.targetBidPriceMan) {
    parts.push(`目標指値:${ctx.targetBidPriceMan.toLocaleString('ja-JP')}万`);
  }
  if (ctx.dscr != null) {
    parts.push(`DSCR:${ctx.dscr.toFixed(2)}`);
  }
  if (ctx.landmineHypotheses?.[0]) {
    parts.push(`懸念:${ctx.landmineHypotheses[0]}`);
  }
  return parts;
}

export function buildCompactAiPrompt(
  ctx: ExternalAiPropertyContext,
  templateId: ExternalAiTemplateId,
  customNote?: string
): string {
  const inst = getTemplateInstructions(templateId);
  const validUrl = getValidPageUrl(ctx.pageUrl);
  const stationText = formatStationText(ctx.stationName, ctx.walkMin, '');
  const summaryParts: string[] = [
    ctx.propertyName,
    ctx.address || '',
    stationText || '',
    `${ctx.askingPriceMan.toLocaleString('ja-JP')}万`,
    ctx.grossYieldPct != null ? `表面${ctx.grossYieldPct.toFixed(1)}%` : '',
    ctx.structure || '',
    ctx.ageYears != null ? `築${ctx.ageYears}年` : '',
    formatCoverageFar(ctx) || '',
    ctx.p10PriceMan ? `P10:${ctx.p10PriceMan.toLocaleString('ja-JP')}万` : '',
    ctx.dcfPriceMan ? `DCF:${ctx.dcfPriceMan.toLocaleString('ja-JP')}万` : '',
    ...collectCompactOwnerParts(ctx),
  ].filter(Boolean);

  const lines: string[] = [inst.compactAsk];
  if (validUrl) lines.push(`URL: ${validUrl}`);
  lines.push(summaryParts.join(' / '));

  const trimmedNote = customNote?.trim();
  if (trimmedNote) lines.push(`補足: ${trimmedNote}`);
  return lines.join('\n');
}

/**
 * Build a preset-query URL for a supported external AI service.
 * Ensures the final encoded URL stays strictly within `maxUrlLength` to prevent
 * browser/gateway truncation or HTTP 414 errors with multi-byte Japanese text.
 */
export function buildExternalAiUrl(
  providerId: ExternalAiProviderId,
  promptText: string,
  maxUrlLength: number = MAX_PRESET_URL_LENGTH
): string {
  const provider =
    EXTERNAL_AI_PROVIDERS.find((p) => p.id === providerId) ?? EXTERNAL_AI_PROVIDERS[0];
  const prefix = `${provider.baseUrl}?${provider.queryParam}=`;
  const budget = Math.max(64, maxUrlLength - prefix.length);

  let candidate = promptText.trim();
  let encoded = encodeURIComponent(candidate);
  if (encoded.length <= budget) {
    return `${prefix}${encoded}`;
  }

  const ellipsisEncoded = encodeURIComponent('…');
  const targetBudget = Math.max(0, budget - ellipsisEncoded.length);
  let low = 0;
  let high = candidate.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const slice = candidate.slice(0, mid);
    if (encodeURIComponent(slice).length <= targetBudget) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  let cut = low;
  if (cut > 0) {
    const code = candidate.codePointAt(cut - 1);
    if (code !== undefined && code >= 0xd800 && code <= 0xdbff) {
      cut -= 1;
    }
  }
  candidate = candidate.slice(0, cut);
  encoded = `${encodeURIComponent(candidate)}${ellipsisEncoded}`;
  return `${prefix}${encoded}`;
}
