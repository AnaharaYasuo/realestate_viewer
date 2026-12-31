import { NextRequest, NextResponse } from 'next/server';
import { isSameOriginRequest, verifyRequestSession } from '@/lib/auth-session';
import { getFirebaseAdminAuth } from '@/lib/firebase-admin';
import type { AllowlistEntry } from '@/types/realestate';

export async function GET(req: NextRequest) {
  const session = await verifyRequestSession(req);
  if (!session) {
    return NextResponse.json({ error: '認証が必要です。' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      {
        entries: [
          {
            email: session.email || session.uid,
            role: 'viewer',
            note: '一般会員（Firebase Authentication）',
            addedAt: session.authenticatedAt,
            addedBy: 'firebase_auth',
          },
        ],
        canManage: false,
        managedBy: 'firebase_auth',
      },
      { status: 200 }
    );
  }

  try {
    const list = await getFirebaseAdminAuth().listUsers(100);
    const entries: AllowlistEntry[] = list.users.map((u) => {
      const claims = (u.customClaims ?? {}) as Record<string, unknown>;
      const isOwner = claims.role === 'owner' || claims.role === 'admin';
      const providers = u.providerData.map((p) => p.providerId).join(', ') || 'custom';
      return {
        email: u.email || `uid:${u.uid}`,
        role: isOwner ? 'admin' : 'viewer',
        note: `Firebase Auth (${providers}) / UID: ${u.uid}`,
        addedAt: u.metadata.creationTime || new Date().toISOString(),
        addedBy: 'firebase_auth',
      };
    });
    return NextResponse.json({
      entries,
      canManage: false,
      managedBy: 'firebase_auth',
    });
  } catch (err) {
    console.warn(
      '[FirebaseAuth] Failed to list Firebase users:',
      err instanceof Error ? err.message : String(err)
    );
    return NextResponse.json({
      entries: [
        {
          email: session.email || `uid:${session.uid}`,
          role: 'admin',
          note: `オーナー（Firebase Custom Claims / UID: ${session.uid}）`,
          addedAt: session.authenticatedAt,
          addedBy: 'firebase_auth',
        },
      ],
      canManage: false,
      managedBy: 'firebase_auth',
    });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'CSRF 検証エラーです。' }, { status: 403 });
  }
  const session = await verifyRequestSession(req);
  if (!session) {
    return NextResponse.json({ error: '認証が必要です。' }, { status: 401 });
  }
  return NextResponse.json(
    {
      error:
        'インメモリ許可リストは廃止されました。権限（owner / member）は Firebase Custom Claims 管理コマンド（scripts/set-owner-claim.mjs）および Terraform IAP 設定で管理してください。',
    },
    { status: 403 }
  );
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'CSRF 検証エラーです。' }, { status: 403 });
  }
  const session = await verifyRequestSession(req);
  if (!session) {
    return NextResponse.json({ error: '認証が必要です。' }, { status: 401 });
  }
  return NextResponse.json(
    {
      error:
        'インメモリ許可リストは廃止されました。アカウント削除や権限剥奪は Firebase Console または管理コマンド（scripts/set-owner-claim.mjs）で実行してください。',
    },
    { status: 403 }
  );
}
