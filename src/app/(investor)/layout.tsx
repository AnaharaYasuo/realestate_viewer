import type { ReactNode } from 'react';
import {
  getPublicGoogleClientId,
  isGoogleOAuthConfigured,
  isIapAudienceConfigured,
  isIapEnabled,
  isPreviewLoginEnabled,
} from '@/lib/auth-server';
import { InvestorProvider } from '@/components/investor/InvestorProvider';
import InvestorShell from '@/components/investor/InvestorShell';

export const dynamic = 'force-dynamic';

export default function InvestorLayout({ children }: { children: ReactNode }) {
  const initialAuthConfig = {
    iapEnabled: isIapEnabled(),
    iapAudienceConfigured: isIapAudienceConfigured(),
    googleOAuthConfigured: isGoogleOAuthConfigured(),
    googleClientId: getPublicGoogleClientId(),
    previewLoginEnabled: isPreviewLoginEnabled(),
    upstreamApiConfigured: Boolean(process.env.REALESTATE_API_BASE_URL?.trim()),
  };

  return (
    <InvestorProvider initialAuthConfig={initialAuthConfig}>
      <InvestorShell>{children}</InvestorShell>
    </InvestorProvider>
  );
}
