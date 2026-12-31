import type { ReactNode } from 'react';
import { getPublicAuthConfig } from '@/lib/auth-session';
import { InvestorProvider } from '@/components/investor/InvestorProvider';
import InvestorShell from '@/components/investor/InvestorShell';
import OwnerAccessGuard from '@/components/investor/OwnerAccessGuard';

export const dynamic = 'force-dynamic';

export default function InvestorLayout({ children }: Readonly<{ children: ReactNode }>) {
  const initialAuthConfig = getPublicAuthConfig();

  return (
    <InvestorProvider initialAuthConfig={initialAuthConfig}>
      <OwnerAccessGuard>
        <InvestorShell>{children}</InvestorShell>
      </OwnerAccessGuard>
    </InvestorProvider>
  );
}
