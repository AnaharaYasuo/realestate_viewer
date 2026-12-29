'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  Calculator,
  Filter,
  Flame,
  Inbox,
  Landmark,
  LayoutGrid,
  ListFilter,
  LogIn,
  LogOut,
  RefreshCw,
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  Undo2,
  X,
} from 'lucide-react';
import AuthModal from '@/components/investor/AuthModal';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import { useBlockingLoadingState } from '@/lib/api/loadingTracker';
import type { OfficialChannelId, TriageStatus } from '@/types/estatescope';

const OFFICIAL_CHANNELS: Array<{ id: OfficialChannelId; label: string }> = [
  { id: 'daily_picks', label: '日次割安ピックアップ' },
  { id: 'all', label: 'すべての公開物件' },
  { id: 'p10_bargains', label: 'P10割安お宝' },
  { id: 'price_drops', label: '値下げ速報' },
  { id: 'kanto_core', label: '首都圏1都3県' },
  { id: 'invest_apartment', label: '一棟アパート' },
  { id: 'high_yield_vintage', label: '築古高利回り' },
];

const OWNER_TRIAGE_BOXES: Array<{ id: TriageStatus; label: string }> = [
  { id: 'unreviewed', label: '未確認' },
  { id: 'shortlisted', label: '検討中' },
  { id: 'watching', label: '値下げ待ち' },
  { id: 'passed', label: '見送り' },
];

function getMobileTopBarTitle(pathname: string, isOwner: boolean): string {
  if (pathname.startsWith('/settings/admin')) return 'システム・管理者';
  if (pathname.startsWith('/settings/filters')) return 'ピックアップ一次フィルタ設定';
  if (pathname.startsWith('/settings/financing')) return '融資前提＆30:35:35税務';
  if (pathname.startsWith('/settings/valuation')) return '査定・DCF・MLモデル';
  if (pathname.startsWith('/settings')) return 'マイ条件プリセット';
  if (pathname.startsWith('/second-opinion')) return '即席セカンドオピニオン';
  if (pathname.startsWith('/decisions')) return '比較・決裁ボード';
  if (pathname.startsWith('/market')) return '相場観・市場答え合わせ';
  return isOwner ? '日次フィード（Owner）' : 'EstateScope 日次フィード';
}

export default function InvestorShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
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
    profiles,
    activeChannel,
    setActiveChannel,
    ownerInboxBox,
    setOwnerInboxBox,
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

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#f2f2f2]" aria-busy="true" />
    );
  }

  const cleanItems = items.filter((i) => !i.isAnomaly && i.isPublished);
  const shortlistedCount = cleanItems.filter((i) => i.triage.status === 'shortlisted').length;
  const watchingCount = cleanItems.filter((i) => i.triage.status === 'watching').length;
  const passedCount = cleanItems.filter((i) => i.triage.status === 'passed').length;

  const triageBoxCounts: Record<TriageStatus, number> = {
    unreviewed: summary.unreviewedCount,
    shortlisted: shortlistedCount,
    watching: watchingCount,
    passed: passedCount,
  };

  const selectChannelAndGoHome = (next: typeof activeChannel) => {
    setActiveChannel(next);
    setOwnerInboxBox(null);
    if (pathname !== '/triage') {
      router.push('/triage');
    }
  };

  const selectTriageBox = (box: TriageStatus) => {
    setOwnerInboxBox(box);
    if (pathname !== '/triage') {
      router.push('/triage');
    }
  };

  const mobileTitle = getMobileTopBarTitle(pathname, isOwner);

  const roleBadge = isOwner
    ? { label: 'OWNER', cls: 'bg-[#f1eafa] text-[#5109ad] border border-[#6f23d0]' }
    : role === 'member'
    ? { label: 'MEMBER', cls: 'bg-[#dcf0ff] text-[#00428c] border border-[#0066be]' }
    : { label: 'GUEST', cls: 'bg-[#e6e6e6] text-[#1a1a1a] border border-[#949494]' };

  return (
    <div
      className="min-h-screen bg-[#f2f2f2] text-[#1a1a1a] flex"
      inert={isBusy || undefined}
      aria-busy={isBusy || undefined}
    >
      {/* Desktop 240px Hybrid Sidebar (DADS v2.18.5 — >= 3:1 border #7f7f7f, >= 44px targets) */}
      <aside
        aria-label="メインナビゲーション"
        className="hidden lg:flex lg:flex-col lg:justify-between lg:w-[240px] lg:shrink-0 bg-white border-r border-[#7f7f7f] sticky top-0 h-screen overflow-y-auto px-3 py-4"
      >
        <div className="space-y-4">
          {/* Brand + Role Indicator */}
          <div className="px-1 flex items-center justify-between gap-2">
            <Link href="/triage" className="min-w-0">
              <div className="text-[18px] font-bold tracking-tight text-[#00428c] leading-none">
                EstateScope
              </div>
            </Link>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold leading-none shrink-0 ${roleBadge.cls}`}>
              {roleBadge.label}
            </span>
          </div>

          {/* Tier 1: Workspace Switcher */}
          <nav className="space-y-1" aria-label="ワークスペース切替">
            <div className="px-2 text-[12px] font-bold text-[#4d4d4d]">ワークスペース</div>
            <Link
              href="/triage"
              onClick={() => setOwnerInboxBox(null)}
              className={`w-full min-h-[44px] px-2.5 rounded-lg text-[14px] flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                pathname === '/triage' && !ownerInboxBox
                  ? isOwner
                    ? 'bg-[#5109ad] text-white font-bold'
                    : 'bg-[#00428c] text-white font-bold'
                  : 'text-[#1a1a1a] font-bold hover:bg-[#f0f9ff]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Flame className="w-4 h-4 shrink-0" />
                <span className="truncate">日次フィード</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold es-numeric ${
                  pathname === '/triage' && !ownerInboxBox
                    ? 'bg-white text-[#1a1a1a]'
                    : 'bg-[#e6e6e6] text-[#1a1a1a]'
                }`}
              >
                {isOwner ? summary.unreviewedCount : cleanItems.length}
              </span>
            </Link>

            <Link
              href="/market"
              className={`w-full min-h-[44px] px-2.5 rounded-lg text-[14px] flex items-center gap-2 transition-colors whitespace-nowrap ${
                pathname.startsWith('/market')
                  ? 'bg-[#00428c] text-white font-bold'
                  : 'text-[#1a1a1a] font-bold hover:bg-[#f0f9ff]'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="truncate">相場観・答え合わせ</span>
            </Link>

            {/* Owner-Exclusive Dedicated Workspaces (Strictly hidden from Guest & Member) */}
            {isOwner && (
              <>
                <Link
                  href="/decisions"
                  className={`w-full min-h-[44px] px-2.5 rounded-lg text-[14px] flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                    pathname.startsWith('/decisions')
                      ? 'bg-[#5109ad] text-white font-bold'
                      : 'text-[#1a1a1a] font-bold hover:bg-[#f1eafa]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <LayoutGrid className="w-4 h-4 shrink-0" />
                    <span className="truncate">比較・決裁ボード</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold es-numeric ${
                      pathname.startsWith('/decisions')
                        ? 'bg-white text-[#5109ad]'
                        : 'bg-[#f1eafa] text-[#5109ad]'
                    }`}
                  >
                    {shortlistedCount}
                  </span>
                </Link>

                <Link
                  href="/second-opinion"
                  className={`w-full min-h-[44px] px-2.5 rounded-lg text-[14px] flex items-center gap-2 transition-colors whitespace-nowrap ${
                    pathname.startsWith('/second-opinion')
                      ? 'bg-[#5109ad] text-white font-bold'
                      : 'text-[#1a1a1a] font-bold hover:bg-[#f1eafa]'
                  }`}
                >
                  <Target className="w-4 h-4 shrink-0" />
                  <span className="truncate">即席セカンドオピニオン</span>
                </Link>
              </>
            )}
          </nav>

          {/* Tier 2: My Condition Presets (Member / Owner) + Official Channels */}
          <div className="space-y-1.5 pt-2 border-t border-[#949494]">
            <div className="px-2 flex items-center justify-between">
              <span className="text-[12px] font-bold text-[#4d4d4d]">マイ条件プリセット</span>
              {!isGuest && (
                <Link href="/settings" className="text-[12px] es-link font-bold">
                  編集
                </Link>
              )}
            </div>

            {isGuest ? (
              <button
                type="button"
                onClick={() =>
                  openAuthModal('マイ条件プリセットの保存とお気に入り同期には会員ログインが必要です。')
                }
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-[#0066be] bg-[#f0f9ff] hover:bg-[#dcf0ff] text-[13px] font-bold text-[#00428c] text-left inline-flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="truncate">ログインして条件を保存</span>
              </button>
            ) : (
              <div className="space-y-1">
                {profiles.map((p) => {
                  const isActive =
                    pathname === '/triage' &&
                    !ownerInboxBox &&
                    activeChannel.type === 'preset' &&
                    activeChannel.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectChannelAndGoHome({ type: 'preset', id: p.id })}
                      className={`w-full min-h-[44px] px-2.5 rounded-lg text-[13px] flex items-center justify-between gap-2 text-left cursor-pointer ${
                        isActive
                          ? 'bg-[#dcf0ff] text-[#00428c] font-bold border border-[#0066be]'
                          : 'text-[#1a1a1a] hover:bg-[#f2f2f2]'
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1 pt-2 border-t border-[#949494]">
            <div className="px-2 text-[12px] font-bold text-[#4d4d4d]">公式チャンネル</div>
            {OFFICIAL_CHANNELS.map((ch) => {
              const isActive =
                pathname === '/triage' &&
                !ownerInboxBox &&
                activeChannel.type === 'official' &&
                activeChannel.id === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => selectChannelAndGoHome({ type: 'official', id: ch.id })}
                  className={`w-full min-h-[44px] px-2.5 rounded-lg text-[13px] flex items-center gap-2 text-left cursor-pointer ${
                    isActive
                      ? 'bg-[#dcf0ff] text-[#00428c] font-bold border border-[#0066be]'
                      : 'text-[#1a1a1a] hover:bg-[#f2f2f2]'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{ch.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tier 3 (Owner ONLY): 4-State Triage Boxes */}
          {isOwner && (
            <div className="space-y-1 pt-2 border-t border-[#949494]">
              <div className="px-2 text-[12px] font-bold text-[#5109ad]">トリアージ箱（4状態）</div>
              {OWNER_TRIAGE_BOXES.map((box) => {
                const isActive = pathname === '/triage' && ownerInboxBox === box.id;
                return (
                  <button
                    key={box.id}
                    type="button"
                    onClick={() => selectTriageBox(box.id)}
                    className={`w-full min-h-[44px] px-2.5 rounded-lg text-[13px] flex items-center justify-between gap-2 cursor-pointer ${
                      isActive
                        ? 'bg-[#f1eafa] text-[#5109ad] font-bold border border-[#6f23d0]'
                        : 'text-[#1a1a1a] hover:bg-[#f2f2f2]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Inbox className="w-3.5 h-3.5 shrink-0" />
                      <span>{box.label}</span>
                    </span>
                    <span className="text-[12px] font-bold es-numeric text-[#4d4d4d]">
                      {triageBoxCounts[box.id]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Settings + Separated Owner Settings + Account Control */}
        <div className="space-y-2 pt-3 mt-4 border-t border-[#7f7f7f]">
          {!isGuest && (
            <Link
              href="/settings"
              className={`w-full min-h-[44px] px-2.5 rounded-lg text-[13px] flex items-center gap-2 ${
                pathname === '/settings'
                  ? 'bg-[#00428c] text-white font-bold'
                  : 'text-[#1a1a1a] font-bold hover:bg-[#f2f2f2]'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span className="truncate">マイ条件プリセット</span>
            </Link>
          )}

          {/* Owner-only separated settings routes */}
          {isOwner && (
            <div className="space-y-1 pt-2 border-t border-[#949494]">
              <Link
                href="/settings/financing"
                className={`w-full min-h-[44px] px-2.5 rounded-lg text-[13px] flex items-center gap-2 ${
                  pathname.startsWith('/settings/financing')
                    ? 'bg-[#5109ad] text-white font-bold'
                    : 'text-[#4d4d4d] font-bold hover:bg-[#f2f2f2]'
                }`}
              >
                <Landmark className="w-4 h-4 shrink-0" />
                <span className="truncate">融資前提＆30:35:35税務</span>
              </Link>
              <Link
                href="/settings/filters"
                className={`w-full min-h-[44px] px-2.5 rounded-lg text-[13px] flex items-center gap-2 ${
                  pathname.startsWith('/settings/filters')
                    ? 'bg-[#5109ad] text-white font-bold'
                    : 'text-[#4d4d4d] font-bold hover:bg-[#f2f2f2]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span className="truncate">ピックアップ一次フィルタ</span>
              </Link>
              <Link
                href="/settings/valuation"
                className={`w-full min-h-[44px] px-2.5 rounded-lg text-[13px] flex items-center gap-2 ${
                  pathname.startsWith('/settings/valuation')
                    ? 'bg-[#5109ad] text-white font-bold'
                    : 'text-[#4d4d4d] font-bold hover:bg-[#f2f2f2]'
                }`}
              >
                <Calculator className="w-4 h-4 shrink-0" />
                <span className="truncate">査定・DCF・MLモデル</span>
              </Link>
              <Link
                href="/settings/admin"
                className={`w-full min-h-[44px] px-2.5 rounded-lg text-[13px] flex items-center gap-2 ${
                  pathname.startsWith('/settings/admin')
                    ? 'bg-[#1a1a1a] text-white font-bold'
                    : 'text-[#4d4d4d] font-bold hover:bg-[#f2f2f2]'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span className="truncate">設定 &gt; システム・管理者</span>
              </Link>
            </div>
          )}

          {/* Account Action */}
          {isGuest ? (
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[13px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>ログイン / ロール切替</span>
            </button>
          ) : (
            <div className="space-y-1.5 pt-1">
              <div className="px-2 text-[12px] text-[#4d4d4d] truncate font-mono" title={currentUser?.email}>
                {currentUser?.email}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => openAuthModal('別のロール（一般会員 / オーナー）へ切り替えます。')}
                  className="min-h-[44px] px-2 rounded-lg border border-[#949494] bg-white hover:bg-[#f2f2f2] text-[12px] font-bold text-[#1a1a1a] cursor-pointer"
                >
                  ロール切替
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="min-h-[44px] px-2 rounded-lg border border-[#949494] bg-white hover:bg-[#f2f2f2] text-[12px] font-bold text-[#1a1a1a] inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>ログアウト</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile App Bar (>= 56px height, <= 15% viewport cap combined with BottomNav) */}
        {!pathname.startsWith('/settings/filters') && (
          <header className="lg:hidden sticky top-0 z-30 min-h-[56px] bg-white border-b border-[#7f7f7f] px-3 py-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-[16px] font-bold text-[#1a1a1a] truncate">{mobileTitle}</h1>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${roleBadge.cls}`}>
                {roleBadge.label}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void refreshFeed()}
                disabled={loadingFeed}
                aria-label="最新データを再取得"
                className="es-target rounded-lg border border-[#949494] bg-white text-[#1a1a1a] inline-flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loadingFeed ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => openAuthModal()}
                className={`min-h-[44px] px-3 rounded-lg text-[12px] font-bold whitespace-nowrap cursor-pointer ${
                  isGuest
                    ? 'bg-[#00428c] text-white'
                    : 'border border-[#949494] bg-white text-[#1a1a1a]'
                }`}
              >
                {isGuest ? 'ログイン' : '切替'}
              </button>
            </div>
          </header>
        )}

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-3 py-3 pb-[80px] lg:px-5 lg:py-4 lg:pb-8">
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
                onClick={() => void refreshFeed()}
                disabled={loadingFeed}
                className="min-h-[44px] px-3.5 rounded-lg bg-[#ec0000] text-white hover:bg-[#b80000] text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${loadingFeed ? 'animate-spin' : ''}`} />
                <span>再読み込み</span>
              </button>
            </div>
          )}
          {(apiMode === 'mock' || usedFallbackMock) && (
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
          {children}
        </main>
      </div>

      {/* Undo Toast (Owner Optimistic Triage) */}
      {isOwner && undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[72px] lg:bottom-6 left-3 right-3 lg:left-auto lg:right-6 lg:max-w-md z-50 bg-[#1a1a1a] text-white border border-[#7f7f7f] rounded-lg px-4 py-3 flex items-center justify-between gap-3"
        >
          <p className="text-[13px] leading-snug truncate">{undoToast.message}</p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void undoTriage()}
              className="min-h-[44px] px-3 rounded-lg bg-white text-[#1a1a1a] hover:bg-[#e6e6e6] text-[13px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              <span>元に戻す</span>
            </button>
            <button
              type="button"
              onClick={dismissUndoToast}
              aria-label="通知を閉じる"
              className="es-target text-white hover:text-[#ffd43d] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav (>= 60px, role-strict tabs, >= 44px targets) */}
      <nav
        aria-label="モバイルナビゲーション"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[60px] bg-white border-t border-[#7f7f7f] px-2 py-1.5"
      >
        {isOwner ? (
          <div className="grid grid-cols-4 gap-1">
            {[
              { href: '/triage', label: '仕分け', icon: ListFilter },
              { href: '/second-opinion', label: '即席診断', icon: Target },
              { href: '/decisions', label: '比較', icon: LayoutGrid },
              { href: '/settings', label: '条件・設定', icon: Settings },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive =
                tab.href === '/settings'
                  ? pathname.startsWith('/settings')
                  : pathname.startsWith(tab.href);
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
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[11px] leading-none whitespace-nowrap">{tab.label}</span>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-1">
            <Link
              href="/triage"
              className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
                pathname === '/triage'
                  ? 'bg-[#dcf0ff] text-[#00428c] font-bold border border-[#0066be]'
                  : 'text-[#4d4d4d] font-bold'
              }`}
            >
              <Flame className="w-4 h-4 shrink-0" />
              <span className="text-[11px] leading-none whitespace-nowrap">フィード</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                if (isGuest) {
                  openAuthModal('お気に入り一覧の確認には会員ログインが必要です。');
                } else {
                  router.push('/triage?tab=favorites');
                }
              }}
              className="min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[#4d4d4d] font-bold cursor-pointer"
            >
              <Bookmark className="w-4 h-4 shrink-0" />
              <span className="text-[11px] leading-none whitespace-nowrap">
                お気に入り{!isGuest && favorites.length > 0 ? `(${favorites.length})` : ''}
              </span>
            </button>
            <Link
              href="/market"
              className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
                pathname.startsWith('/market')
                  ? 'bg-[#dcf0ff] text-[#00428c] font-bold border border-[#0066be]'
                  : 'text-[#4d4d4d] font-bold'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="text-[11px] leading-none whitespace-nowrap">相場観</span>
            </Link>
            {isGuest ? (
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[#00428c] font-bold cursor-pointer"
              >
                <Star className="w-4 h-4 shrink-0" />
                <span className="text-[11px] leading-none whitespace-nowrap">ログイン</span>
              </button>
            ) : (
              <Link
                href="/settings"
                className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 ${
                  pathname.startsWith('/settings')
                    ? 'bg-[#dcf0ff] text-[#00428c] font-bold border border-[#0066be]'
                    : 'text-[#4d4d4d] font-bold'
                }`}
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span className="text-[11px] leading-none whitespace-nowrap">マイ条件</span>
              </Link>
            )}
          </div>
        )}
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
