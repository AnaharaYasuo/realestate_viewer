import { NextRequest, NextResponse } from 'next/server';
import { SAMPLE_PROPERTIES } from '@/data/sampleProperties';
import {
  OWNER_ONLY_ACCESS_ERROR_MESSAGE,
  isOwnerOnlyAccessMode,
  verifyRequestSession,
} from '@/lib/auth-session';
import { fetchPropertiesFromUpstream } from '@/lib/upstream-api';
import type { PropertiesApiResponse, UserSession } from '@/types/realestate';

async function requireAuthorizedSession(
  req: NextRequest
): Promise<{ session: UserSession } | { errorResponse: NextResponse }> {
  const session = await verifyRequestSession(req);
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: '認証が必要です。ログインしてください。' },
        { status: 401 }
      ),
    };
  }
  if (isOwnerOnlyAccessMode() && session.role !== 'admin') {
    return {
      errorResponse: NextResponse.json(
        { error: OWNER_ONLY_ACCESS_ERROR_MESSAGE, code: 'OWNER_ONLY_ACCESS' },
        { status: 403 }
      ),
    };
  }
  return { session };
}

function filterSampleProperties(params: {
  company?: string;
  propertyType?: string;
  query?: string;
}) {
  let filtered = SAMPLE_PROPERTIES;
  if (params.company && params.company !== 'all') {
    filtered = filtered.filter((item) => item.company === params.company);
  }
  if (params.propertyType && params.propertyType !== 'all') {
    filtered = filtered.filter((item) => item.propertyType === params.propertyType);
  }
  if (params.query) {
    const q = params.query.toLowerCase();
    filtered = filtered.filter(
      (item) =>
        item.propertyName.toLowerCase().includes(q) ||
        item.address.toLowerCase().includes(q) ||
        item.traffic.toLowerCase().includes(q)
    );
  }
  return filtered;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuthorizedSession(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const company = searchParams.get('company')?.trim() || undefined;
  const propertyType = searchParams.get('property_type')?.trim() || undefined;
  const query = searchParams.get('q')?.trim() || undefined;

  if (process.env.REALESTATE_API_BASE_URL?.trim()) {
    try {
      const upstream = await fetchPropertiesFromUpstream({
        userEmail: auth.session.email,
        company,
        propertyType,
        query,
      });

      const response: PropertiesApiResponse = {
        items: upstream.items,
        meta: {
          dataSource: 'realestate_api',
          upstreamConfigured: true,
          totalCount: upstream.items.length,
          lastSyncedAt: upstream.syncedAt,
        },
      };
      return NextResponse.json(response);
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : 'realestate-api への接続に失敗しました。';
      const fallbackNotice = detail.includes('404')
        ? 'realestate-api-prod に /api/viewer/properties が未デプロイのため一覧はプレビュー表示中です（「本番AI査定（URL/条件）」タブはそのまま利用できます）。'
        : `realestate-api からの一覧取得に失敗したためプレビュー表示中です（${detail}）。`;

      const fallbackResponse: PropertiesApiResponse = {
        items: SAMPLE_PROPERTIES,
        meta: {
          dataSource: 'schema_preview',
          upstreamConfigured: true,
          upstreamError: fallbackNotice,
          totalCount: SAMPLE_PROPERTIES.length,
          lastSyncedAt: new Date().toISOString(),
        },
      };
      return NextResponse.json(fallbackResponse);
    }
  }

  const filtered = filterSampleProperties({ company, propertyType, query });
  const response: PropertiesApiResponse = {
    items: filtered,
    meta: {
      dataSource: 'schema_preview',
      upstreamConfigured: false,
      totalCount: filtered.length,
      lastSyncedAt: new Date().toISOString(),
    },
  };

  return NextResponse.json(response);
}
