'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  Calculator,
  Flame,
  Landmark,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Shield,
  SlidersHorizontal,
  Target,
  Undo2,
  X,
} from 'lucide-react';
import AuthModal from '@/components/investor/AuthModal';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import { useBlockingLoadingState } from '@/lib/api/loadingTracker';

function getMobileTopBarTitle(pathname: string, isOwner: boolean): string {
  const routes: Array<[string, string]> = [
    ['/settings/admin', 'システム・管理者'],
    ['/settings/filters', 'ピックアップ一次フィルタ'],
    ['/settings/financing', '融資前提＆30:35:35税務'],
    ['/settings/valuation', '査定・DCF・MLモデル'],
    ['/settings', 'マイ条件プリセット'],
    ['/second-opinion', '即席セカンドオピニオン'],
    ['/decisions', '比較・決裁ボード'],
    ['/market', '相場観・答え合わせ'],
  ];
  const matched = routes.find(([prefix]) => pathname.startsWith(prefix));
  if (matched) return matched[1];
  return isOwner ? '日次フィード' : 'EstateScope';
}

interface RoleBadgeStyle {
  label: string;
  cls: string;
}

function getRoleBadgeStyle(role: string, isOwner: boolean): RoleBadgeStyle {
  if (isOwner) {
    return { label: 'OWNER', cls: 'bg-[#f1eafa] text-[#5109ad] border border-[#6f23d0]' };
  }
  if (role === 'member') {
    return { label: 'MEMBER', cls: 'bg-[#dcf0ff] text-[#00428c] border border-[#0066be]' };
  }
  return { label: 'GUEST', cls: 'bg-[#e6e6e6] text-[#1a1a1a] border border-[#949494]' };
}

interface NavLinkClsOpts {
  active: boolean;
  activeBg: string;
  inactiveCls: string;
}

function getNavLinkClass({ active, activeBg, inactiveCls }: NavLinkClsOpts): string {
  const base =
    'w-full min-h-[44px] px-2.5 rounded-lg flex items-center justify-between gap-2 transition-colors whitespace-nowrap';
  return `${base} ${active ? activeBg : inactiveCls}`;
}

interface WorkspaceNavProps {
  pathname: string;
  isOwner: boolean;
  feedBadgeCount: number;
  shortlistedCount: number;
  isDrawer: boolean;
  onSelect: () => void;
}

function WorkspaceNavLinks({
  pathname,
  isOwner,
  feedBadgeCount,
  shortlistedCount,
  isDrawer,
  onSelect,
}: Readonly<WorkspaceNavProps>) {
  const activePrimaryBg = isOwner ? 'bg-[#5109ad] text-white font-bold' : 'bg-[#00428c] text-white font-bold';
  const inactiveWorkspaceCls = isOwner
    ? 'text-[#1a1a1a] font-bold hover:bg-[#f1eafa]'
    : 'text-[#1a1a1a] font-bold hover:bg-[#f0f9ff]';
  const isTriage = pathname === '/triage';
  const isDecisions = pathname.startsWith('/decisions');

  return (
    <nav className="space-y-1" aria-label={isDrawer ? 'ドロワーワークスペース切替' : 'ワークスペース切替'}>
      <div className="px-2 text-[12px] font-bold text-[#4d4d4d]">ワークスペース</div>
      <Link
        href="/triage"
        onClick={onSelect}
        className={`text-[14px] ${getNavLinkClass({ active: isTriage, activeBg: activePrimaryBg, inactiveCls: inactiveWorkspaceCls })}`}
      >
        <span className="inline-flex items-center gap-2 truncate">
          <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">日次フィード</span>
        </span>
        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-bold es-numeric ${
            isTriage ? 'bg-white text-[#1a1a1a]' : 'bg-[#e6e6e6] text-[#1a1a1a]'
          }`}
        >
          {feedBadgeCount}
        </span>
      </Link>

      {isOwner && (
        <>
          <Link
            href="/decisions"
            onClick={onSelect}
            className={`text-[14px] ${getNavLinkClass({
              active: isDecisions,
              activeBg: 'bg-[#5109ad] text-white font-bold',
              inactiveCls: 'text-[#1a1a1a] font-bold hover:bg-[#f1eafa]',
            })}`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">比較・決裁ボード</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold es-numeric ${
                isDecisions ? 'bg-white text-[#5109ad]' : 'bg-[#f1eafa] text-[#5109ad]'
              }`}
            >
              {shortlistedCount}
            </span>
          </Link>

          <Link
            href="/second-opinion"
            onClick={onSelect}
            className={`text-[14px] ${getNavLinkClass({
              active: pathname.startsWith('/second-opinion'),
              activeBg: 'bg-[#5109ad] text-white font-bold',
              inactiveCls: 'text-[#1a1a1a] font-bold hover:bg-[#f1eafa]',
            })}`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Target className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">即席セカンドオピニオン</span>
            </span>
          </Link>
        </>
      )}

      <Link
        href="/market"
        onClick={onSelect}
        className={`text-[14px] ${getNavLinkClass({
          active: pathname.startsWith('/market'),
          activeBg: 'bg-[#00428c] text-white font-bold',
          inactiveCls: 'text-[#1a1a1a] font-bold hover:bg-[#f0f9ff]',
        })}`}
      >
        <span className="inline-flex items-center gap-2 truncate">
          <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">相場観・答え合わせ</span>
        </span>
      </Link>
    </nav>
  );
}

interface SettingsNavProps {
  pathname: string;
  isOwner: boolean;
  summary: { quarantinedAnomalyCount: number };
  isDrawer: boolean;
  onSelect: () => void;
}

function SettingsNavLinks({ pathname, isOwner, summary, isDrawer, onSelect }: Readonly<SettingsNavProps>) {
  const isAdmin = pathname.startsWith('/settings/admin');
  const ownerInactiveCls = 'text-[#4d4d4d] font-bold hover:bg-[#f2f2f2]';
  const ownerActiveBg = 'bg-[#5109ad] text-white font-bold';

  return (
    <nav className="space-y-1 pt-3 border-t border-[#949494]" aria-label={isDrawer ? 'ドロワー設定メニュー' : '設定メニュー'}>
      <div className="px-2 text-[12px] font-bold text-[#4d4d4d]">条件・設定</div>
      <Link
        href="/settings"
        onClick={onSelect}
        className={`text-[13px] ${getNavLinkClass({
          active: pathname === '/settings',
          activeBg: 'bg-[#00428c] text-white font-bold',
          inactiveCls: 'text-[#1a1a1a] font-bold hover:bg-[#f2f2f2]',
        })}`}
      >
        <span className="inline-flex items-center gap-2 truncate">
          <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">マイ条件プリセット</span>
        </span>
      </Link>

      {isOwner && (
        <>
          <Link
            href="/settings/financing"
            onClick={onSelect}
            className={`text-[13px] ${getNavLinkClass({
              active: pathname.startsWith('/settings/financing'),
              activeBg: ownerActiveBg,
              inactiveCls: ownerInactiveCls,
            })}`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">融資前提＆30:35:35税務</span>
            </span>
          </Link>
          <Link
            href="/settings/filters"
            onClick={onSelect}
            className={`text-[13px] ${getNavLinkClass({
              active: pathname.startsWith('/settings/filters'),
              activeBg: ownerActiveBg,
              inactiveCls: ownerInactiveCls,
            })}`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">ピックアップ一次フィルタ</span>
            </span>
          </Link>
          <Link
            href="/settings/valuation"
            onClick={onSelect}
            className={`text-[13px] ${getNavLinkClass({
              active: pathname.startsWith('/settings/valuation'),
              activeBg: ownerActiveBg,
              inactiveCls: ownerInactiveCls,
            })}`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">査定・DCF・MLモデル</span>
            </span>
          </Link>
          <Link
            href="/settings/admin"
            onClick={onSelect}
            className={`text-[13px] ${getNavLinkClass({
              active: isAdmin,
              activeBg: 'bg-[#1a1a1a] text-white font-bold',
              inactiveCls: 'text-[#4d4d4d] font-bold hover:bg-[#f2f2f2]',
            })}`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">設定 &gt; システム・管理者</span>
            </span>
            {summary.quarantinedAnomalyCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold es-numeric shrink-0 ${
                  isAdmin
                    ? 'bg-[#fdeeee] text-[#a90000]'
                    : 'bg-[#fdeeee] border border-[#ce0000] text-[#a90000]'
                }`}
              >
                隔離 {summary.quarantinedAnomalyCount}
              </span>
            )}
          </Link>
        </>
      )}
    </nav>
  );
}

interface AccountFooterProps {
  isGuest: boolean;
  userEmail?: string;
  onSelect: () => void;
  onOpenAuthModal: (reason?: string) => void;
  onLogout: () => void;
}

function DrawerAccountFooter({
  isGuest,
  userEmail,
  onSelect,
  onOpenAuthModal,
  onLogout,
}: Readonly<AccountFooterProps>) {
  if (isGuest) {
    return (
      <div className="space-y-2 pt-3 mt-4 border-t border-[#7f7f7f]">
        <button
          type="button"
          onClick={() => {
            onSelect();
            onOpenAuthModal();
          }}
          className="w-full min-h-[44px] px-3 rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[13px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>ログイン / ロール切替</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 pt-3 mt-4 border-t border-[#7f7f7f]">
      <div className="px-2 text-[12px] text-[#4d4d4d] truncate font-mono" title={userEmail}>
        {userEmail}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            onSelect();
            onOpenAuthModal('別のロール（一般会員 / オーナー）へ切り替えます。');
          }}
          className="min-h-[44px] px-2 rounded-lg border border-[#949494] bg-white hover:bg-[#f2f2f2] text-[12px] font-bold text-[#1a1a1a] cursor-pointer"
        >
          ロール切替
        </button>
        <button
          type="button"
          onClick={() => {
            onSelect();
            onLogout();
          }}
          className="min-h-[44px] px-2 rounded-lg border border-[#949494] bg-white hover:bg-[#f2f2f2] text-[12px] font-bold text-[#1a1a1a] inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>ログアウト</span>
        </button>
      </div>
    </div>
  );
}

interface NavigationMenuContentProps {
  pathname: string;
  isOwner: boolean;
  isGuest: boolean;
  roleBadge: RoleBadgeStyle;
  feedBadgeCount: number;
  shortlistedCount: number;
  summary: { quarantinedAnomalyCount: number };
  userEmail?: string;
  loadingFeed: boolean;
  isDrawer?: boolean;
  onCloseDrawer?: () => void;
  onRefreshFeed: () => void;
  onOpenAuthModal: (reason?: string) => void;
  onLogout: () => void;
}

function NavigationMenuContent({
  pathname,
  isOwner,
  isGuest,
  roleBadge,
  feedBadgeCount,
  shortlistedCount,
  summary,
  userEmail,
  loadingFeed,
  isDrawer = false,
  onCloseDrawer,
  onRefreshFeed,
  onOpenAuthModal,
  onLogout,
}: Readonly<NavigationMenuContentProps>) {
  const closeIfDrawer = () => {
    if (isDrawer && onCloseDrawer) onCloseDrawer();
  };

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="space-y-4">
        <div className="px-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link href="/triage" onClick={closeIfDrawer} className="min-w-0">
              <div className="text-[18px] font-bold tracking-tight text-[#00428c] leading-none">
                EstateScope
              </div>
            </Link>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold leading-none shrink-0 ${roleBadge.cls}`}>
              {roleBadge.label}
            </span>
          </div>
          {isDrawer && onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="メニューを閉じる"
              className="es-target rounded-lg border border-[#949494] bg-white hover:bg-[#f2f2f2] text-[#1a1a1a] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>

        <WorkspaceNavLinks
          pathname={pathname}
          isOwner={isOwner}
          feedBadgeCount={feedBadgeCount}
          shortlistedCount={shortlistedCount}
          isDrawer={isDrawer}
          onSelect={closeIfDrawer}
        />

        {!isGuest && (
          <SettingsNavLinks
            pathname={pathname}
            isOwner={isOwner}
            summary={summary}
            isDrawer={isDrawer}
            onSelect={closeIfDrawer}
          />
        )}

        <div className="pt-2 border-t border-[#e6e6e6]">
          <button
            type="button"
            disabled={loadingFeed}
            onClick={() => {
              onRefreshFeed();
              closeIfDrawer();
            }}
            className="w-full min-h-[44px] px-2.5 rounded-lg text-[13px] font-bold text-[#1a1a1a] hover:bg-[#f2f2f2] flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${loadingFeed ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>最新データを再取得</span>
          </button>
        </div>
      </div>

      <DrawerAccountFooter
        isGuest={isGuest}
        userEmail={userEmail}
        onSelect={closeIfDrawer}
        onOpenAuthModal={onOpenAuthModal}
        onLogout={onLogout}
      />
    </div>
  );
}

interface MobileBottomNavProps {
  pathname: string;
  isOwner: boolean;
  isGuest: boolean;
  shortlistedCount: number;
  favoritesCount: number;
  onOpenAuthModal: () => void;
  onOpenFavorites: () => void;
}

function MobileBottomNav({
  pathname,
  isOwner,
  isGuest,
  shortlistedCount,
  favoritesCount,
  onOpenAuthModal,
  onOpenFavorites,
}: Readonly<MobileBottomNavProps>) {
  if (isOwner) {
    const ownerTabs = [
      { href: '/triage', label: 'フィード', icon: Flame },
      { href: '/decisions', label: shortlistedCount > 0 ? `比較(${shortlistedCount})` : '比較', icon: LayoutGrid },
      { href: '/second-opinion', label: '即席診断', icon: Target },
      { href: '/market', label: '相場観', icon: BarChart3 },
    ];
    return (
      <div className="grid grid-cols-4 gap-1">
        {ownerTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
                isActive
                  ? 'bg-[#f1eafa] text-[#5109ad] font-bold border border-[#6f23d0]'
                  : 'text-[#4d4d4d] font-bold'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-[11px] leading-none whitespace-nowrap es-numeric">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    );
  }

  const publicActiveCls = 'bg-[#dcf0ff] text-[#00428c] font-bold border border-[#0066be]';
  const publicInactiveCls = 'text-[#4d4d4d] font-bold';

  if (isGuest) {
    return (
      <div className="grid grid-cols-3 gap-1">
        <Link
          href="/triage"
          className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
            pathname === '/triage' ? publicActiveCls : publicInactiveCls
          }`}
        >
          <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="text-[11px] leading-none whitespace-nowrap">フィード</span>
        </Link>
        <Link
          href="/market"
          className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
            pathname.startsWith('/market') ? publicActiveCls : publicInactiveCls
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="text-[11px] leading-none whitespace-nowrap">相場観</span>
        </Link>
        <button
          type="button"
          onClick={onOpenAuthModal}
          className="min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[#00428c] font-bold cursor-pointer"
        >
          <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="text-[11px] leading-none whitespace-nowrap">ログイン</span>
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-4 gap-1">
      <Link
        href="/triage"
        className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
          pathname === '/triage' ? publicActiveCls : publicInactiveCls
        }`}
      >
        <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="text-[11px] leading-none whitespace-nowrap">フィード</span>
      </Link>
      <button
        type="button"
        onClick={onOpenFavorites}
        className="min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[#4d4d4d] font-bold cursor-pointer"
      >
        <Bookmark className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="text-[11px] leading-none whitespace-nowrap es-numeric">
          保存{favoritesCount > 0 ? `(${favoritesCount})` : ''}
        </span>
      </button>
      <Link
        href="/market"
        className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
          pathname.startsWith('/market') ? publicActiveCls : publicInactiveCls
        }`}
      >
        <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="text-[11px] leading-none whitespace-nowrap">相場観</span>
      </Link>
      <Link
        href="/settings"
        className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
          pathname.startsWith('/settings') ? publicActiveCls : publicInactiveCls
        }`}
      >
        <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="text-[11px] leading-none whitespace-nowrap">マイ条件</span>
      </Link>
    </div>
  );
}

interface FeedStatusBannersProps {
  feedNotice: string | null;
  loadingFeed: boolean;
  isMockMode: boolean;
  isOwner: boolean;
  onRefreshFeed: () => void;
}

function FeedStatusBanners({
  feedNotice,
  loadingFeed,
  isMockMode,
  isOwner,
  onRefreshFeed,
}: Readonly<FeedStatusBannersProps>) {
  return (
    <>
      {feedNotice && (
        <div
          role="alert"
          className="mb-3 rounded-lg border-2 border-[#ec0000] bg-[#fff5f5] px-4 py-3 text-[#1a1a1a] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-[#ec0000] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-[13px] leading-snug">
              <p className="font-bold text-[#b80000]">本番 API から物件データを取得できませんでした</p>
              <p className="text-[#333333] mt-0.5">{feedNotice}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefreshFeed}
            disabled={loadingFeed}
            className="min-h-[44px] px-3.5 rounded-lg bg-[#ec0000] text-white hover:bg-[#b80000] text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loadingFeed ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>再読み込み</span>
          </button>
        </div>
      )}
      {isMockMode && (
        <div
          role="status"
          className="mb-3 rounded-lg border-2 border-[#946b00] bg-[#fffbeb] px-4 py-2.5 text-[#1a1a1a] flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 text-[13px] font-bold text-[#755300]">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              モックデータ表示中（表示されている物件・URL はテスト用の架空データであり実在しません）
            </span>
          </div>
          {isOwner && (
            <Link
              href="/settings/admin"
              className="text-[12px] font-bold underline text-[#00428c] whitespace-nowrap"
            >
              接続モード設定を開く
            </Link>
          )}
        </div>
      )}
    </>
  );
}

interface OwnerUndoToastProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

function OwnerUndoToast({ message, onUndo, onDismiss }: Readonly<OwnerUndoToastProps>) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[72px] lg:bottom-6 left-3 right-3 lg:left-auto lg:right-6 lg:max-w-md z-50 bg-[#1a1a1a] text-white border border-[#7f7f7f] rounded-lg px-4 py-3 flex items-center justify-between gap-3"
    >
      <p className="text-[13px] leading-snug truncate">{message}</p>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          className="min-h-[44px] px-3 rounded-lg bg-white text-[#1a1a1a] hover:bg-[#e6e6e6] text-[13px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
        >
          <Undo2 className="w-4 h-4" aria-hidden="true" />
          <span>元に戻す</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="通知を閉じる"
          className="es-target text-white hover:text-[#ffd43d] inline-flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

interface MobileSlideDrawerProps {
  open: boolean;
  onClose: () => void;
  navProps: NavigationMenuContentProps;
}

function MobileSlideDrawer({ open, onClose, navProps }: Readonly<MobileSlideDrawerProps>) {
  if (!open) return null;
  return (
    <div
      id="mobile-nav-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="ナビゲーションメニュー"
      className="lg:hidden fixed inset-0 z-50 flex"
    >
      <button
        type="button"
        aria-label="背景をタップしてメニューを閉じる"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 cursor-pointer"
      />
      <div className="relative z-10 w-[290px] max-w-[85vw] h-full bg-white border-r border-[#7f7f7f] overflow-y-auto px-3 py-4 shadow-2xl">
        <NavigationMenuContent {...navProps} isDrawer onCloseDrawer={onClose} />
      </div>
    </div>
  );
}

export default function InvestorShell({ children }: Readonly<{ children: ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const {
    initialAuthConfig,
    currentUser,
    role,
    isGuest,
    isOwner,
    checkingSession,
    iapError,
    authModalOpen,
    authModalReason,
    openAuthModal,
    closeAuthModal,
    handleAuthenticated,
    handleLogout,
    favorites,
    items,
    summary,
    apiMode,
    usedFallbackMock,
    feedNotice,
    loadingFeed,
    refreshFeed,
    undoToast,
    undoTriage,
    dismissUndoToast,
  } = useInvestorApp();

  const { active: isApiLoading } = useBlockingLoadingState();
  const isBusy = checkingSession || isApiLoading;

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileDrawerOpen]);

  if (checkingSession) {
    return <div className="min-h-screen bg-[#f2f2f2]" aria-busy="true" />;
  }

  const cleanItems = items.filter((i) => !i.isAnomaly && i.isPublished);
  const shortlistedCount = cleanItems.filter((i) => i.triage.status === 'shortlisted').length;
  const feedBadgeCount = isOwner ? summary.unreviewedCount : cleanItems.length;
  const mobileTitle = getMobileTopBarTitle(pathname, isOwner);
  const roleBadge = getRoleBadgeStyle(role, isOwner);

  const sharedNavProps = {
    pathname,
    isOwner,
    isGuest,
    roleBadge,
    feedBadgeCount,
    shortlistedCount,
    summary,
    userEmail: currentUser?.email,
    loadingFeed,
    onRefreshFeed: () => void refreshFeed(),
    onOpenAuthModal: (reason?: string) => openAuthModal(reason),
    onLogout: () => void handleLogout(),
  };

  return (
    <div
      className="min-h-screen bg-[#f2f2f2] text-[#1a1a1a] flex"
      inert={isBusy || undefined}
      aria-busy={isBusy || undefined}
    >
      {/* Desktop 240px Hybrid Sidebar (DADS v2.18.5 — >= 3:1 border #7f7f7f, >= 44px targets) */}
      <aside
        aria-label="メインナビゲーション"
        className="hidden lg:flex lg:flex-col lg:w-[240px] lg:shrink-0 bg-white border-r border-[#7f7f7f] sticky top-0 h-screen overflow-y-auto px-3 py-4"
      >
        <NavigationMenuContent {...sharedNavProps} />
      </aside>

      {/* Mobile Slide-In Hamburger Drawer */}
      <MobileSlideDrawer
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        navProps={sharedNavProps}
      />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Slim Mobile App Bar (Icon-only 44x44 Hamburger + Title + Role Badge) */}
        <header className="lg:hidden sticky top-0 z-30 min-h-[52px] bg-white border-b border-[#7f7f7f] px-2 py-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="メニューを開く"
              aria-expanded={mobileDrawerOpen}
              aria-controls="mobile-nav-drawer"
              className="min-h-[44px] min-w-[44px] rounded-lg text-[#1a1a1a] hover:bg-[#f2f2f2] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <h1 className="text-[16px] font-bold text-[#1a1a1a] truncate">{mobileTitle}</h1>
          </div>

          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 mr-1 ${roleBadge.cls}`}>
            {roleBadge.label}
          </span>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-3 py-3 pb-[80px] lg:px-5 lg:py-4 lg:pb-8">
          <FeedStatusBanners
            feedNotice={feedNotice}
            loadingFeed={loadingFeed}
            isMockMode={apiMode === 'mock' || usedFallbackMock}
            isOwner={isOwner}
            onRefreshFeed={() => void refreshFeed()}
          />
          {children}
        </main>
      </div>

      {/* Undo Toast (Owner Optimistic Triage) */}
      {isOwner && undoToast && (
        <OwnerUndoToast
          message={undoToast.message}
          onUndo={() => void undoTriage()}
          onDismiss={dismissUndoToast}
        />
      )}

      {/* Mobile Bottom Nav (>= 60px, deduplicated role-strict tabs, >= 44px targets) */}
      <nav
        aria-label="モバイルナビゲーション"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[60px] bg-white border-t border-[#7f7f7f] px-2 py-1.5"
      >
        <MobileBottomNav
          pathname={pathname}
          isOwner={isOwner}
          isGuest={isGuest}
          shortlistedCount={shortlistedCount}
          favoritesCount={favorites.length}
          onOpenAuthModal={() => openAuthModal()}
          onOpenFavorites={() => router.push('/triage?tab=favorites')}
        />
      </nav>

      {/* Sign-In / Role Switch Modal */}
      <AuthModal
        open={authModalOpen}
        reason={authModalReason}
        iapError={iapError}
        initialConfig={initialAuthConfig}
        onClose={closeAuthModal}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
