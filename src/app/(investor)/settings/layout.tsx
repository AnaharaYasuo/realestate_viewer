'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import AccountLinkingCard from '@/components/investor/AccountLinkingCard';

export default function SettingsSectionLayout({ children }: Readonly<{ children: ReactNode }>) {
  const pathname = usePathname();
  const isRootSettings = pathname === '/settings';

  return (
    <>
      {children}
      {isRootSettings && <AccountLinkingCard />}
    </>
  );
}
