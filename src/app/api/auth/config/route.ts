import { NextResponse } from 'next/server';
import {
  getPublicGoogleClientId,
  isGoogleOAuthConfigured,
  isIapAudienceConfigured,
  isIapEnabled,
  isPreviewLoginEnabled,
} from '@/lib/auth-server';

export async function GET() {
  return NextResponse.json({
    iapEnabled: isIapEnabled(),
    iapAudienceConfigured: isIapAudienceConfigured(),
    googleOAuthConfigured: isGoogleOAuthConfigured(),
    googleClientId: getPublicGoogleClientId(),
    previewLoginEnabled: isPreviewLoginEnabled(),
    upstreamApiConfigured: Boolean(process.env.REALESTATE_API_BASE_URL?.trim()),
  });
}
