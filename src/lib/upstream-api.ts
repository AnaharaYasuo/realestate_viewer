import crypto from 'crypto';
import { GoogleAuth, type IdTokenClient } from 'google-auth-library';
import type { PropertyRecord } from '@/types/realestate';

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^::1$/,
  /^\[::1\]$/,
  /^fc/i,
  /^fd/i,
  /^metadata\.google\.internal$/i,
];

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
}

export function cleanApiKey(raw: string | undefined): string {
  const cleaned = cleanEnvValue(raw).replace(/^REALESTATE_API_KEY\s*[:=：]\s*/i, '').trim();
  const hexMatch = cleaned.match(/[a-f0-9]{32,128}/i);
  if (hexMatch && cleaned.includes('\n')) {
    return hexMatch[0];
  }
  return cleaned.replace(/^["'`]+|["'`]+$/g, '').trim();
}

export function validateUpstreamBaseUrl(rawUrl: string): URL {
  let cleaned = cleanEnvValue(rawUrl).replace(/^REALESTATE_API_BASE_URL\s*[:=：]\s*/i, '').trim();
  const embeddedHttps = cleaned.match(/https:\/\/[^\s"'`<>()（）]+/i);
  if (embeddedHttps) {
    cleaned = embeddedHttps[0];
  } else {
    cleaned = cleaned.replace(/^["'`]+|["'`]+$/g, '').trim();
    if (cleaned && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(cleaned) && !cleaned.includes(' ')) {
      cleaned = `https://${cleaned}`;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(
      'REALESTATE_API_BASE_URL の形式が不正です。Settings → Secrets に https:// から始まる URL のみを設定してください。'
    );
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('REALESTATE_API_BASE_URL は https:// のみ許可されています。');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname.includes('.') || hostname.includes('_')) {
    throw new Error(
      'REALESTATE_API_BASE_URL に正しいドメイン URL（例: https://realestate-api-prod-xxxx.a.run.app）を設定してください。'
    );
  }
  if (BLOCKED_HOST_PATTERNS.some((pattern) => pattern.test(hostname))) {
    throw new Error('内部アドレスまたはメタデータエンドポイントへの接続は許可されていません。');
  }
  return parsed;
}

interface ParsedServiceAccountCredentials {
  client_email: string;
  private_key: string;
  fingerprint: string;
}

const idTokenClientCache = new Map<string, Promise<IdTokenClient>>();

function parseServiceAccountKeyJson(raw: string): ParsedServiceAccountCredentials {
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  let jsonText = trimmed;
  if (!jsonText.startsWith('{')) {
    try {
      const decoded = Buffer.from(jsonText, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        jsonText = decoded;
      }
    } catch {
      // Fall through to JSON.parse validation
    }
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(jsonText) as Record<string, unknown>;
  } catch {
    throw new Error(
      'GCP_SERVICE_ACCOUNT_KEY_JSON の JSON 解析に失敗しました。サービスアカウントキーの JSON 全文（または Base64）をそのまま設定してください。'
    );
  }

  const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
  const rawPrivateKey = typeof parsed.private_key === 'string' ? parsed.private_key : '';
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n').trim();

  if (!clientEmail || !privateKey) {
    throw new Error(
      'GCP_SERVICE_ACCOUNT_KEY_JSON に client_email または private_key が含まれていません。'
    );
  }

  const fingerprint = crypto
    .createHash('sha256')
    .update(`${clientEmail}:${privateKey.length}`)
    .digest('hex')
    .slice(0, 16);

  return { client_email: clientEmail, private_key: privateKey, fingerprint };
}

/**
 * Fetches an IAM OIDC Identity Token for invoking IAM-protected realestate-api (roles/run.invoker).
 * Priority:
 * 1. GCP_SERVICE_ACCOUNT_KEY_JSON secret (for external runtimes like AI Studio Preview after allUsers removal)
 * 2. GCP Metadata Server ADC when running on Cloud Run (K_SERVICE) or USE_GCP_ID_TOKEN=true (zero key files)
 * Sent via Cloud Run's official X-Serverless-Authorization header so the Cloud Run edge
 * verifies and strips it without colliding with app-level Authorization Bearer checks.
 */
export async function getCloudRunIdTokenHeader(audienceOrigin: string): Promise<string | null> {
  const rawSaKey = process.env.GCP_SERVICE_ACCOUNT_KEY_JSON?.trim();
  if (rawSaKey) {
    const creds = parseServiceAccountKeyJson(rawSaKey);
    const cacheKey = `sa:${creds.fingerprint}:${audienceOrigin}`;
    let clientPromise = idTokenClientCache.get(cacheKey);
    if (!clientPromise) {
      const auth = new GoogleAuth({
        credentials: {
          client_email: creds.client_email,
          private_key: creds.private_key,
        },
      });
      clientPromise = auth.getIdTokenClient(audienceOrigin);
      idTokenClientCache.set(cacheKey, clientPromise);
    }

    try {
      const client = await clientPromise;
      const reqHeaders = await client.getRequestHeaders(audienceOrigin);
      const authValue = reqHeaders.get('authorization');
      if (!authValue) {
        throw new Error('OIDC トークンを取得できませんでした。');
      }
      return authValue;
    } catch (err) {
      idTokenClientCache.delete(cacheKey);
      throw new Error(
        err instanceof Error && err.message.startsWith('GCP_SERVICE_ACCOUNT_KEY_JSON')
          ? err.message
          : 'GCP_SERVICE_ACCOUNT_KEY_JSON からの Cloud Run IAM OIDC トークン生成に失敗しました。キー内容と SA 権限（roles/run.invoker）を確認してください。'
      );
    }
  }

  const shouldUseGcpIdToken =
    Boolean(process.env.K_SERVICE) || process.env.USE_GCP_ID_TOKEN?.toLowerCase() === 'true';
  if (!shouldUseGcpIdToken) {
    return null;
  }

  const adcCacheKey = `adc:${audienceOrigin}`;
  let adcPromise = idTokenClientCache.get(adcCacheKey);
  if (!adcPromise) {
    const auth = new GoogleAuth();
    adcPromise = auth.getIdTokenClient(audienceOrigin);
    idTokenClientCache.set(adcCacheKey, adcPromise);
  }

  try {
    const client = await adcPromise;
    const reqHeaders = await client.getRequestHeaders(audienceOrigin);
    return reqHeaders.get('authorization');
  } catch {
    idTokenClientCache.delete(adcCacheKey);
    return null;
  }
}

const KNOWN_COMPANIES = new Set([
  'sumifu',
  'mitsui',
  'tokyu',
  'nomura',
  'kenbiya',
  'homes',
  'athome',
  'misawa',
  'smtrc',
  'daiwa',
  'daikyo',
  'sekisui',
  'mizuho',
  'reguide',
  'afr',
  'heim',
  'keikyu',
  'keio',
  'keisei',
  'odakyu',
  'rearie',
  'seibu',
  'sotetsu',
  'sumai1',
  'sumirin',
  'totate',
  'mid_brokers',
]);

function normalizePropertyType(raw: unknown): PropertyRecord['propertyType'] {
  const t = String(raw ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (t.includes('building')) return 'invest_building';
  if (t.includes('apartment') || t === 'investment') return 'invest_apartment';
  if (t.includes('invest') && t.includes('kodate')) return 'invest_kodate';
  if (t.includes('kodate')) return 'kodate';
  if (t.includes('tochi') || t.includes('land')) return 'tochi';
  return 'mansion';
}

function normalizeCompany(raw: unknown): PropertyRecord['company'] {
  const c = String(raw ?? '').trim().toLowerCase();
  return (KNOWN_COMPANIES.has(c) ? c : 'other') as PropertyRecord['company'];
}

function toFiniteOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeUpstreamProperty(raw: Record<string, unknown>, idx: number): PropertyRecord {
  const rawPrice = toFiniteOrNull(raw.price) ?? 0;
  // Cloud SQL PropertyBaseModel stores price in Yen (e.g. 19800000 -> 1980 万円)
  const priceMan = rawPrice >= 100_000 ? Math.round(rawPrice / 10000) : rawPrice;
  const ev = (raw.evaluation && typeof raw.evaluation === 'object'
    ? raw.evaluation
    : {}) as Record<string, unknown>;

  const noi = toFiniteOrNull(ev.netOperatingIncome);
  const ads = toFiniteOrNull(ev.debtService);
  const rawCf = toFiniteOrNull(ev.cashFlow);
  const cashFlow =
    rawCf !== null ? rawCf : noi !== null && ads !== null ? Math.round((noi - ads) * 10) / 10 : null;

  const sekisanPrice = toFiniteOrNull(ev.estimatedSekisanPrice);
  const rawSekisanRatio = toFiniteOrNull(ev.sekisanRatio);
  const sekisanRatio =
    rawSekisanRatio !== null
      ? rawSekisanRatio
      : sekisanPrice !== null && priceMan > 0
      ? Math.round((sekisanPrice / priceMan) * 1000) / 10
      : null;

  const rawPlot = String(ev.plotShapeType ?? 'unknown').toLowerCase();
  const plotShapeType =
    rawPlot === 'regular' || rawPlot === 'irregular' || rawPlot === 'flagpole'
      ? rawPlot
      : 'unknown';

  const mp =
    raw.municipalPotential && typeof raw.municipalPotential === 'object'
      ? (raw.municipalPotential as PropertyRecord['municipalPotential'])
      : undefined;
  const sp =
    raw.stationPotential && typeof raw.stationPotential === 'object'
      ? (raw.stationPotential as PropertyRecord['stationPotential'])
      : undefined;

  return {
    id: String(raw.id ?? `upstream-${idx}`),
    propertyId: toFiniteOrNull(raw.propertyId) ?? idx,
    company: normalizeCompany(raw.company),
    propertyType: normalizePropertyType(raw.propertyType),
    propertyName: String(raw.propertyName || `物件 #${idx + 1}`),
    pageUrl: String(raw.pageUrl || ''),
    price: priceMan,
    priceStr: String(raw.priceStr || `${priceMan.toLocaleString('ja-JP')}万円`),
    address: String(raw.address || ''),
    prefecture: String(raw.prefecture || ''),
    city: String(raw.city || ''),
    traffic: String(raw.traffic || ''),
    routes: Array.isArray(raw.routes) ? (raw.routes as PropertyRecord['routes']) : [],
    senyuMenseki: toFiniteOrNull(raw.senyuMenseki),
    tochiMenseki: toFiniteOrNull(raw.tochiMenseki),
    tatemonoMenseki: toFiniteOrNull(raw.tatemonoMenseki),
    madori: String(raw.madori || ''),
    kouzou: String(raw.kouzou || ''),
    kaisu: String(raw.kaisu || ''),
    chikunengetsu: raw.chikunengetsu ? String(raw.chikunengetsu) : null,
    chikunengetsuStr: String(raw.chikunengetsuStr || '—'),
    kanrihi: toFiniteOrNull(raw.kanrihi),
    syuzenTsumitate: toFiniteOrNull(raw.syuzenTsumitate),
    chidai: toFiniteOrNull(raw.chidai),
    grossYield: toFiniteOrNull(raw.grossYield),
    annualRent: toFiniteOrNull(raw.annualRent),
    currentStatus: String(raw.currentStatus || ''),
    inputDate: String(raw.inputDate || ''),
    updateDateTime: String(raw.updateDateTime || ''),
    evaluation: {
      firstStagePredictedPrice: toFiniteOrNull(ev.firstStagePredictedPrice),
      firstStageP10Price: toFiniteOrNull(ev.firstStageP10Price),
      predictionUncertaintyRatio: toFiniteOrNull(ev.predictionUncertaintyRatio),
      isFirstStagePassed: Boolean(ev.isFirstStagePassed),
      secondStagePredictedPrice: toFiniteOrNull(ev.secondStagePredictedPrice),
      interiorScore: toFiniteOrNull(ev.interiorScore),
      layoutScore: toFiniteOrNull(ev.layoutScore),
      maintenanceScore: toFiniteOrNull(ev.maintenanceScore),
      maintenanceComment: String(ev.maintenanceComment || ''),
      investmentScore: toFiniteOrNull(ev.investmentScore),
      cashflowScore: toFiniteOrNull(ev.cashflowScore),
      financeScore: toFiniteOrNull(ev.financeScore),
      totalInvestmentScore: toFiniteOrNull(ev.totalInvestmentScore),
      monthlyLandRent: toFiniteOrNull(ev.monthlyLandRent),
      landRentLiability: toFiniteOrNull(ev.landRentLiability),
      estimatedSekisanPrice: sekisanPrice,
      sekisanRatio,
      netOperatingIncome: noi,
      debtService: ads,
      cashFlow,
      dscr: toFiniteOrNull(ev.dscr),
      cocReturn: toFiniteOrNull(ev.cocReturn),
      expectedGrossYield: toFiniteOrNull(ev.expectedGrossYield),
      expectedNetYield: toFiniteOrNull(ev.expectedNetYield),
      estimatedAnnualRent: toFiniteOrNull(ev.estimatedAnnualRent),
      dcfTheoreticalPrice: toFiniteOrNull(ev.dcfTheoreticalPrice),
      plotShapeType,
      plotShapeDescription: String(ev.plotShapeDescription || ''),
      shadowAreaRatio: toFiniteOrNull(ev.shadowAreaRatio),
      frontageLengthEst: toFiniteOrNull(ev.frontageLengthEst),
    },
    municipalPotential: mp,
    stationPotential: sp,
  };
}

export async function fetchPropertiesFromUpstream(params: {
  userEmail: string;
  company?: string;
  propertyType?: string;
  query?: string;
}): Promise<{ items: PropertyRecord[]; syncedAt: string }> {
  const rawBase = process.env.REALESTATE_API_BASE_URL?.trim();
  if (!rawBase) {
    throw new Error('REALESTATE_API_BASE_URL_NOT_CONFIGURED');
  }

  const baseUrl = validateUpstreamBaseUrl(rawBase);
  const target = new URL('/api/viewer/properties', baseUrl);
  if (params.company && params.company !== 'all') {
    target.searchParams.set('company', params.company);
  }
  if (params.propertyType && params.propertyType !== 'all') {
    target.searchParams.set('property_type', params.propertyType);
  }
  if (params.query) {
    target.searchParams.set('q', params.query.slice(0, 120));
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Viewer-User-Email': params.userEmail,
  };
  const apiKey = cleanApiKey(process.env.REALESTATE_API_KEY);
  if (apiKey) {
    headers['X-API-KEY'] = apiKey;
  }

  const gcpAuthHeader = await getCloudRunIdTokenHeader(baseUrl.origin);
  if (gcpAuthHeader) {
    headers['X-Serverless-Authorization'] = gcpAuthHeader;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  try {
    const res = await fetch(target.toString(), {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Upstream API returned HTTP ${res.status}`);
    }

    const body = (await res.json()) as { items?: Record<string, unknown>[]; syncedAt?: string };
    const normalizedItems = Array.isArray(body.items)
      ? body.items
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item, idx) => normalizeUpstreamProperty(item, idx))
      : [];
    return {
      items: normalizedItems,
      syncedAt: body.syncedAt || new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'realestate-api の応答がタイムアウトしました（45秒）。Cloud Run のコールドスタート中の可能性があるため、数秒後に「更新」を押してください。'
      );
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export interface PredictByUrlPayload {
  url: string;
  property_type?: 'mansion' | 'kodate' | 'tochi' | 'apartment' | null;
  interior_score?: number;
  layout_score?: number;
  force_refresh?: boolean;
}

export interface PredictByUrlResponse {
  success: boolean;
  url?: string;
  data_source?: string;
  site?: string;
  property_type?: string;
  property_info?: Record<string, unknown>;
  prediction?: {
    first_stage_predicted_price?: number | null;
    second_stage_predicted_price?: number | null;
    price_gap?: number | null;
    divergence_ratio?: number | null;
    is_bargain?: boolean | null;
    expected_gross_yield?: number | null;
    expected_net_yield?: number | null;
    estimated_annual_rent?: number | null;
    dcf_theoretical_price?: number | null;
  };
  investment?: Record<string, unknown> | null;
  message?: string;
  error_code?: string;
}

export function validateTargetPropertyUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('物件 URL は http:// または https:// で指定してください。');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOST_PATTERNS.some((pattern) => pattern.test(hostname))) {
    throw new Error('ローカルまたは内部ネットワークの URL は査定対象にできません。');
  }
  return parsed.toString();
}

export async function predictByUrlFromUpstream(
  payload: PredictByUrlPayload
): Promise<{ status: number; data: PredictByUrlResponse }> {
  const rawBase = process.env.REALESTATE_API_BASE_URL?.trim();
  if (!rawBase) {
    throw new Error('REALESTATE_API_BASE_URL_NOT_CONFIGURED');
  }

  const baseUrl = validateUpstreamBaseUrl(rawBase);
  const safeTargetUrl = validateTargetPropertyUrl(payload.url);
  const endpoint = new URL('/api/evaluation/predict-by-url', baseUrl);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const apiKey = cleanApiKey(process.env.REALESTATE_API_KEY);
  if (apiKey) {
    headers['X-API-KEY'] = apiKey;
  }

  const gcpAuthHeader = await getCloudRunIdTokenHeader(baseUrl.origin);
  if (gcpAuthHeader) {
    headers['X-Serverless-Authorization'] = gcpAuthHeader;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(endpoint.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        url: safeTargetUrl,
        property_type: payload.property_type || null,
        interior_score: payload.interior_score ?? 3.0,
        layout_score: payload.layout_score ?? 3.0,
        force_refresh: Boolean(payload.force_refresh),
      }),
      cache: 'no-store',
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({
      success: false,
      message: `Upstream API returned HTTP ${res.status}`,
    }))) as PredictByUrlResponse;

    return { status: res.status, data };
  } finally {
    clearTimeout(timeout);
  }
}

export type PredictConditionType = 'mansion' | 'kodate' | 'tochi' | 'apartment';

export interface PredictByConditionsPayload {
  property_type: PredictConditionType;
  property_data: Record<string, string | number>;
  interior_score?: number;
  layout_score?: number;
}

export interface PredictByConditionsResponse {
  success: boolean;
  property_type?: string;
  first_stage_predicted_price?: number | null;
  second_stage_predicted_price?: number | null;
  expected_gross_yield?: number | null;
  expected_net_yield?: number | null;
  estimated_annual_rent?: number | null;
  dcf_theoretical_price?: number | null;
  message?: string;
  error?: string;
}

const ALLOWED_CONDITION_TYPES = new Set<PredictConditionType>([
  'mansion',
  'kodate',
  'tochi',
  'apartment',
]);

export async function predictByConditionsFromUpstream(
  payload: PredictByConditionsPayload
): Promise<{ status: number; data: PredictByConditionsResponse }> {
  const rawBase = process.env.REALESTATE_API_BASE_URL?.trim();
  if (!rawBase) {
    throw new Error('REALESTATE_API_BASE_URL_NOT_CONFIGURED');
  }

  if (!ALLOWED_CONDITION_TYPES.has(payload.property_type)) {
    throw new Error('対象外の物件種別です。');
  }

  const baseUrl = validateUpstreamBaseUrl(rawBase);
  const endpoint = new URL(`/api/evaluation/predict/${payload.property_type}`, baseUrl);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const apiKey = cleanApiKey(process.env.REALESTATE_API_KEY);
  if (apiKey) {
    headers['X-API-KEY'] = apiKey;
  }

  const gcpAuthHeader = await getCloudRunIdTokenHeader(baseUrl.origin);
  if (gcpAuthHeader) {
    headers['X-Serverless-Authorization'] = gcpAuthHeader;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(endpoint.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        property_data: payload.property_data,
        interior_score: payload.interior_score ?? 3.0,
        layout_score: payload.layout_score ?? 3.0,
      }),
      cache: 'no-store',
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({
      success: false,
      message: `Upstream API returned HTTP ${res.status}`,
    }))) as PredictByConditionsResponse;

    return { status: res.status, data };
  } finally {
    clearTimeout(timeout);
  }
}

