import { NextRequest, NextResponse } from 'next/server';
import {
  isSameOriginRequest,
  resolveSessionRole,
  verifyRequestSession,
} from '@/lib/auth-session';
import {
  cleanApiKey,
  getCloudRunIdTokenHeader,
  validateTargetPropertyUrl,
  validateUpstreamBaseUrl,
} from '@/lib/upstream-api';

type MinRole = 'guest' | 'member' | 'owner';

interface AllowedBackendRoute {
  methods: Set<string>;
  pattern: RegExp;
  timeoutMs: number;
  minRole: MinRole;
  checkTargetUrlBody?: boolean;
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

  if (matched.minRole === 'member' && callerRole === 'guest') {
    return NextResponse.json(
      { error: '会員ログインが必要です。', requiredRole: 'member' },
      { status: 401 }
    );
  }
  if (matched.minRole === 'owner') {
    if (callerRole === 'guest') {
      return NextResponse.json(
        { error: 'オーナー権限でのログインが必要です。', requiredRole: 'owner' },
        { status: 401 }
      );
    }
    if (callerRole !== 'owner') {
      return NextResponse.json(
        { error: 'この操作はオーナー専用です（403 Forbidden）。', requiredRole: 'owner' },
        { status: 403 }
      );
    }
  }

  const rawBase = process.env.REALESTATE_API_BASE_URL?.trim();
  if (!rawBase) {
    return NextResponse.json(
      {
        error: 'REALESTATE_API_BASE_URL が未設定です。モックモードまたは環境変数を設定してください。',
        code: 'UPSTREAM_NOT_CONFIGURED',
      },
      { status: 503 }
    );
  }

  let baseUrl: URL;
  try {
    baseUrl = validateUpstreamBaseUrl(rawBase);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '接続先 URL の設定が不正です。' },
      { status: 500 }
    );
  }

  const upstreamPath = `/api/${segments.join('/')}`;
  const targetUrl = new URL(upstreamPath, baseUrl);
  // Forward safe query params for GET requests
  if (req.method === 'GET') {
    const incomingUrl = new URL(req.url);
    incomingUrl.searchParams.forEach((value, key) => {
      if (key.length <= 40 && value.length <= 200) {
        targetUrl.searchParams.append(key, value);
      }
    });
  }

  let bodyText: string | undefined;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      const rawJson = (await req.json()) as Record<string, unknown>;
      if (matched.checkTargetUrlBody && typeof rawJson.url === 'string' && rawJson.url.trim()) {
        rawJson.url = validateTargetPropertyUrl(rawJson.url.trim());
      }
      bodyText = JSON.stringify(rawJson);
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : 'リクエスト JSON の解析または URL 検証に失敗しました。',
          error_code: 'INVALID_URL',
        },
        { status: 400 }
      );
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Viewer-Role': callerRole,
  };
  // Always identify authenticated users by canonical Firebase UID (never forward IAP headers)
  if (session?.uid) {
    headers['X-Viewer-User-Id'] = session.uid;
  }
  if (session?.email) {
    headers['X-Viewer-User-Email'] = session.email;
  }
  if (bodyText !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const apiKey = cleanApiKey(process.env.REALESTATE_API_KEY);
  if (apiKey) {
    headers['X-API-KEY'] = apiKey;
  }

  try {
    const gcpAuthHeader = await getCloudRunIdTokenHeader(baseUrl.origin);
    if (gcpAuthHeader) {
      headers['X-Serverless-Authorization'] = gcpAuthHeader;
    }
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Cloud Run IAM OIDC トークンの取得に失敗しました。',
      },
      { status: 502 }
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), matched.timeoutMs);

  try {
    const res = await fetch(targetUrl.toString(), {
      method: req.method,
      headers,
      body: bodyText,
      cache: 'no-store',
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json().catch(() => ({}));
      return NextResponse.json(data, { status: res.status });
    }
    const text = await res.text();
    return NextResponse.json(
      {
        error: res.ok ? undefined : `Upstream returned HTTP ${res.status}`,
        detail: text.slice(0, 400),
      },
      { status: res.status }
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return NextResponse.json(
      {
        error: isAbort
          ? `バックエンド API の応答がタイムアウトしました（${Math.round(matched.timeoutMs / 1000)}秒）。`
          : 'バックエンド API との通信に失敗しました。',
        code: isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR',
      },
      { status: isAbort ? 504 : 502 }
    );
  } finally {
    clearTimeout(timer);
  }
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
