import { NextRequest, NextResponse } from 'next/server';
import { isSameOriginRequest, verifyRequestSession } from '@/lib/auth-session';
import {
  predictByConditionsFromUpstream,
  type PredictConditionType,
} from '@/lib/upstream-api';

const VALID_TYPES = new Set<PredictConditionType>(['mansion', 'kodate', 'tochi', 'apartment']);

const ALLOWED_NUMBER_FIELDS = new Set([
  'price',
  'railwayWalkMinute1',
  'senyuMenseki',
  'balconyMenseki',
  'shozaikai',
  'souKaisu',
  'kanrihi',
  'syuzenTsumitate',
  'tatemonoMenseki',
  'tochiMenseki',
  'grossYield',
  'annualRent',
  'monthlyRent',
  'maguchi',
  'roadWidth',
  'is_furuya',
  'has_demolition_condition',
  'furuya_bldg_area',
  'kagechi_ratio',
]);

const ALLOWED_STRING_FIELDS = new Set([
  'address',
  'address1',
  'address2',
  'station1',
  'railway1',
  'chikunengetsuStr',
  'kouzou',
  'kenri',
  'chimoku',
  'biko',
  'floorPlan',
  'muki',
  'kanriKeitai',
  'roadDirection',
  'roadType',
  'roadStructure',
  'setsudou',
  'setback',
  'genkyo',
]);

function clampScore(v: unknown, fallback = 3.0): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(5.0, Math.max(1.0, Math.round(n * 10) / 10));
}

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

  try {
    const body = (await req.json()) as {
      property_type?: string;
      property_data?: Record<string, unknown>;
      interior_score?: number;
      layout_score?: number;
    };

    const pType = String(body.property_type || '').trim().toLowerCase() as PredictConditionType;
    if (!VALID_TYPES.has(pType)) {
      return NextResponse.json(
        { success: false, message: '物件種別は mansion / kodate / tochi / apartment から選択してください。' },
        { status: 400 }
      );
    }

    const rawData = body.property_data;
    if (!rawData || typeof rawData !== 'object') {
      return NextResponse.json(
        { success: false, message: 'property_data が指定されていません。' },
        { status: 400 }
      );
    }

    const sanitized: Record<string, string | number> = {};
    for (const [key, val] of Object.entries(rawData)) {
      if (val === null || val === undefined || val === '') continue;
      if (ALLOWED_NUMBER_FIELDS.has(key)) {
        const num = Number(val);
        if (Number.isFinite(num) && num >= 0) {
          sanitized[key] = num;
        }
      } else if (ALLOWED_STRING_FIELDS.has(key)) {
        const str = String(val).trim().slice(0, 300);
        if (str) sanitized[key] = str;
      }
    }

    const price = Number(sanitized.price);
    const address = typeof sanitized.address === 'string' ? sanitized.address : '';
    if (!Number.isFinite(price) || price <= 0) {
      return NextResponse.json(
        { success: false, message: '価格（円）は正の数値で入力してください。' },
        { status: 400 }
      );
    }
    if (!address) {
      return NextResponse.json(
        { success: false, message: '住所を入力してください。' },
        { status: 400 }
      );
    }

    if (pType === 'mansion' && !(Number(sanitized.senyuMenseki) > 0)) {
      return NextResponse.json(
        { success: false, message: '区分マンション査定には専有面積（㎡）が必須です。' },
        { status: 400 }
      );
    }
    if (pType === 'kodate' && (!(Number(sanitized.tatemonoMenseki) > 0) || !(Number(sanitized.tochiMenseki) > 0))) {
      return NextResponse.json(
        { success: false, message: '戸建査定には建物延床面積（㎡）と土地面積（㎡）が必須です。' },
        { status: 400 }
      );
    }
    if (pType === 'tochi' && !(Number(sanitized.tochiMenseki) > 0)) {
      return NextResponse.json(
        { success: false, message: '土地査定には土地面積（㎡）が必須です。' },
        { status: 400 }
      );
    }
    if (
      pType === 'apartment' &&
      (!(Number(sanitized.tatemonoMenseki) > 0) ||
        !(Number(sanitized.tochiMenseki) > 0) ||
        !(Number(sanitized.grossYield) > 0) ||
        !(Number(sanitized.annualRent) > 0))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: '一棟アパート査定には建物面積・土地面積・表面利回り・年間想定賃料が必須です。',
        },
        { status: 400 }
      );
    }

    const { status, data } = await predictByConditionsFromUpstream({
      property_type: pType,
      property_data: sanitized,
      interior_score: clampScore(body.interior_score, 3.0),
      layout_score: clampScore(body.layout_score, 3.0),
    });

    return NextResponse.json(data, { status: status >= 200 && status < 600 ? status : 502 });
  } catch (err) {
    const message = err instanceof Error ? err.message : '条件査定の実行中にエラーが発生しました。';
    if (message === 'REALESTATE_API_BASE_URL_NOT_CONFIGURED') {
      return NextResponse.json(
        {
          success: false,
          message:
            'REALESTATE_API_BASE_URL が未設定です。AI Studio の Settings → Secrets に本番 API URL と API キーを設定してください。',
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
