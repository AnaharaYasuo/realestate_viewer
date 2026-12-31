import type { ReactNode } from 'react';
import { getPublicAuthConfig } from '@/lib/auth-session';
import { InvestorProvider } from '@/components/investor/InvestorProvider';
import InvestorShell from '@/components/investor/InvestorShell';

export const dynamic = 'force-dynamic';

export default function InvestorLayout({ children }: { children: ReactNode }) {
  const initialAuthConfig = getPublicAuthConfig();

  return (
    <InvestorProvider initialAuthConfig={initialAuthConfig}>
      <InvestorShell>{children}</InvestorShell>
    </InvestorProvider>
  );
}
