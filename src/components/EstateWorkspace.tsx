'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Building2,
  Calculator,
  Download,
  GitBranch,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  COMPANY_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertiesApiMeta,
  type PropertiesApiResponse,
  type PropertyRecord,
  type UserSession,
} from '@/types/realestate';
import { getDiscountRate, getReferenceValuation, sanitizeCsvCell } from '@/lib/formatters';
import dynamic from 'next/dynamic';
import AuthGate, { type AuthConfig } from '@/components/AuthGate';
import PropertyExplorer from '@/components/PropertyExplorer';

const TabLoadingFallback = () => (
  <div className="flex h-64 items-center justify-center text-sm text-slate-500">
    画面を読み込んでいます...
  </div>
);

const PropertyInspector = dynamic(() => import('@/components/PropertyInspector'), {
  ssr: false,
});
const MarketAnalyticsView = dynamic(() => import('@/components/MarketAnalyticsView'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const AllowlistAdminView = dynamic(() => import('@/components/AllowlistAdminView'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const RepoIntegrationView = dynamic(() => import('@/components/RepoIntegrationView'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const UrlValuationView = dynamic(() => import('@/components/UrlValuationView'), {
  ssr: false,
  loading: TabLoadingFallback,
});

type NavTab = 'properties' | 'valuation' | 'analytics' | 'allowlist' | 'integration';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Building2 }> = [
  { id: 'properties', label: '物件一覧', icon: Building2 },
  { id: 'valuation', label: '本番AI査定（URL/条件）', icon: Calculator },
  { id: 'analytics', label: '市場・割安分析', icon: BarChart3 },
  { id: 'allowlist', label: '閲覧アカウント管理', icon: ShieldCheck },
  { id: 'integration', label: '既存構成・API連携', icon: GitBranch },
];

const FAVORITES_KEY = 'estatescope_favorites_v1';
const NOTES_KEY = 'estatescope_notes_v1';

interface EstateWorkspaceProps {
  initialAuthConfig: AuthConfig;
}

export default function EstateWorkspace({ initialAuthConfig }: EstateWorkspaceProps) {
  // Security rule: keep session token strictly in JS/React memory (never localStorage)
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(initialAuthConfig.iapEnabled);
  const [iapError, setIapError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('properties');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [serverProperties, setServerProperties] = useState<PropertyRecord[]>([]);
  const [importedProperties, setImportedProperties] = useState<PropertyRecord[] | null>(null);
  const [evaluatedAdditions, setEvaluatedAdditions] = useState<PropertyRecord[]>([]);
  const [meta, setMeta] = useState<PropertiesApiMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedProperty, setSelectedProperty] = useState<PropertyRecord | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const latestFilteredRef = useRef<PropertyRecord[]>([]);

  // Auto-authenticate when running behind Google Cloud Run IAP (zero login clicks)
  useEffect(() => {
    if (!initialAuthConfig.iapEnabled) {
      setCheckingSession(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    fetch('/api/auth/session', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (res.ok && data.authenticated && data.token && data.user) {
          setSessionToken(data.token);
          setCurrentUser(data.user);
        } else if (data.iapEnabled && data.error) {
          setIapError(data.error);
        }
      })
      .catch(() => {
        if (active) {
          setIapError('認証状態の確認がタイムアウトしました。ページを再読み込みしてください。');
        }
      })
      .finally(() => {
        clearTimeout(timer);
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [initialAuthConfig.iapEnabled]);

  // Restore non-sensitive UI preferences (favorites & private memos)
  useEffect(() => {
    try {
      const savedFavs = window.localStorage.getItem(FAVORITES_KEY);
      if (savedFavs) {
        const parsed = JSON.parse(savedFavs);
        if (Array.isArray(parsed)) setFavorites(new Set(parsed.map(String)));
      }
      const savedNotes = window.localStorage.getItem(NOTES_KEY);
      if (savedNotes) {
        const parsed = JSON.parse(savedNotes);
        if (parsed && typeof parsed === 'object') setNotes(parsed);
      }
    } catch {
      // Ignore storage errors in restricted iframes
    }
  }, []);

  const fetchProperties = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/properties', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) {
        setSessionToken(null);
        setCurrentUser(null);
        return;
      }
      const data = (await res.json()) as PropertiesApiResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || '物件データの取得に失敗しました。');
        return;
      }
      setServerProperties(data.items || []);
      setMeta(data.meta || null);
    } catch {
      setError('サーバーとの通信に失敗しました。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionToken) {
      fetchProperties(sessionToken);
    }
  }, [sessionToken, fetchProperties]);

  const activeProperties = [...evaluatedAdditions, ...(importedProperties ?? serverProperties)];

  const handleToggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleChangeNote = useCallback((id: string, value: string) => {
    setNotes((prev) => {
      const next = { ...prev, [id]: value };
      try {
        window.localStorage.setItem(NOTES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleExportCsv = useCallback(() => {
    const source =
      activeTab === 'properties' && latestFilteredRef.current.length > 0
        ? latestFilteredRef.current
        : activeProperties;

    const headers = [
      '物件ID',
      '会社',
      '種別',
      '物件名',
      '住所',
      '交通',
      '掲載価格(万円)',
      'ML/DCF理論価格(万円)',
      '乖離率(%)',
      '期待実質利回り(%)',
      '期待表面利回り(%)',
      '年間CF(万円)',
      'DSCR',
      '積算比率(%)',
      '総合投資スコア',
      'URL',
    ];

    const rows = source.map((item) => {
      const refVal = getReferenceValuation(item);
      const disc = getDiscountRate(item);
      return [
        item.propertyId,
        COMPANY_LABELS[item.company],
        PROPERTY_TYPE_LABELS[item.propertyType],
        item.propertyName,
        item.address,
        item.traffic,
        item.price,
        refVal ?? '',
        disc !== null ? disc.toFixed(1) : '',
        item.evaluation.expectedNetYield ?? '',
        item.evaluation.expectedGrossYield ?? '',
        item.evaluation.cashFlow ?? '',
        item.evaluation.dscr ?? '',
        item.evaluation.sekisanRatio ?? '',
        item.evaluation.totalInvestmentScore ?? '',
        item.pageUrl,
      ]
        .map(sanitizeCsvCell)
        .join(',');
    });

    const csv = `\uFEFF${headers.map(sanitizeCsvCell).join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estatescope_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [activeProperties, activeTab]);

  async function handleLogout() {
    if (sessionToken) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
      }).catch(() => {});
    }
    setSessionToken(null);
    setCurrentUser(null);
    setSelectedProperty(null);
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-xs text-slate-500">
        認証状態を確認しています...
      </div>
    );
  }

  if (!sessionToken || !currentUser) {
    return (
      <AuthGate
        initialConfig={initialAuthConfig}
        initialError={iapError}
        onAuthenticated={(token, user) => {
          setIapError(null);
          setSessionToken(token);
          setCurrentUser(user);
        }}
      />
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? '物件一覧';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[248px] lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-14 px-5 border-b border-slate-200 flex items-center">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            EstateScope
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="メインナビゲーション">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full h-10 px-3 rounded-md text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#0F4C81]/10 text-[#0F4C81]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs space-y-0.5 min-w-0">
            <p className="font-mono text-slate-900 truncate" title={currentUser.email}>
              {currentUser.email}
            </p>
            <p className="text-slate-500">
              {currentUser.role === 'admin' ? '管理者' : '閲覧者'} ·{' '}
              {importedProperties
                ? 'JSON取込中'
                : meta?.dataSource === 'realestate_api'
                ? 'API接続'
                : 'プレビュー'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full h-9 px-3 rounded-md border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ログアウト</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white border-r border-slate-200 flex flex-col h-full">
            <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">EstateScope</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="メニューを閉じる"
                className="p-1.5 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full h-11 px-3 rounded-md text-sm font-medium flex items-center gap-2.5 ${
                      isActive
                        ? 'bg-[#0F4C81]/10 text-[#0F4C81]'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <p className="text-xs font-mono text-slate-700 truncate">{currentUser.email}</p>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full h-10 px-3 rounded-md border border-slate-200 text-xs font-medium text-slate-700 flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ログアウト</span>
              </button>
            </div>
          </div>
          <div
            className="flex-1 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, max 2 primary actions on right */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="メニューを開く"
              className="lg:hidden h-10 w-10 -ml-2 inline-flex items-center justify-center text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                realestate_crawler
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{activeNavLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchProperties(sessionToken)}
              disabled={loading}
              className="h-9 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>更新</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3.5 rounded-md bg-[#0F4C81] hover:bg-[#0c3d68] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV出力</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'properties' && (
            <div className="space-y-4">
              {meta?.upstreamError && !importedProperties && (
                <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs text-amber-900">
                  {meta.upstreamError}
                </div>
              )}
              <PropertyExplorer
                items={activeProperties}
                loading={loading}
                error={error}
                favorites={favorites}
                selectedId={selectedProperty?.id ?? null}
                onSelect={setSelectedProperty}
                onToggleFavorite={handleToggleFavorite}
                onRetry={() => fetchProperties(sessionToken)}
                onFilteredChange={(list) => {
                  latestFilteredRef.current = list;
                }}
              />
            </div>
          )}

          {activeTab === 'valuation' && (
            <UrlValuationView
              sessionToken={sessionToken}
              upstreamConfigured={Boolean(meta?.upstreamConfigured)}
              onAddToExplorer={(record) => {
                setEvaluatedAdditions((prev) => [record, ...prev]);
              }}
            />
          )}

          {activeTab === 'analytics' && (
            <MarketAnalyticsView
              items={activeProperties}
              onSelectProperty={setSelectedProperty}
            />
          )}

          {activeTab === 'allowlist' && (
            <AllowlistAdminView sessionToken={sessionToken} currentUser={currentUser} />
          )}

          {activeTab === 'integration' && (
            <RepoIntegrationView
              meta={meta}
              importedCount={importedProperties ? importedProperties.length : null}
              onImportProperties={(records) => {
                setImportedProperties(records);
                setSelectedProperty(null);
              }}
              onClearImported={() => {
                setImportedProperties(null);
                setSelectedProperty(null);
              }}
            />
          )}
        </main>
      </div>

      {/* Property Detail & Evaluation Slide-Over Inspector */}
      <PropertyInspector
        property={selectedProperty}
        isFavorite={selectedProperty ? favorites.has(selectedProperty.id) : false}
        note={selectedProperty ? notes[selectedProperty.id] || '' : ''}
        onToggleFavorite={handleToggleFavorite}
        onChangeNote={handleChangeNote}
        onClose={() => setSelectedProperty(null)}
      />
    </div>
  );
}
