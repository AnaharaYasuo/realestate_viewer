import { NextRequest, NextResponse } from 'next/server';
import { isIapEnabled, issueSessionToken, verifyIapHeaders } from '@/lib/auth-server';

/**
 * Auto-authenticates users arriving through Google Cloud IAP (Cloud Run native IAP)
 * without requiring any manual login form or OAuth Client ID setup.
 */
export async function GET(req: NextRequest) {
  if (!isIapEnabled()) {
    return NextResponse.json({
      authenticated: false,
      iapEnabled: false,
    });
  }

  const result = await verifyIapHeaders(req);
  if (result.status === 'ok') {
    const issued = issueSessionToken({
      email: result.user.email,
      name: result.user.name,
      role: result.user.role,
      authMode: 'iap',
    });
    return NextResponse.json({
      authenticated: true,
      iapEnabled: true,
      token: issued.token,
      user: issued.user,
    });
  }

  if (result.status === 'misconfigured') {
    return NextResponse.json(
      {
        authenticated: false,
        iapEnabled: true,
        error:
          'サーバー設定エラー: IAP_ENABLED=true ですが IAP_AUDIENCE が未設定のため、署名検証を完了できません。',
      },
      { status: 503 }
    );
  }

  if (result.status === 'forbidden') {
    return NextResponse.json(
      {
        authenticated: false,
        iapEnabled: true,
        error: `アカウント ${result.email} は許可リスト（ALLOWED_GOOGLE_EMAILS）に登録されていません。`,
      },
      { status: 403 }
    );
  }

  return NextResponse.json(
    {
      authenticated: false,
      iapEnabled: true,
      error: 'Google Cloud IAP の署名付き認証ヘッダー（X-Goog-IAP-JWT-Assertion）が確認できませんでした。',
    },
    { status: 401 }
  );
}
