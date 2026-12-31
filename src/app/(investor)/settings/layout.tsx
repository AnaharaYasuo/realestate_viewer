'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import AccountDeletionCard from '@/components/investor/AccountDeletionCard';
import AccountLinkingCard from '@/components/investor/AccountLinkingCard';
import { useInvestorApp } from '@/components/investor/InvestorProvider';

interface SettingsTabDef {
  href: string;
  label: string;
  exact?: boolean;
  badgeCount?: number;
}

export default function SettingsSectionLayout({ children }: Readonly<{ children: ReactNode }>) {
  const pathname = usePathname();
  const { isOwner, isGuest, summary } = useInvestorApp();
  const isRootSettings = pathname === '/settings';

  const tabs: SettingsTabDef[] = [
    { href: '/settings', label: 'マイ条件', exact: true },
    ...(isOwner
      ? [
          { href: '/settings/financing', label: '融資・税務' },
          { href: '/settings/filters', label: '一次フィルタ' },
          { href: '/settings/valuation', label: '査定モデル' },
          {
            href: '/settings/admin',
            label: 'システム管理',
            badgeCount: summary.quarantinedAnomalyCount,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      {!isGuest && isOwner && (
        <nav
          aria-label="設定セクション切替"
          className="bg-white border border-[#7f7f7f] rounded-lg overflow-hidden"
        >
          <div className="flex items-center overflow-x-auto">
            {tabs.map((tab) => {
              const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] px-3.5 border-b-[3px] text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'border-[#5109ad] text-[#5109ad] bg-[#f1eafa]/45'
                      : 'border-transparent text-[#4d4d4d] hover:bg-[#f2f2f2]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badgeCount !== undefined && tab.badgeCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold es-numeric bg-[#fdeeee] border border-[#ce0000] text-[#a90000]">
                      {tab.badgeCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
      {children}
      {isRootSettings && (
        <>
          <AccountLinkingCard />
          <AccountDeletionCard />
        </>
      )}
    </div>
  );
}
