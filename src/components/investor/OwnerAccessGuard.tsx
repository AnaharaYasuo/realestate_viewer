'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import AuthGate from '@/components/AuthGate';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import { mapLineAuthErrorMessage } from '@/lib/access-control';

interface OwnerAccessGuardProps {
  children: ReactNode;
}

function readInitialLineAuthError(): string | null {
  if (globalThis.window === undefined) return null;
  const params = new URLSearchParams(globalThis.window.location.search);
  return mapLineAuthErrorMessage(params.get('lineAuthError'));
}

export default function OwnerAccessGuard({ children }: Readonly<OwnerAccessGuardProps>) {
  const { initialAuthConfig, isOwner, checkingSession, handleAuthenticated } = useInvestorApp();
  const [lineAuthError, setLineAuthError] = useState<string | null>(null);

  useEffect(() => {
    setLineAuthError(readInitialLineAuthError());
  }, []);

  if (initialAuthConfig.accessMode !== 'owner_only') {
    return <>{children}</>;
  }

  if (checkingSession) {
    return <div className="min-h-screen bg-[#f2f2f2]" aria-busy="true" />;
  }

  if (!isOwner) {
    return (
      <AuthGate
        initialConfig={initialAuthConfig}
        initialError={lineAuthError}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return <>{children}</>;
}
