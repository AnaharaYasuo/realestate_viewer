import { NextRequest, NextResponse } from 'next/server';
import {
  addAllowlistEntry,
  getAllowlist,
  isIapEnabled,
  removeAllowlistEntry,
  requireAuthorizedSession,
} from '@/lib/auth-server';

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export async function GET(req: NextRequest) {
  const session = await requireAuthorizedSession(req);
  if (!session) {
    return NextResponse.json({ error: '認証が必要です。' }, { status: 401 });
  }

  const iapManaged = isIapEnabled();

  if (session.role !== 'admin') {
    const own = getAllowlist().filter((e) => e.email === session.email);
    return NextResponse.json({
      entries: own,
      canManage: false,
      managedBy: iapManaged ? 'gcp_iap' : 'preview_memory',
    });
  }

  return NextResponse.json({
    entries: getAllowlist(),
    canManage: !iapManaged,
    managedBy: iapManaged ? 'gcp_iap' : 'preview_memory',
  });
}

export async function POST(req: NextRequest) {
  const session = await requireAuthorizedSession(req);
  if (!session) {
    return NextResponse.json({ error: '認証が必要です。' }, { status: 401 });
  }
  if (isIapEnabled()) {
    return NextResponse.json(
      {
        error:
          '本番 IAP 稼働中は許可アカウントを GCP IAM（roles/iap.httpsResourceAccessor）と Terraform（ALLOWED_GOOGLE_EMAILS）で一元管理してください。',
      },
      { status: 403 }
    );
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { error: '許可アカウントの変更には管理者権限が必要です。' },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      email?: unknown;
      role?: unknown;
      note?: unknown;
    };
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = body.role === 'admin' ? 'admin' : 'viewer';
    const note = typeof body.note === 'string' ? body.note.slice(0, 120) : '';

    if (email.length > 254 || !EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: '有効な Google メールアドレスを入力してください。' },
        { status: 400 }
      );
    }

    const entry = addAllowlistEntry(email, role, note, session.email);
    return NextResponse.json({ entry, entries: getAllowlist() }, { status: 201 });
  } catch {
    return NextResponse.json({ error: '入力内容の解析に失敗しました。' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await requireAuthorizedSession(req);
  if (!session) {
    return NextResponse.json({ error: '認証が必要です。' }, { status: 401 });
  }
  if (isIapEnabled()) {
    return NextResponse.json(
      {
        error:
          '本番 IAP 稼働中は許可アカウントを GCP IAM（roles/iap.httpsResourceAccessor）と Terraform（ALLOWED_GOOGLE_EMAILS）で一元管理してください。',
      },
      { status: 403 }
    );
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { error: '許可アカウントの削除には管理者権限が必要です。' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const email = searchParams.get('email')?.trim().toLowerCase() || '';
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: '削除対象のメールアドレスが不正です。' }, { status: 400 });
  }

  const result = removeAllowlistEntry(email);
  if (!result.removed) {
    return NextResponse.json({ error: result.reason }, { status: 400 });
  }

  return NextResponse.json({ entries: getAllowlist() });
}
