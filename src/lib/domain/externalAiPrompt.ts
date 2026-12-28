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
          '不動産投資のエリア調査アナリストとして、以下の物件の立地・賃貸需要・ハザード・再開発の観点で裏取りセカンドオピニオンを出してください。',
        fullQuestions: [
          '1. 最寄駅・エリアの賃貸需要（単身／ファミリー層、人口動態、競合供給）と空室リスク',
          '2. 洪水・土砂災害・液状化などハザードマップ上の主な注意点',
          '3. 周辺の再開発・交通利便性・将来の売却出口（流動性）の見通し',
          '4. 現地内見や役所調査で必ず確認すべきチェック項目3点',
        ],
        compactAsk:
          'この物件のエリア賃貸需要・空室リスク・ハザード注意点・将来出口と現地確認項目3点を簡潔に検証してください。',
      };
    case 'negotiation':
      return {
        fullRole:
          '経験豊富な不動産投資の買付交渉アドバイザーとして、以下の物件の指値戦略と仲介ヒアリング作戦を立案してください。',
        fullQuestions: [
          '1. 売出価格と理論価格・リスク要因を踏まえた妥当な指値レンジと根拠トーク',
          '2. 売主の売却理由や残債状況を探るために仲介担当者へ聞くべき質問（優先度順5項目）',
          '3. 修繕費・空室・法規リスクを価格交渉に活かす具体的な切り口',
          '4. 仲介へそのまま送れる丁寧かつプロ感のある初回問い合わせ文面案',
        ],
        compactAsk:
          '妥当な指値根拠、仲介へ優先確認すべき質問3〜5点、交渉の切り口を簡潔に提案してください。',
      };
    case 'bank_consult':
      return {
        fullRole:
          '不動産投資向け融資に詳しい元銀行融資審査担当者として、以下の物件を金融機関へ持ち込む際の評価見通しと相談メモを作成してください。',
        fullQuestions: [
          '1. 構造・築年数・収益性・担保評価から見た想定融資条件（期間・LTV・通りやすい金融機関タイプ）',
          '2. 審査で突っ込まれやすい弱点（法定耐用年数超過、積算不足、DSCR低下など）と補強策',
          '3. 銀行担当者への初回相談時に持参・提示すべき資料と説明ストーリー',
          '4. 融資承認確率を高めるための条件調整案（自己資金・指値・修繕計画）',
        ],
        compactAsk:
          '元銀行審査担当視点で、想定融資条件・審査の弱点と補強策・銀行相談時の説明ポイントを簡潔にまとめてください。',
      };
    case 'overall':
    default:
      return {
        fullRole:
          '厳格な不動産投資コンサルタントとして、以下の物件を「買い／指値なら買い／見送り」で辛口にセカンドオピニオン評価してください。',
        fullQuestions: [
          '1. 結論（買い／指値なら買い／見送り）と最重要な判断理由3点',
          '2. 価格妥当性・利回り・キャッシュフロー（金利上昇・空室増加耐性）の評価',
          '3. 見落としがちな隠れリスク（修繕・出口・法規・管理）と想定コスト',
          '4. 次に取るべき具体的アクション（仲介への確認事項や妥当指値の目安）',
        ],
        compactAsk:
          '厳格な不動産投資コンサル視点で「買い/指値/見送り」結論、価格・CF妥当性、隠れリスク、次アクションを簡潔に評価してください。',
      };
  }
}

function buildOverviewLines(ctx: ExternalAiPropertyContext): string[] {
  const lines: string[] = [`- 物件名: ${ctx.propertyName}`];
  if (ctx.address) lines.push(`- 所在地: ${ctx.address}`);
  const stationText = formatStationText(ctx.stationName, ctx.walkMin);
  if (stationText) lines.push(`- 最寄駅: ${stationText}`);
  lines.push(`- 売出価格: ${ctx.askingPriceMan.toLocaleString('ja-JP')}万円`);
  if (ctx.annualRentMan) {
    lines.push(`- 想定年間賃料: ${ctx.annualRentMan.toLocaleString('ja-JP')}万円`);
  }
  if (ctx.grossYieldPct !== null && ctx.grossYieldPct !== undefined) {
    lines.push(`- 表面利回り: ${ctx.grossYieldPct.toFixed(2)}%`);
  }
  const specParts = [
    ctx.structure ? `構造:${ctx.structure}` : null,
    ctx.ageYears !== null && ctx.ageYears !== undefined ? `築${ctx.ageYears}年` : null,
    ctx.units ? `${ctx.units}戸` : null,
    ctx.landAreaM2 ? `土地${ctx.landAreaM2}㎡` : null,
    ctx.buildingAreaM2 ? `建物${ctx.buildingAreaM2}㎡` : null,
  ].filter(Boolean);
  if (specParts.length > 0) lines.push(`- スペック: ${specParts.join(' / ')}`);
  if (ctx.pageUrl && /^https?:\/\//i.test(ctx.pageUrl)) {
    lines.push(`- 参考URL: ${ctx.pageUrl}`);
  }
  return lines;
}

function buildEvaluationLines(ctx: ExternalAiPropertyContext): string[] {
  const lines: string[] = [];
  const p50 = formatNum(ctx.predictedPriceMan, '万円');
  const p10 = formatNum(ctx.p10PriceMan, '万円');
  const dcf = formatNum(ctx.dcfPriceMan, '万円');
  if (p50) lines.push(`- AI査定(P50): ${p50}`);
  if (p10) {
    const disc =
      ctx.p10DiscountPct !== null && ctx.p10DiscountPct !== undefined
        ? `（割安度 ${formatSigned(ctx.p10DiscountPct, 1, '%')}）`
        : '';
    lines.push(`- 保守査定(P10): ${p10}${disc}`);
  }
  if (dcf) lines.push(`- DCF理論価格: ${dcf}`);
  if (ctx.expectedNetYieldPct !== null && ctx.expectedNetYieldPct !== undefined) {
    lines.push(`- 想定実質利回り: ${ctx.expectedNetYieldPct.toFixed(2)}%`);
  }
  if (ctx.sekisanRatioPct !== null && ctx.sekisanRatioPct !== undefined) {
    lines.push(`- 積算比率: ${ctx.sekisanRatioPct.toFixed(0)}%`);
  }
  return lines;
}

function buildOwnerContextLines(ctx: ExternalAiPropertyContext): string[] {
  if (!ctx.includeOwnerContext) return [];
  const ownerLines: string[] = [];
  if (ctx.verdictLabel) ownerLines.push(`- システム判定: ${ctx.verdictLabel}`);
  if (ctx.targetBidPriceMan) {
    const gap =
      ctx.targetBidDiscountPct !== null && ctx.targetBidDiscountPct !== undefined
        ? `（売出比 ${ctx.targetBidDiscountPct.toFixed(1)}%）`
        : '';
    ownerLines.push(`- 目標指値: ${ctx.targetBidPriceMan.toLocaleString('ja-JP')}万円${gap}`);
  }
  if (ctx.annualCfMan !== null && ctx.annualCfMan !== undefined) {
    ownerLines.push(`- 税引後年間CF試算: ${formatSigned(ctx.annualCfMan, 1, '万円')}`);
  }
  if (ctx.dscr !== null && ctx.dscr !== undefined) {
    ownerLines.push(`- DSCR(標準): ${ctx.dscr.toFixed(2)}x`);
  }
  const finParts = [
    ctx.interestRatePct !== null && ctx.interestRatePct !== undefined
      ? `金利${ctx.interestRatePct.toFixed(2)}%`
      : null,
    ctx.downPaymentRatioPct !== null && ctx.downPaymentRatioPct !== undefined
      ? `自己資金${ctx.downPaymentRatioPct}%`
      : null,
    ctx.loanTermYears ? `期間${ctx.loanTermYears}年` : null,
  ].filter(Boolean);
  if (finParts.length > 0) ownerLines.push(`- 融資前提: ${finParts.join(' / ')}`);

  const out: string[] = [];
  if (ownerLines.length > 0) {
    out.push('', '## 投資家条件・シミュレーション', ...ownerLines);
  }
  if (ctx.landmineHypotheses && ctx.landmineHypotheses.length > 0) {
    out.push(
      '',
      '## 抽出済みの懸念点・地雷仮説',
      ...ctx.landmineHypotheses.map((h) => `- ${h}`)
    );
  }
  return out;
}

export function buildFullAiPrompt(
  ctx: ExternalAiPropertyContext,
  templateId: ExternalAiTemplateId,
  customNote?: string
): string {
  const inst = getTemplateInstructions(templateId);
  const lines: string[] = [inst.fullRole, '', '## 物件概要', ...buildOverviewLines(ctx)];

  const evalLines = buildEvaluationLines(ctx);
  if (evalLines.length > 0) {
    lines.push('', '## AI査定・理論指標', ...evalLines);
  }

  lines.push(...buildOwnerContextLines(ctx));

  const trimmedNote = customNote?.trim();
  if (trimmedNote) {
    lines.push('', '## 追加で確認したい点', trimmedNote);
  }

  lines.push('', '## 回答してほしい項目', ...inst.fullQuestions);
  return lines.join('\n');
}

function collectCompactOwnerParts(ctx: ExternalAiPropertyContext): string[] {
  if (!ctx.includeOwnerContext) return [];
  const parts: string[] = [];
  if (ctx.targetBidPriceMan) {
    parts.push(`目標指値:${ctx.targetBidPriceMan.toLocaleString('ja-JP')}万`);
  }
  if (ctx.dscr !== null && ctx.dscr !== undefined) {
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
  const stationText = formatStationText(ctx.stationName, ctx.walkMin, '');
  const summaryParts: string[] = [
    `物件:${ctx.propertyName}`,
    ctx.address ? `所在地:${ctx.address}` : '',
    stationText ? `駅:${stationText}` : '',
    `価格:${ctx.askingPriceMan.toLocaleString('ja-JP')}万`,
    ctx.grossYieldPct !== null && ctx.grossYieldPct !== undefined
      ? `表面:${ctx.grossYieldPct.toFixed(1)}%`
      : '',
    ctx.structure || '',
    ctx.ageYears !== null && ctx.ageYears !== undefined ? `築${ctx.ageYears}年` : '',
    ctx.p10PriceMan ? `P10:${ctx.p10PriceMan.toLocaleString('ja-JP')}万` : '',
    ctx.dcfPriceMan ? `DCF:${ctx.dcfPriceMan.toLocaleString('ja-JP')}万` : '',
    ...collectCompactOwnerParts(ctx),
  ].filter(Boolean);

  const trimmedNote = customNote?.trim();
  const note = trimmedNote ? `\n補足:${trimmedNote}` : '';
  return `${inst.compactAsk}\n${summaryParts.join(' / ')}${note}`;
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
