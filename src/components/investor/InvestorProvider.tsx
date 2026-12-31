'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { UserSession } from '@/types/realestate';
import type { PublicAuthConfig } from '@/lib/auth-session';
import type {
  AiInvestmentBrief,
  EstateScopeRole,
  FeedDensity,
  OfficialChannelId,
  PropertyFeedResponse,
  PropertyNote,
  SearchProfile,
  TaxProfileSchemaResponse,
  TriageStatus,
  TriageUpdateRequest,
  ViewerPropertyItem,
} from '@/types/estatescope';
import {
  EstateScopeApiClient,
  getInitialApiMode,
  loadLocalBriefsMap,
  loadLocalFavorites,
  loadLocalNotesMap,
  loadLocalProfiles,
  saveApiModePreference,
  saveLocalFavorites,
  saveLocalProfiles,
  type ApiMode,
} from '@/lib/api/client';
import { createSessionFetcher } from '@/lib/api/sessionFetch';
import { refreshFirebaseIdToken, signOutFirebaseClient } from '@/lib/firebase-client';
import { DEFAULT_SEARCH_PROFILES, MOCK_TAX_PROFILE_SCHEMA } from '@/lib/api/mockData';
import { beginBlockingLoad, withBlockingLoad } from '@/lib/api/loadingTracker';
import { evaluateProfileQualification } from '@/lib/domain/financeCalc';

export interface UndoToastState {
  message: string;
  evaluationId: number;
  previousTriage: ViewerPropertyItem['triage'];
  previousBriefStatus: ViewerPropertyItem['briefStatus'];
}

export type ActiveChannelSelection =
  | { type: 'official'; id: OfficialChannelId }
  | { type: 'preset'; id: string };

interface InvestorContextValue {
  initialAuthConfig: PublicAuthConfig;
  currentUser: UserSession | null;
  role: EstateScopeRole;
  isGuest: boolean;
  isMember: boolean;
  isOwner: boolean;
  checkingSession: boolean;
  iapError: string | null;
  authModalOpen: boolean;
  authModalReason: string | null;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  handleAuthenticated: (user: UserSession) => void;
  handleLogout: (options?: { allDevices?: boolean }) => Promise<void>;

  apiMode: ApiMode;
  setApiMode: (mode: ApiMode) => void;
  apiClient: EstateScopeApiClient;

  profiles: SearchProfile[];
  activeProfile: SearchProfile;
  setActiveProfileId: (id: string) => void;
  upsertProfile: (profile: SearchProfile) => void;
  deleteProfile: (id: string) => void;

  // v2 Hybrid Daily Feed navigation state
  activeChannel: ActiveChannelSelection;
  setActiveChannel: (ch: ActiveChannelSelection) => void;
  density: FeedDensity;
  setDensity: (d: FeedDensity) => void;
  ownerInboxBox: TriageStatus | null;
  setOwnerInboxBox: (box: TriageStatus | null) => void;

  // Member / Owner favorites
  favorites: number[];
  isFavorite: (evaluationId: number) => boolean;
  toggleFavorite: (evaluationId: number) => void;

  items: ViewerPropertyItem[];
  summary: PropertyFeedResponse['summary'];
  syncedAt: string;
  loadingFeed: boolean;
  usedFallbackMock: boolean;
  feedNotice: string | null;
  refreshFeed: () => Promise<void>;

  // Owner-exclusive triage, briefs, notes, tax schema
  triageProperty: (evaluationId: number, payload: TriageUpdateRequest, label?: string) => Promise<void>;
  undoTriage: () => Promise<void>;
  undoToast: UndoToastState | null;
  dismissUndoToast: () => void;

  addEvaluatedPropertyToShortlist: (item: ViewerPropertyItem) => void;

  briefsMap: Record<number, AiInvestmentBrief>;
  ensureBrief: (item: ViewerPropertyItem, forceRegenerate?: boolean) => Promise<AiInvestmentBrief>;

  notesMap: Record<number, PropertyNote[]>;
  addPropertyNote: (
    evaluationId: number,
    category: PropertyNote['category'],
    body: string
  ) => Promise<void>;

  taxSchema: TaxProfileSchemaResponse;
  taxSchemaLive: boolean;
}

const InvestorContext = createContext<InvestorContextValue | null>(null);

export function useInvestorApp(): InvestorContextValue {
  const ctx = useContext(InvestorContext);
  if (!ctx) {
    throw new Error('useInvestorApp must be used inside InvestorProvider');
  }
  return ctx;
}

export function InvestorProvider({
  initialAuthConfig,
  children,
}: {
  initialAuthConfig: PublicAuthConfig;
  children: ReactNode;
}) {
  // Session is kept strictly in HttpOnly Cookie verified by Firebase Admin SDK
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [iapError, setIapError] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);

  const [apiMode, setApiModeState] = useState<ApiMode>('live');
  const [profiles, setProfiles] = useState<SearchProfile[]>(DEFAULT_SEARCH_PROFILES);
  const [activeProfileId, setActiveProfileId] = useState<string>(DEFAULT_SEARCH_PROFILES[0].id);

  const [activeChannel, setActiveChannelState] = useState<ActiveChannelSelection>({
    type: 'official',
    id: 'all',
  });
  const [density, setDensity] = useState<FeedDensity>('card');
  const [ownerInboxBox, setOwnerInboxBox] = useState<TriageStatus | null>(null);
  const [favorites, setFavorites] = useState<number[]>([]);

  const [items, setItems] = useState<ViewerPropertyItem[]>([]);
  const [syncedAt, setSyncedAt] = useState<string>('');
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [usedFallbackMock, setUsedFallbackMock] = useState(false);
  const [feedNotice, setFeedNotice] = useState<string | null>(null);

  const [briefsMap, setBriefsMap] = useState<Record<number, AiInvestmentBrief>>({});
  const [notesMap, setNotesMap] = useState<Record<number, PropertyNote[]>>({});
  const [taxSchema, setTaxSchema] = useState<TaxProfileSchemaResponse>(MOCK_TAX_PROFILE_SCHEMA);
  const [taxSchemaLive, setTaxSchemaLive] = useState(false);

  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Derive v2 3-tier role strictly from verified Firebase session cookie
  const role: EstateScopeRole = useMemo(() => {
    if (!currentUser) return 'guest';
    return currentUser.role === 'admin' ? 'owner' : 'member';
  }, [currentUser]);

  const isGuest = role === 'guest';
  const isMember = role === 'member';
  const isOwner = role === 'owner';

  // Hydrate non-sensitive local preferences on mount
  useEffect(() => {
    setApiModeState(getInitialApiMode());
    const storedProfiles = loadLocalProfiles();
    setProfiles(storedProfiles);
    const def = storedProfiles.find((p) => p.isDefault) ?? storedProfiles[0];
    if (def) setActiveProfileId(def.id);
    setFavorites(loadLocalFavorites());
    setNotesMap(loadLocalNotesMap());
    setBriefsMap(loadLocalBriefsMap());
  }, []);

  const refreshCookieFromSdk = useCallback(async (): Promise<boolean> => {
    const idToken = await refreshFirebaseIdToken(initialAuthConfig.firebase);
    if (!idToken) return false;
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Requested-With': 'estatescope-web',
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { authenticated?: boolean; user?: UserSession };
      if (data.authenticated && data.user) {
        setCurrentUser(data.user);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [initialAuthConfig.firebase]);

  // Verify existing HttpOnly Firebase Session Cookie on mount (and silently refresh from SDK if available)
  useEffect(() => {
    let active = true;
    const endBlockingLoad = beginBlockingLoad('認証状態を確認しています...');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    fetch('/api/auth/session', {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: UserSession | null;
        };
        if (!active) return;
        if (res.ok && data.authenticated && data.user) {
          setCurrentUser(data.user);
          return;
        }
        // If session cookie expired while Firebase SDK refresh token is still valid, renew silently
        await refreshCookieFromSdk();
      })
      .catch(() => {
        // Stay guest when session check fails
      })
      .finally(() => {
        clearTimeout(timer);
        endBlockingLoad();
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
      endBlockingLoad();
    };
  }, [refreshCookieFromSdk]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? DEFAULT_SEARCH_PROFILES[0],
    [profiles, activeProfileId]
  );

  const handleSessionExpired = useCallback(() => {
    setCurrentUser(null);
    setOwnerInboxBox(null);
    setTaxSchemaLive(false);
    setTaxSchema(MOCK_TAX_PROFILE_SCHEMA);
    setAuthModalReason('セッションの有効期限が切れました。再度ログインしてください。');
    setAuthModalOpen(true);
  }, []);

  const sessionFetcher = useMemo(
    () =>
      createSessionFetcher({
        refreshSession: refreshCookieFromSdk,
        onSessionExpired: handleSessionExpired,
      }),
    [refreshCookieFromSdk, handleSessionExpired]
  );

  const apiClient = useMemo(
    () => new EstateScopeApiClient(apiMode, sessionFetcher),
    [apiMode, sessionFetcher]
  );

  const setActiveChannel = useCallback((ch: ActiveChannelSelection) => {
    setActiveChannelState(ch);
    if (ch.type === 'preset') {
      setActiveProfileId(ch.id);
    }
  }, []);

  const setApiMode = useCallback((mode: ApiMode) => {
    setApiModeState(mode);
    saveApiModePreference(mode);
  }, []);

  const openAuthModal = useCallback((reason?: string) => {
    setAuthModalReason(reason ?? null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalReason(null);
  }, []);

  const handleAuthenticated = useCallback((user: UserSession) => {
    setIapError(null);
    setCurrentUser(user);
    setAuthModalOpen(false);
    setAuthModalReason(null);
  }, []);

  const handleLogout = useCallback(
    async (options?: { allDevices?: boolean }) => {
      const qs = options?.allDevices ? '?all=true' : '';
      await withBlockingLoad('ログアウト処理中...', async () => {
        await fetch(`/api/auth/logout${qs}`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'X-Requested-With': 'estatescope-web' },
        }).catch(() => {});
        await signOutFirebaseClient(initialAuthConfig.firebase);
      });
      setCurrentUser(null);
      setOwnerInboxBox(null);
      setTaxSchemaLive(false);
      setTaxSchema(MOCK_TAX_PROFILE_SCHEMA);
    },
    [initialAuthConfig.firebase]
  );

  const refreshFeed = useCallback(async () => {
    setLoadingFeed(true);
    setFeedNotice(null);
    try {
      const feedPromise = apiClient.fetchPropertyFeed(activeProfile);
      // Strict role boundary: ONLY Owner requests the 30:35:35 tax schema endpoint
      const taxPromise =
        role === 'owner'
          ? apiClient.fetchTaxProfileSchema()
          : Promise.resolve({ data: MOCK_TAX_PROFILE_SCHEMA, live: false });

      const [feedRes, taxRes] = await Promise.all([feedPromise, taxPromise]);
      setItems(feedRes.feed.items);
      setSyncedAt(feedRes.feed.syncedAt);
      setUsedFallbackMock(feedRes.usedFallbackMock);
      setFeedNotice(feedRes.errorMessage ?? null);
      setTaxSchema(taxRes.data);
      setTaxSchemaLive(taxRes.live);
    } finally {
      setLoadingFeed(false);
    }
  }, [apiClient, activeProfile, role]);

  // Load feed on mount (skipped for non-owners when ACCESS_CONTROL_MODE=owner_only) and re-fetch on role/apiMode change
  useEffect(() => {
    if (checkingSession) return;
    if (initialAuthConfig.accessMode === 'owner_only' && role !== 'owner') {
      setItems([]);
      setSyncedAt('');
      setFeedNotice(null);
      setUsedFallbackMock(false);
      return;
    }
    void refreshFeed();
  }, [checkingSession, role, apiMode, initialAuthConfig.accessMode]);

  // Re-evaluate qualification tiers immediately when activeProfile changes
  useEffect(() => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.isAnomaly) return item;
        const q = evaluateProfileQualification(item, activeProfile);
        return {
          ...item,
          qualificationTier: q.tier,
          targetBidPriceMan: q.targetBidPriceMan,
          targetBidDiscountPct: q.targetBidDiscountPct,
        };
      })
    );
  }, [activeProfile]);

  const summary = useMemo<PropertyFeedResponse['summary']>(() => {
    const activeClean = items.filter((i) => !i.isAnomaly && i.isPublished);
    const dailyPicks = activeClean.filter((i) => i.isDailyPick);
    const jstOffsetMs = 9 * 60 * 60 * 1000;
    const todayJstKey = new Date(Date.now() + jstOffsetMs).toISOString().slice(0, 10);
    const todayDailyPicksCount = dailyPicks.filter((i) => {
      if (!i.slackNotifiedAt) return false;
      const ms = Date.parse(i.slackNotifiedAt);
      if (!Number.isFinite(ms)) return false;
      return new Date(ms + jstOffsetMs).toISOString().slice(0, 10) === todayJstKey;
    }).length;
    const latestSlackNotifiedAt =
      dailyPicks
        .map((i) => i.slackNotifiedAt)
        .filter((v): v is string => Boolean(v))
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

    return {
      unreviewedCount: activeClean.filter((i) => i.triage.status === 'unreviewed').length,
      priceDroppedCount: activeClean.filter((i) => i.priceDropCount > 0).length,
      nearPassCount: activeClean.filter((i) => i.qualificationTier === 'near_pass').length,
      quarantinedAnomalyCount: items.filter((i) => i.isAnomaly).length,
      dailyPicksCount: dailyPicks.length,
      todayDailyPicksCount,
      latestSlackNotifiedAt,
    };
  }, [items]);

  const isFavorite = useCallback(
    (evaluationId: number) => favorites.includes(evaluationId),
    [favorites]
  );

  const toggleFavorite = useCallback(
    (evaluationId: number) => {
      if (isGuest) {
        openAuthModal('お気に入り保存と端末同期には会員ログインが必要です。');
        return;
      }
      setFavorites((prev) => {
        const next = prev.includes(evaluationId)
          ? prev.filter((id) => id !== evaluationId)
          : [evaluationId, ...prev];
        saveLocalFavorites(next);
        return next;
      });
    },
    [isGuest, openAuthModal]
  );

  const upsertProfile = useCallback(
    (nextProfile: SearchProfile) => {
      if (isGuest) {
        openAuthModal('マイ条件プリセットの保存には会員ログインが必要です。');
        return;
      }
      setProfiles((prev) => {
        const exists = prev.some((p) => p.id === nextProfile.id);
        const updated = exists
          ? prev.map((p) => (p.id === nextProfile.id ? nextProfile : p))
          : [...prev, nextProfile];
        saveLocalProfiles(updated);
        return updated;
      });
      setActiveProfileId(nextProfile.id);
    },
    [isGuest, openAuthModal]
  );

  const deleteProfile = useCallback(
    (id: string) => {
      if (isGuest) return;
      setProfiles((prev) => {
        const updated = prev.filter((p) => p.id !== id);
        saveLocalProfiles(updated);
        if (activeProfileId === id) {
          setActiveProfileId(updated[0]?.id ?? '');
        }
        return updated;
      });
    },
    [activeProfileId, isGuest]
  );

  const ensureBrief = useCallback(
    async (item: ViewerPropertyItem, forceRegenerate = false) => {
      const brief = await apiClient.getOrGenerateBrief(item, activeProfile, forceRegenerate);
      setBriefsMap((prev) => ({ ...prev, [item.id]: brief }));
      setItems((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, briefStatus: 'ready' } : p))
      );
      return brief;
    },
    [apiClient, activeProfile]
  );

  const dismissUndoToast = useCallback(() => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast(null);
  }, []);

  const triageProperty = useCallback(
    async (evaluationId: number, payload: TriageUpdateRequest, label?: string) => {
      if (!isOwner) return;
      const target = items.find((i) => i.id === evaluationId);
      if (!target) return;

      const previousTriage = target.triage;
      const previousBriefStatus = target.briefStatus;
      const optimisticTriage: ViewerPropertyItem['triage'] = {
        status: payload.status,
        passReason: payload.passReason ?? null,
        targetBidPriceMan: payload.targetBidPriceMan ?? target.targetBidPriceMan,
        reappearPriceMan: payload.reappearPriceMan ?? null,
        updatedAt: new Date().toISOString(),
      };

      setItems((prev) =>
        prev.map((p) =>
          p.id === evaluationId
            ? {
                ...p,
                triage: optimisticTriage,
                briefStatus:
                  payload.status === 'shortlisted' && payload.triggerAiBrief
                    ? 'queued'
                    : p.briefStatus,
              }
            : p
        )
      );

      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      setUndoToast({
        message: label || `${target.propertyName} を更新しました`,
        evaluationId,
        previousTriage,
        previousBriefStatus,
      });
      undoTimerRef.current = setTimeout(() => setUndoToast(null), 5000);

      try {
        await apiClient.updateTriage(evaluationId, payload);
        if (payload.status === 'shortlisted' && payload.triggerAiBrief) {
          void ensureBrief({ ...target, triage: optimisticTriage });
        }
      } catch {
        setItems((prev) =>
          prev.map((p) =>
            p.id === evaluationId
              ? { ...p, triage: previousTriage, briefStatus: previousBriefStatus }
              : p
          )
        );
      }
    },
    [apiClient, ensureBrief, isOwner, items]
  );

  const undoTriage = useCallback(async () => {
    if (!isOwner || !undoToast) return;
    const { evaluationId, previousTriage, previousBriefStatus } = undoToast;
    dismissUndoToast();
    setItems((prev) =>
      prev.map((p) =>
        p.id === evaluationId
          ? { ...p, triage: previousTriage, briefStatus: previousBriefStatus }
          : p
      )
    );
    await apiClient.updateTriage(evaluationId, {
      status: previousTriage.status,
      passReason: (previousTriage.passReason as TriageUpdateRequest['passReason']) ?? undefined,
      targetBidPriceMan: previousTriage.targetBidPriceMan,
      reappearPriceMan: previousTriage.reappearPriceMan,
    });
  }, [apiClient, dismissUndoToast, isOwner, undoToast]);

  const addEvaluatedPropertyToShortlist = useCallback(
    (item: ViewerPropertyItem) => {
      if (!isOwner) return;
      const shortlisted: ViewerPropertyItem = {
        ...item,
        triage: {
          status: 'shortlisted',
          passReason: null,
          targetBidPriceMan: item.targetBidPriceMan,
          reappearPriceMan: null,
          updatedAt: new Date().toISOString(),
        },
        briefStatus: 'queued',
      };
      setItems((prev) => [shortlisted, ...prev.filter((p) => p.id !== shortlisted.id)]);
      void apiClient.updateTriage(shortlisted.id, {
        status: 'shortlisted',
        targetBidPriceMan: shortlisted.targetBidPriceMan,
        triggerAiBrief: true,
      });
      void ensureBrief(shortlisted);
    },
    [apiClient, ensureBrief, isOwner]
  );

  const addPropertyNote = useCallback(
    async (evaluationId: number, category: PropertyNote['category'], body: string) => {
      if (!isOwner || !body.trim()) return;
      const note = await apiClient.addNote(evaluationId, category, body);
      setNotesMap((prev) => ({
        ...prev,
        [evaluationId]: [note, ...(prev[evaluationId] || [])],
      }));
    },
    [apiClient, isOwner]
  );

  const value: InvestorContextValue = {
    initialAuthConfig,
    currentUser,
    role,
    isGuest,
    isMember,
    isOwner,
    checkingSession,
    iapError,
    authModalOpen,
    authModalReason,
    openAuthModal,
    closeAuthModal,
    handleAuthenticated,
    handleLogout,
    apiMode,
    setApiMode,
    apiClient,
    profiles,
    activeProfile,
    setActiveProfileId,
    upsertProfile,
    deleteProfile,
    activeChannel,
    setActiveChannel,
    density,
    setDensity,
    ownerInboxBox,
    setOwnerInboxBox,
    favorites,
    isFavorite,
    toggleFavorite,
    items,
    summary,
    syncedAt,
    loadingFeed,
    usedFallbackMock,
    feedNotice,
    refreshFeed,
    triageProperty,
    undoTriage,
    undoToast,
    dismissUndoToast,
    addEvaluatedPropertyToShortlist,
    briefsMap,
    ensureBrief,
    notesMap,
    addPropertyNote,
    taxSchema,
    taxSchemaLive,
  };

  return <InvestorContext.Provider value={value}>{children}</InvestorContext.Provider>;
}
