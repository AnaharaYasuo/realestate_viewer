import { NextRequest, NextResponse } from 'next/server';
import {
  findAllowlistEntry,
  issueSessionToken,
  verifyGoogleIdToken,
} from '@/lib/auth-server';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { idToken?: unknown };
    if (typeof body.idToken !== 'string' || body.idToken.trim().length < 20) {
      return NextResponse.json(
        { error: '有効な Google ID トークンが送信されていません。' },
        { status: 400 }
      );
    }

    const verified = await verifyGoogleIdToken(body.idToken.trim());
    const allowed = findAllowlistEntry(verified.email);

    if (!allowed) {
      return NextResponse.json(
        {
          error: `アカウント ${verified.email} は閲覧許可リストに登録されていません。管理者に追加を依頼してください。`,
          code: 'ACCOUNT_NOT_ALLOWED',
        },
        { status: 403 }
      );
    }

    const issued = issueSessionToken({
      email: allowed.email,
      name: verified.name,
      role: allowed.role,
      authMode: 'google_id_token',
    });

    return NextResponse.json(issued, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Google アカウントの認証検証に失敗しました。';
    return NextResponse.json({ error: message }, { status: 401 });
  }
}
