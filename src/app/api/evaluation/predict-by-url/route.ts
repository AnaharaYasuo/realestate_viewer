import { NextRequest, NextResponse } from 'next/server';
import { isSameOriginRequest, verifyRequestSession } from '@/lib/auth-session';
import { predictByUrlFromUpstream, validateTargetPropertyUrl } from '@/lib/upstream-api';

const ALLOWED_TYPES = new Set(['mansion', 'kodate', 'tochi', 'apartment']);

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { success: false, message: '不正なオリジンからのリクエストです（CSRF 検証エラー）。' },
      { status: 403 }
    );
  }
  const session = await verifyRequestSession(req);
  if (!session) {
    return NextResponse.json(
      { success: false, message: '認証が必要です。ログインしてください。' },
      { status: 401 }
    );
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { success: false, message: 'この操作はオーナー専用です（403 Forbidden）。' },
      { status: 403 }
    );
  }

  if (!process.env.REALESTATE_API_BASE_URL?.trim()) {
    return NextResponse.json(
      {
        success: false,
        error_code: 'UPSTREAM_NOT_CONFIGURED',
        message:
          'REALESTATE_API_BASE_URL が未設定です。AI Studio の Settings → Secrets に REALESTATE_API_BASE_URL と REALESTATE_API_KEY を登録してください。',
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    if (!rawUrl) {
      return NextResponse.json(
        { success: false, message: '物件詳細ページの URL を入力してください。' },
        { status: 400 }
      );
    }

    let safeUrl: string;
    try {
      safeUrl = validateTargetPropertyUrl(rawUrl);
    } catch (e) {
      return NextResponse.json(
        {
          success: false,
          message: e instanceof Error ? e.message : '無効な URL 形式です。',
        },
        { status: 400 }
      );
    }

    const rawType = typeof body.property_type === 'string' ? body.property_type.trim().toLowerCase() : '';
    const propertyType = ALLOWED_TYPES.has(rawType)
      ? (rawType as 'mansion' | 'kodate' | 'tochi' | 'apartment')
      : null;

    const interiorRaw = Number(body.interior_score ?? 3.0);
    const layoutRaw = Number(body.layout_score ?? 3.0);
    const interiorScore = Number.isFinite(interiorRaw)
      ? Math.min(5.0, Math.max(1.0, interiorRaw))
      : 3.0;
    const layoutScore = Number.isFinite(layoutRaw)
      ? Math.min(5.0, Math.max(1.0, layoutRaw))
      : 3.0;

    const result = await predictByUrlFromUpstream({
      url: safeUrl,
      property_type: propertyType,
      interior_score: interiorScore,
      layout_score: layoutScore,
      force_refresh: Boolean(body.force_refresh),
    });

    return NextResponse.json(result.data, { status: result.status });
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'realestate-api の応答がタイムアウトしました（30秒）。コールドスタート直後の場合は再度お試しください。'
        : 'realestate-api への査定リクエストに失敗しました。';
    return NextResponse.json({ success: false, message }, { status: 502 });
  }
}
