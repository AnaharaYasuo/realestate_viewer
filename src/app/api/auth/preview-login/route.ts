import { NextRequest, NextResponse } from 'next/server';
import {
  findAllowlistEntry,
  getAllowlist,
  isPreviewLoginEnabled,
  issueSessionToken,
} from '@/lib/auth-server';

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export async function POST(req: NextRequest) {
  // Fail-closed: strictly disabled in production or whenever IAP / Google OAuth is active
  if (!isPreviewLoginEnabled()) {
    return NextResponse.json(
      {
        error: '本番環境または本番認証（Cloud Run IAP / Google OAuth）有効時は簡易ログインを利用できません。',
      },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as { email?: unknown; previewRole?: unknown };
    let allowed = undefined;

    if (body.previewRole === 'owner' || body.previewRole === 'member') {
      const targetRole = body.previewRole === 'owner' ? 'admin' : 'viewer';
      allowed = getAllowlist().find((entry) => entry.role === targetRole);
      if (!allowed) {
        return NextResponse.json(
          { error: '該当ロールのプレビューアカウントが見つかりません。' },
          { status: 404 }
        );
      }
    } else {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

      if (email.length > 254 || !EMAIL_RE.test(email)) {
        return NextResponse.json(
          { error: '有効な Google メールアドレスを入力してください。' },
          { status: 400 }
        );
      }

      allowed = findAllowlistEntry(email);
      if (!allowed) {
        return NextResponse.json(
          {
            error: `閲覧拒否（403）: ${email} は許可された Google アカウントに含まれていません。`,
            code: 'ACCOUNT_NOT_ALLOWED',
          },
          { status: 403 }
        );
      }
    }

    const issued = issueSessionToken({
      email: allowed.email,
      name: allowed.email.split('@')[0],
      role: allowed.role,
      authMode: 'preview_verified',
    });

    return NextResponse.json(issued, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'リクエストの解析に失敗しました。' }, { status: 400 });
  }
}
