import { NextRequest, NextResponse } from 'next/server';
import {
  OWNER_ONLY_ACCESS_ERROR_MESSAGE,
  getAccessControlMode,
  isSameOriginRequest,
  resolveEffectiveMinRole,
  resolveSessionRole,
  verifyRequestSession,
} from '@/lib/auth-session';
import {
  buildCanonicalCacheKey,
  buildPublicCacheHeaders,
  buildRateLimitHeaders,
  extractClientIp,
  getPublicCacheRule,
  getPublicRateLimitPolicy,
  getSharedPublicRateLimiter,
  getSharedPublicResponseCache,
  type CallerRole,
} from '@/lib/public-endpoint-guard';
import {
  cleanApiKey,
  getCloudRunIdTokenHeader,
  validateTargetPropertyUrl,
  validateUpstreamBaseUrl,
} from '@/lib/upstream-api';
import type { UserSession } from '@/types/realestate';

type MinRole = 'guest' | 'member' | 'owner';

interface AllowedBackendRoute {
  methods: Set<string>;
  pattern: RegExp;
  timeoutMs: number;
  minRole: MinRole;
  checkTargetUrlBody?: boolean;
}

interface PublicCacheContext {
  key: string;
  ttlMs: number;
}

const ALLOWED_ROUTES: AllowedBackendRoute[] = [
  // Public / Member / Owner
  {
    methods: new Set(['GET']),
    pattern: /^viewer\/properties$/,
    timeoutMs: 25_000,
    minRole: 'guest',
  },
  {
    methods: new Set(['POST']),
    pattern: /^viewer\/properties\/count$/,
    timeoutMs: 15_000,
    minRole: 'guest',
  },
  {
    methods: new Set(['GET']),
    pattern: /^viewer\/properties\/\d{1,20}\/dcf-breakdown$/,
    timeoutMs: 15_000,
    minRole: 'guest',
  },
  // Member / Owner
  {
    methods: new Set(['GET']),
    pattern: /^viewer\/me$/,
    timeoutMs: 15_000,
    minRole: 'member',
  },
  {
    methods: new Set(['DELETE']),
    pattern: /^viewer\/users\/me$/,
    timeoutMs: 15_000,
    minRole: 'member',
  },
  {
    methods: new Set(['DELETE']),
    pattern: /^viewer\/identities\/(google|line|apple)$/,
    timeoutMs: 15_000,
    minRole: 'member',
  },
  {
    methods: new Set(['GET', 'POST']),
    pattern: /^viewer\/profiles$/,
    timeoutMs: 15_000,
    minRole: 'member',
  },
  {
    methods: new Set(['PUT', 'DELETE']),
    pattern: /^viewer\/profiles\/[a-zA-Z0-9_-]{1,64}$/,
    timeoutMs: 15_000,
    minRole: 'member',
  },
  // Owner exclusive
  {
    methods: new Set(['GET']),
    pattern: /^viewer\/tax-profile\/schema$/,
    timeoutMs: 15_000,
    minRole: 'owner',
  },
  {
    methods: new Set(['POST']),
    pattern: /^viewer\/tax-simulate$/,
    timeoutMs: 15_000,
    minRole: 'owner',
  },
  {
    methods: new Set(['GET', 'PUT', 'PATCH']),
    pattern: /^viewer\/recommendation-filters$/,
    timeoutMs: 15_000,
    minRole: 'owner',
  },
  {
    methods: new Set(['GET']),
    pattern: /^viewer\/valuation-model-config$/,
    timeoutMs: 15_000,
    minRole: 'owner',
  },
  {
    methods: new Set(['GET']),
    pattern: /^viewer\/reference-masters\/[a-z0-9_]{1,64}$/,
    timeoutMs: 20_000,
    minRole: 'owner',
  },
  {
    methods: new Set(['PUT']),
    pattern: /^viewer\/triage\/[0-9]{1,20}$/,
    timeoutMs: 15_000,
    minRole: 'owner',
  },
  {
    methods: new Set(['POST']),
    pattern: /^viewer\/second-opinion$/,
    timeoutMs: 45_000,
    minRole: 'owner',
    checkTargetUrlBody: true,
  },
  {
    methods: new Set(['GET', 'POST']),
    pattern: /^viewer\/briefs\/[0-9]{1,20}$/,
    timeoutMs: 30_000,
    minRole: 'owner',
  },
  {
    methods: new Set(['GET', 'POST']),
    pattern: /^viewer\/notes\/[0-9]{1,20}$/,
    timeoutMs: 15_000,
    minRole: 'owner',
  },
  {
    methods: new Set(['GET']),
    pattern: /^viewer\/market-stats$/,
    timeoutMs: 15_000,
    minRole: 'guest',
  },
  {
    methods: new Set(['POST']),
    pattern: /^evaluation\/predict-by-url$/,
    timeoutMs: 45_000,
    minRole: 'owner',
    checkTargetUrlBody: true,
  },
  {
    methods: new Set(['POST']),
    pattern: /^evaluation\/predict\/(mansion|kodate|tochi|apartment)$/,
    timeoutMs: 30_000,
    minRole: 'owner',
  },
];

function matchAllowedRoute(method: string, segments: string[]): AllowedBackendRoute | null {
  if (!segments.length || segments.length > 4) return null;
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.includes('/') || seg.includes('\\')) {
      return null;
    }
  }
  const joined = segments.join('/');
  return (
    ALLOWED_ROUTES.find(
      (route) => route.methods.has(method.toUpperCase()) && route.pattern.test(joined)
    ) ?? null
  );
}

function enforceRoleAccess(matched: AllowedBackendRoute, callerRole: CallerRole): NextResponse | null {
  const accessMode = getAccessControlMode();
  const effectiveMinRole = resolveEffectiveMinRole(matched.minRole, accessMode);
  if (effectiveMinRole === 'member' && callerRole === 'guest') {
    return NextResponse.json(
      { error: '会員ログインが必要です。', requiredRole: 'member' },
      { status: 401 }
    );
  }
  if (effectiveMinRole === 'owner' && callerRole === 'guest') {
    return NextResponse.json(
      {
        error:
          accessMode === 'owner_only'
            ? OWNER_ONLY_ACCESS_ERROR_MESSAGE
            : 'オーナー権限でのログインが必要です。',
        requiredRole: 'owner',
        ...(accessMode === 'owner_only' ? { code: 'OWNER_ONLY_ACCESS' } : {}),
      },
      { status: 401 }
    );
  }
  if (effectiveMinRole === 'owner' && callerRole !== 'owner') {
    return NextResponse.json(
      {
        error:
          accessMode === 'owner_only'
            ? OWNER_ONLY_ACCESS_ERROR_MESSAGE
            : 'この操作はオーナー専用です（403 Forbidden）。',
        requiredRole: 'owner',
        ...(accessMode === 'owner_only' ? { code: 'OWNER_ONLY_ACCESS' } : {}),
      },
      { status: 403 }
    );
  }
  return null;
}

function enforcePublicRateLimit(
  req: NextRequest,
  matched: AllowedBackendRoute,
  callerRole: CallerRole,
  routePath: string
): { blockedResponse?: NextResponse; headers: Record<string, string> } {
  if (matched.minRole !== 'guest') {
    return { headers: {} };
  }
  const ip = extractClientIp(req.headers);
  const policy = getPublicRateLimitPolicy(callerRole);
  const bucketKey = `${callerRole}:${routePath}:${ip}`;
  const result = getSharedPublicRateLimiter().consume(bucketKey, policy.limit, policy.windowMs);
  const headers = buildRateLimitHeaders(result);
  if (!result.allowed) {
    return {
      headers,
      blockedResponse: NextResponse.json(
        {
          error: 'リクエストが集中しています。しばらく待ってから再度お試しください。',
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: result.retryAfterSeconds,
        },
        { status: 429, headers }
      ),
    };
  }
  return { headers };
}

function resolveUpstreamTarget(req: NextRequest, segments: string[]): {
  baseUrl?: URL;
  targetUrl?: URL;
  errorResponse?: NextResponse;
} {
  const rawBase = process.env.REALESTATE_API_BASE_URL?.trim();
  if (!rawBase) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            'REALESTATE_API_BASE_URL が未設定です。モックモードまたは環境変数を設定してください。',
          code: 'UPSTREAM_NOT_CONFIGURED',
        },
        { status: 503 }
      ),
    };
  }

  let baseUrl: URL;
  try {
    baseUrl = validateUpstreamBaseUrl(rawBase);
  } catch (err) {
    return {
      errorResponse: NextResponse.json(
        { error: err instanceof Error ? err.message : '接続先 URL の設定が不正です。' },
        { status: 500 }
      ),
    };
  }

  const targetUrl = new URL(`/api/${segments.join('/')}`, baseUrl);
  if (req.method === 'GET') {
    const incomingUrl = new URL(req.url);
    incomingUrl.searchParams.forEach((value, key) => {
      if (key.length <= 40 && value.length <= 200) {
        targetUrl.searchParams.append(key, value);
      }
    });
  }
  return { baseUrl, targetUrl };
}

function checkPublicCache(
  method: string,
  routePath: string,
  callerRole: CallerRole,
  searchParams: URLSearchParams,
  rateHeaders: Record<string, string>
): { hitResponse?: NextResponse; cacheCtx?: PublicCacheContext; cacheBypass: boolean } {
  const rule = getPublicCacheRule(method, routePath);
  if (!rule) {
    return { cacheBypass: false };
  }
  // Never serve or populate shared public cache for authenticated member/owner responses
  if (callerRole !== 'guest') {
    return { cacheBypass: true };
  }
  const key = buildCanonicalCacheKey(method, routePath, searchParams);
  const cached = getSharedPublicResponseCache().get(key);
  if (cached !== null) {
    const headers = {
      ...rateHeaders,
      ...buildPublicCacheHeaders('HIT', rule.ttlMs),
    };
    return {
      hitResponse: NextResponse.json(cached, { status: 200, headers }),
      cacheBypass: false,
    };
  }
  return { cacheCtx: { key, ttlMs: rule.ttlMs }, cacheBypass: false };
}

async function parseRequestBody(
  req: NextRequest,
  matched: AllowedBackendRoute
): Promise<{ bodyText?: string; errorResponse?: NextResponse }> {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return {};
  }
  try {
    const rawJson = (await req.json()) as Record<string, unknown>;
    if (matched.checkTargetUrlBody && typeof rawJson.url === 'string' && rawJson.url.trim()) {
      rawJson.url = validateTargetPropertyUrl(rawJson.url.trim());
    }
    return { bodyText: JSON.stringify(rawJson) };
  } catch (err) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : 'リクエスト JSON の解析または URL 検証に失敗しました。',
          error_code: 'INVALID_URL',
        },
        { status: 400 }
      ),
    };
  }
}

async function buildUpstreamHeaders(
  session: UserSession | null,
  callerRole: CallerRole,
  bodyText: string | undefined,
  baseOrigin: string
): Promise<{ headers?: Record<string, string>; errorResponse?: NextResponse }> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Viewer-Role': callerRole,
  };
  // Always identify authenticated users by canonical Firebase UID (never forward IAP headers)
  if (session?.uid) headers['X-Viewer-User-Id'] = session.uid;
  if (session?.email) headers['X-Viewer-User-Email'] = session.email;
  if (bodyText !== undefined) headers['Content-Type'] = 'application/json';

  const apiKey = cleanApiKey(process.env.REALESTATE_API_KEY);
  if (apiKey) headers['X-API-KEY'] = apiKey;

  try {
    const gcpAuthHeader = await getCloudRunIdTokenHeader(baseOrigin);
    if (gcpAuthHeader) {
      headers['X-Serverless-Authorization'] = gcpAuthHeader;
    }
    return { headers };
  } catch (err) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : 'Cloud Run IAM OIDC トークンの取得に失敗しました。',
        },
        { status: 502 }
      ),
    };
  }
}

function buildResponseHeaders(params: {
  rateHeaders: Record<string, string>;
  cacheCtx?: PublicCacheContext;
  cacheBypass: boolean;
  isCacheableSuccess: boolean;
}): Record<string, string> {
  const { rateHeaders, cacheCtx, cacheBypass, isCacheableSuccess } = params;
  if (cacheCtx && isCacheableSuccess) {
    return { ...rateHeaders, ...buildPublicCacheHeaders('MISS', cacheCtx.ttlMs) };
  }
  if (cacheBypass) {
    return { ...rateHeaders, ...buildPublicCacheHeaders('BYPASS') };
  }
  return { ...rateHeaders };
}

async function buildJsonUpstreamResponse(
  res: Response,
  params: {
    rateHeaders: Record<string, string>;
    cacheCtx?: PublicCacheContext;
    cacheBypass: boolean;
  }
): Promise<NextResponse> {
  const data = await res.json().catch(() => ({}));
  const isCacheableSuccess = res.status === 200;
  if (params.cacheCtx && isCacheableSuccess) {
    getSharedPublicResponseCache().set(params.cacheCtx.key, data, params.cacheCtx.ttlMs);
  }
  const responseHeaders = buildResponseHeaders({
    rateHeaders: params.rateHeaders,
    cacheCtx: params.cacheCtx,
    cacheBypass: params.cacheBypass,
    isCacheableSuccess,
  });
  return NextResponse.json(data, { status: res.status, headers: responseHeaders });
}

function buildUpstreamErrorResponse(
  err: unknown,
  timeoutMs: number,
  rateHeaders: Record<string, string>
): NextResponse {
  const isAbort = err instanceof Error && err.name === 'AbortError';
  const message = isAbort
    ? `バックエンド API の応答がタイムアウトしました（${Math.round(timeoutMs / 1000)}秒）。`
    : 'バックエンド API との通信に失敗しました。';
  return NextResponse.json(
    { error: message, code: isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR' },
    { status: isAbort ? 504 : 502, headers: rateHeaders }
  );
}

async function executeUpstreamFetch(params: {
  targetUrl: URL;
  method: string;
  headers: Record<string, string>;
  bodyText?: string;
  timeoutMs: number;
  rateHeaders: Record<string, string>;
  cacheCtx?: PublicCacheContext;
  cacheBypass: boolean;
}): Promise<NextResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const res = await fetch(params.targetUrl.toString(), {
      method: params.method,
      headers: params.headers,
      body: params.bodyText,
      cache: 'no-store',
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return await buildJsonUpstreamResponse(res, params);
    }
    const text = await res.text();
    return NextResponse.json(
      {
        error: res.ok ? undefined : `Upstream returned HTTP ${res.status}`,
        detail: text.slice(0, 400),
      },
      { status: res.status, headers: params.rateHeaders }
    );
  } catch (err) {
    return buildUpstreamErrorResponse(err, params.timeoutMs, params.rateHeaders);
  } finally {
    clearTimeout(timer);
  }
}

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  const matched = matchAllowedRoute(req.method, segments);
  if (!matched) {
    return NextResponse.json(
      { error: '許可されていないバックエンドエンドポイントです。' },
      { status: 404 }
    );
  }

  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: '不正なオリジンからのリクエストです（CSRF 検証エラー）。' },
      { status: 403 }
    );
  }

  const session = await verifyRequestSession(req);
  const callerRole = resolveSessionRole(session);
  const roleError = enforceRoleAccess(matched, callerRole);
  if (roleError) return roleError;

  const routePath = segments.join('/');
  const rateLimit = enforcePublicRateLimit(req, matched, callerRole, routePath);
  if (rateLimit.blockedResponse) return rateLimit.blockedResponse;

  const target = resolveUpstreamTarget(req, segments);
  if (target.errorResponse || !target.baseUrl || !target.targetUrl) {
    return target.errorResponse!;
  }

  const cacheCheck = checkPublicCache(
    req.method,
    routePath,
    callerRole,
    target.targetUrl.searchParams,
    rateLimit.headers
  );
  if (cacheCheck.hitResponse) return cacheCheck.hitResponse;

  const parsedBody = await parseRequestBody(req, matched);
  if (parsedBody.errorResponse) return parsedBody.errorResponse;

  const upstreamHeaders = await buildUpstreamHeaders(
    session,
    callerRole,
    parsedBody.bodyText,
    target.baseUrl.origin
  );
  if (upstreamHeaders.errorResponse || !upstreamHeaders.headers) {
    return upstreamHeaders.errorResponse!;
  }

  return executeUpstreamFetch({
    targetUrl: target.targetUrl,
    method: req.method,
    headers: upstreamHeaders.headers,
    bodyText: parsedBody.bodyText,
    timeoutMs: matched.timeoutMs,
    rateHeaders: rateLimit.headers,
    cacheCtx: cacheCheck.cacheCtx,
    cacheBypass: cacheCheck.cacheBypass,
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}
