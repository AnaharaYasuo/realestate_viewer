import { NextRequest, NextResponse } from 'next/server';
import { SAMPLE_PROPERTIES } from '@/data/sampleProperties';
import { requireAuthorizedSession } from '@/lib/auth-server';
import { fetchPropertiesFromUpstream } from '@/lib/upstream-api';
import type { PropertiesApiResponse } from '@/types/realestate';

export async function GET(req: NextRequest) {
  const session = await requireAuthorizedSession(req);
  if (!session) {
    return NextResponse.json(
      { error: '認証が必要です。許可された Google アカウントでログインしてください。' },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const company = searchParams.get('company')?.trim() || undefined;
  const propertyType = searchParams.get('property_type')?.trim() || undefined;
  const query = searchParams.get('q')?.trim() || undefined;

  const upstreamConfigured = Boolean(process.env.REALESTATE_API_BASE_URL?.trim());

  if (upstreamConfigured) {
    try {
      const upstream = await fetchPropertiesFromUpstream({
        userEmail: session.email,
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

  let filtered = SAMPLE_PROPERTIES;
  if (company && company !== 'all') {
    filtered = filtered.filter((item) => item.company === company);
  }
  if (propertyType && propertyType !== 'all') {
    filtered = filtered.filter((item) => item.propertyType === propertyType);
  }
  if (query) {
    const q = query.toLowerCase();
    filtered = filtered.filter(
      (item) =>
        item.propertyName.toLowerCase().includes(q) ||
        item.address.toLowerCase().includes(q) ||
        item.traffic.toLowerCase().includes(q)
    );
  }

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
