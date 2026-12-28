'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  LogIn,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import type { PropertyCategory, PropertyCountResponse, SearchProfile } from '@/types/estatescope';

const PREFECTURES = ['東京都', '神奈川県', '埼玉県', '千葉県', '大阪府', '愛知県'];

const CATEGORY_OPTIONS: Array<{ id: PropertyCategory; label: string }> = [
  { id: 'invest_apartment', label: '一棟RC / 一棟木造' },
  { id: 'invest_kodate', label: '投資戸建' },
  { id: 'mansion', label: '区分マンション' },
  { id: 'kodate', label: '戸建' },
  { id: 'tochi', label: '土地' },
];

function getNestedValue(obj: Record<string, unknown>, dottedKey: string): unknown {
  const parts = dottedKey.split('.');
  let cur: unknown = obj;
  for (const p of parts) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function setNestedValue(
  obj: Record<string, unknown>,
  dottedKey: string,
  val: unknown
): Record<string, unknown> {
  const parts = dottedKey.split('.');
  const root: Record<string, unknown> = structuredClone(obj);
  if (parts.some((p) => !p || FORBIDDEN_KEYS.has(p))) return root;
  let cur = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (!Object.prototype.hasOwnProperty.call(cur, k) || !cur[k] || typeof cur[k] !== 'object') {
      cur[k] = {};
    }
    cur = cur[k] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = val;
  return root;
}

export default function SettingsPage() {
  const {
    isGuest,
    isOwner,
    openAuthModal,
    apiClient,
    apiMode,
    profiles,
    activeProfile,
    setActiveProfileId,
    upsertProfile,
    deleteProfile,
    items,
    taxSchema,
    taxSchemaLive,
    usedFallbackMock,
  } = useInvestorApp();

  const [draft, setDraft] = useState<SearchProfile>(activeProfile);
  const [stressAutoApply, setStressAutoApply] = useState(true);
  const [showAreaPicker, setShowAreaPicker] = useState(false);
  const [showAllTaxFields, setShowAllTaxFields] = useState(false);
  const [hitCount, setHitCount] = useState<PropertyCountResponse | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(activeProfile);
  }, [activeProfile]);

  // 300ms debounced hit-count simulation (runs for Member & Owner only)
  useEffect(() => {
    if (isGuest) return;
    const timer = setTimeout(() => {
      apiClient.countPropertiesForProfile(draft, items).then(setHitCount).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [isGuest, apiClient, draft, items]);

  const effectiveTaxProfile = useMemo(() => {
    const base = (taxSchema?.profile || {}) as Record<string, unknown>;
    const override = (draft.financing.taxProfileOverride || {}) as Record<string, unknown>;
    const merged: Record<string, unknown> = structuredClone(base);
    for (const [grp, vals] of Object.entries(override)) {
      if (vals && typeof vals === 'object') {
        merged[grp] = {
          ...((merged[grp] as Record<string, unknown>) || {}),
          ...(vals as Record<string, unknown>),
        };
      }
    }
    return merged;
  }, [taxSchema, draft.financing.taxProfileOverride]);

  const quarantinedCount = useMemo(() => items.filter((i) => i.isAnomaly).length, [items]);

  // Guest guard: Prompt sign-in without exposing Member or Owner forms
  if (isGuest) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <section className="es-card p-6 space-y-4">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-[#f0f9ff] border border-[#0066be] text-[#00428c] text-[12px] font-bold">
            <LogIn className="w-4 h-4" />
            <span>一般会員・ログイン機能</span>
          </div>
          <h1 className="text-[20px] font-bold text-[#1a1a1a]">
            マイ条件プリセットの保存にはログインが必要です
          </h1>
          <p className="text-[14px] text-[#4d4d4d] leading-relaxed">
            一般会員（Member）としてログインすると、お好みのエリア・価格帯・P10割安しきい値を「マイ条件プリセット（マイチャンネル）」として保存し、日次フィードへ自動反映できます。
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => openAuthModal('ログインしてマイ条件プリセットを利用')}
              className="min-h-[44px] px-5 rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[14px] font-bold cursor-pointer"
            >
              ログイン / 会員登録へ進む
            </button>
            <Link
              href="/triage"
              className="min-h-[44px] px-4 rounded-lg bg-white border border-[#4d4d4d] text-[#1a1a1a] text-[14px] font-bold inline-flex items-center"
            >
              日次フィードへ戻る
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const spouseSharePct = Math.round(
    Number(getNestedValue(effectiveTaxProfile, 'acquisition_scheme.spouse_equity_share') ?? 0.3) *
      100
  );
  const primaryLoanPct = Math.round(
    Number(getNestedValue(effectiveTaxProfile, 'acquisition_scheme.primary_loan_share') ?? 0.35) *
      100
  );
  const corpLoanPct = Math.round(
    Number(getNestedValue(effectiveTaxProfile, 'acquisition_scheme.corp_loan_share') ?? 0.35) * 100
  );
  const marginalTaxPct = Math.round(
    Number(getNestedValue(effectiveTaxProfile, 'household.primary_marginal_tax_rate') ?? 0.33) *
      100
  );

  const togglePref = (pref: string) => {
    setDraft((prev) => {
      const exists = prev.constraints.prefectures.includes(pref);
      const next = exists
        ? prev.constraints.prefectures.filter((p) => p !== pref)
        : [...prev.constraints.prefectures, pref];
      return {
        ...prev,
        constraints: { ...prev.constraints, prefectures: next.length ? next : ['東京都'] },
      };
    });
  };

  const handleTaxFieldChange = (dottedKey: string, val: unknown) => {
    setDraft((prev) => {
      const nextOverride = setNestedValue(
        (prev.financing.taxProfileOverride || {}) as Record<string, unknown>,
        dottedKey,
        val
      );
      return {
        ...prev,
        financing: {
          ...prev.financing,
          taxProfileOverride: nextOverride,
        },
      };
    });
  };

  const handleCreatePreset = () => {
    const newId = `preset_${Date.now()}`;
    const newPreset: SearchProfile = {
      ...structuredClone(activeProfile),
      id: newId,
      name: `マイ条件 ${profiles.length + 1}`,
      isDefault: false,
    };
    upsertProfile(newPreset);
    setActiveProfileId(newId);
    setDraft(newPreset);
    setFormError(null);
  };

  const handleSave = () => {
    if (!draft.name.trim()) {
      setFormError('＊ プリセット名を入力してください。');
      return;
    }
    if (!Number.isFinite(draft.constraints.maxPriceMan) || draft.constraints.maxPriceMan <= 0) {
      setFormError('＊ 売出価格上限は 1 万円以上の数値で入力してください。');
      return;
    }
    setFormError(null);
    upsertProfile(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const exactPass = hitCount?.exactPassCount ?? 0;
  const nearPass = hitCount?.nearPassCount ?? 0;
  const totalMatch = exactPass + nearPass;
  const totalMarket = hitCount?.totalActiveMarketCount ?? items.length;
  const volumeBadge =
    totalMatch === 0
      ? { text: '絞りすぎ', cls: 'bg-[#fdeeee] border border-[#ce0000] text-[#a90000]' }
      : totalMatch > 40
      ? { text: 'やや多め', cls: 'bg-[#fbf5e0] border border-[#927200] text-[#8b3200]' }
      : { text: '適正ボリューム', cls: 'bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36]' };

  return (
    <div className={isOwner ? 'space-y-4' : 'space-y-4 max-w-2xl mx-auto'}>
      {/* TopBar */}
      <header className="es-card px-4 lg:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-[20px] lg:text-[22px] font-bold text-[#1a1a1a] leading-tight">
              {isOwner
                ? '条件プリセット・融資前提＆管理設定'
                : 'マイ条件プリセット（マイチャンネル設定）'}
            </h1>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                isOwner
                  ? 'bg-[#f1eafa] border-[#6f23d0] text-[#5109ad]'
                  : 'bg-[#f0f9ff] border-[#0066be] text-[#00428c]'
              }`}
            >
              {isOwner ? 'OWNER（全3列）' : 'MEMBER（プリセット管理）'}
            </span>
          </div>
          <p className="text-[13px] text-[#4d4d4d] mt-1">
            {isOwner
              ? '①マイ条件プリセット・②融資前提＆30:35:35税務・③分離済みシステム管理を一元管理'
              : '事前評価済み物件DBに対するマイチャンネル条件を保存します（日次フィードへ即時連動）'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleCreatePreset}
          className="min-h-[44px] px-4 rounded-lg bg-white border border-[#00428c] text-[#00428c] hover:bg-[#f0f9ff] text-[13px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-center"
        >
          <Plus className="w-4 h-4" />
          <span>新規プリセット作成</span>
        </button>
      </header>

      {formError && (
        <div
          role="alert"
          className="rounded-lg bg-[#fdeeee] border border-[#ce0000] px-4 py-3 text-[13px] font-bold text-[#a90000]"
        >
          {formError}
        </div>
      )}

      {/* Main Layout: Member = Single Column (Col 1 ONLY) / Owner = 3 Columns on Desktop */}
      <div
        className={
          isOwner
            ? 'grid grid-cols-1 xl:grid-cols-3 gap-4 items-start'
            : 'grid grid-cols-1 gap-4 items-start'
        }
      >
        {/* COLUMN 1 (Member & Owner): ① マイ条件プリセット＆日次ヒット予測 */}
        <div className="space-y-4 min-w-0">
          <section className="es-card p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                ① マイ条件プリセット＆ヒット予測
              </h2>
              <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${volumeBadge.cls}`}>
                {volumeBadge.text}
              </span>
            </div>

            {/* Preset Switcher Pills */}
            <div className="space-y-2">
              <div className="text-[12px] font-bold text-[#4d4d4d]">保存済みプリセット切替</div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {profiles.map((p) => {
                  const active = p.id === activeProfile.id;
                  return (
                    <div key={p.id} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => setActiveProfileId(p.id)}
                        className={`min-h-[40px] px-3 rounded-lg text-[13px] font-bold border cursor-pointer ${
                          active
                            ? 'bg-[#00428c] border-[#00428c] text-white'
                            : 'bg-white border-[#7f7f7f] text-[#1a1a1a] hover:bg-[#f2f2f2]'
                        }`}
                      >
                        {p.name}
                      </button>
                      {profiles.length > 1 && active && (
                        <button
                          type="button"
                          onClick={() => deleteProfile(p.id)}
                          aria-label={`${p.name}を削除`}
                          className="ml-1 min-w-[40px] min-h-[40px] rounded-lg border border-[#ce0000] bg-[#fdeeee] text-[#a90000] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Hit Simulation Summary */}
            <div className="rounded-lg bg-[#f0f9ff] border border-[#0066be] p-3.5 space-y-2">
              <div className="text-[12px] font-bold text-[#00428c]">
                ヒット件数シミュレーション（直近DB）
              </div>
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-[22px] font-bold text-[#1a1a1a] leading-none es-numeric">
                  {totalMatch}件 / 取得中
                </span>
                <span className="text-[12px] font-bold text-[#4d4d4d] es-numeric">
                  P10合格 {exactPass}件 ｜ 準合格 {nearPass}件（全{totalMarket}件中）
                </span>
              </div>
              <p className="text-[12px] text-[#4d4d4d]">
                ※ 推奨10〜30件/週。事前計算済みDBフィルタで即時に絞り込みます。
              </p>
            </div>

            {/* Preset Name */}
            <label className="block space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">
                プリセット名 <span className="text-[#a90000]">※必須</span>
              </span>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold text-[#1a1a1a]"
              />
            </label>

            {/* Target Prefectures */}
            <div className="space-y-2">
              <div className="text-[12px] font-bold text-[#4d4d4d]">対象エリア（都道府県）</div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {draft.constraints.prefectures.map((pref) => (
                  <button
                    key={pref}
                    type="button"
                    onClick={() => togglePref(pref)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#00428c] text-white text-[12px] font-bold cursor-pointer"
                  >
                    {pref} ×
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowAreaPicker((v) => !v)}
                  className="min-h-[36px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[#1a1a1a] text-[12px] font-bold cursor-pointer"
                >
                  + エリア追加
                </button>
              </div>
              {showAreaPicker && (
                <div className="flex items-center gap-1.5 flex-wrap p-2.5 rounded-lg bg-[#f2f2f2] border border-[#949494]">
                  {PREFECTURES.map((pref) => {
                    const on = draft.constraints.prefectures.includes(pref);
                    return (
                      <button
                        key={pref}
                        type="button"
                        onClick={() => togglePref(pref)}
                        className={`min-h-[36px] px-2.5 rounded-lg text-[12px] font-bold border cursor-pointer ${
                          on
                            ? 'bg-[#00428c] border-[#00428c] text-white'
                            : 'bg-white border-[#7f7f7f] text-[#1a1a1a]'
                        }`}
                      >
                        {pref}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2x2 Condition Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="block text-[12px] font-bold text-[#4d4d4d]">物件種別</span>
                <select
                  value={draft.constraints.propertyTypes[0] ?? 'invest_apartment'}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      constraints: {
                        ...prev.constraints,
                        propertyTypes: [e.target.value as PropertyCategory],
                      },
                    }))
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[13px] font-bold text-[#1a1a1a]"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[12px] font-bold text-[#4d4d4d]">
                  売出価格上限（万円） <span className="text-[#a90000]">※</span>
                </span>
                <input
                  type="number"
                  step={500}
                  value={draft.constraints.maxPriceMan}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      constraints: { ...prev.constraints, maxPriceMan: Number(e.target.value) },
                    }))
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[12px] font-bold text-[#4d4d4d]">築年数上限（年）</span>
                <input
                  type="number"
                  value={draft.constraints.maxAgeYears ?? 30}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      constraints: { ...prev.constraints, maxAgeYears: Number(e.target.value) },
                    }))
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[12px] font-bold text-[#4d4d4d]">
                  P10割安しきい値（%）
                </span>
                <input
                  type="number"
                  step={0.5}
                  value={draft.criteria.discountRangePct[0] ?? 5}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      criteria: {
                        ...prev.criteria,
                        discountRangePct: [
                          Number(e.target.value),
                          prev.criteria.discountRangePct[1] ?? 40,
                        ],
                      },
                    }))
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
                />
              </label>
            </div>

            {/* Save Button for Column 1 (Member uses #00428c, Owner can save all from here or bottom) */}
            <button
              type="button"
              onClick={handleSave}
              className="w-full min-h-[48px] rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[14px] font-bold cursor-pointer"
            >
              {savedNotice
                ? '✓ 保存しました（日次フィード・相場観を再計算済）'
                : isOwner
                ? 'この条件・融資前提を保存して全画面再計算'
                : 'マイ条件プリセットを保存'}
            </button>
          </section>
        </div>

        {/* COLUMN 2 (OWNER ONLY): ② 融資前提＆30:35:35税務プロファイル */}
        {isOwner && (
          <div className="space-y-4 min-w-0">
            <section className="es-card p-4 space-y-3.5 border-[#6f23d0]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                  ② 融資前提＆30:35:35税務
                </h2>
                <span className="px-2 py-0.5 rounded bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold es-numeric">
                  DSCR下限 {(draft.criteria.minDscr ?? 1.25).toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="block text-[12px] font-bold text-[#4d4d4d]">想定金利(%)</span>
                  <input
                    type="number"
                    step={0.05}
                    value={Number((draft.financing.interestRate * 100).toFixed(2))}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        financing: { ...prev.financing, interestRate: Number(e.target.value) / 100 },
                      }))
                    }
                    className="w-full min-h-[44px] px-2.5 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[12px] font-bold text-[#4d4d4d]">期間(年)</span>
                  <input
                    type="number"
                    value={draft.financing.loanTermYears ?? 25}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        financing: { ...prev.financing, loanTermYears: Number(e.target.value) },
                      }))
                    }
                    className="w-full min-h-[44px] px-2.5 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[12px] font-bold text-[#4d4d4d]">頭金(%)</span>
                  <input
                    type="number"
                    step={5}
                    value={Math.round(draft.financing.downPaymentRatio * 100)}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        financing: {
                          ...prev.financing,
                          downPaymentRatio: Number(e.target.value) / 100,
                        },
                      }))
                    }
                    className="w-full min-h-[44px] px-2.5 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg bg-[#f2f2f2] border border-[#949494] px-3 py-2">
                <span className="text-[12px] font-bold text-[#1a1a1a]">
                  金利+1.0%・空室15% ストレス自動適用
                </span>
                <button
                  type="button"
                  onClick={() => setStressAutoApply((v) => !v)}
                  className={`min-h-[36px] px-3 rounded-lg text-[12px] font-bold cursor-pointer ${
                    stressAutoApply
                      ? 'bg-[#5109ad] text-white'
                      : 'bg-white border border-[#7f7f7f] text-[#1a1a1a]'
                  }`}
                >
                  {stressAutoApply ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* 30:35:35 Tax Profile Bar */}
              <div className="pt-2 border-t border-[#949494] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-[#1a1a1a] es-numeric">
                    {spouseSharePct}:{primaryLoanPct}:{corpLoanPct} 税務プロファイル連携
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36] text-[11px] font-bold">
                    {taxSchemaLive ? 'live税務API' : '標準スキーマ'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="py-1.5 px-1 rounded bg-[#5109ad] text-white text-[11px] font-bold es-numeric">
                    {spouseSharePct}% 自己/配偶者
                  </div>
                  <div className="py-1.5 px-1 rounded bg-[#f0f9ff] border border-[#0066be] text-[#00428c] text-[11px] font-bold es-numeric">
                    {primaryLoanPct}% 本人償却
                  </div>
                  <div className="py-1.5 px-1 rounded bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36] text-[11px] font-bold es-numeric">
                    {corpLoanPct}% 法人CF
                  </div>
                </div>

                <p className="text-[12px] text-[#4d4d4d] es-numeric">
                  限界税率 {marginalTaxPct}% ｜ 税引後CF・デッドクロス自動試算（全
                  {taxSchema?.schema.fields.length ?? 0}項目）
                </p>

                {taxSchema && (
                  <div className="pt-1 border-t border-[#949494]">
                    <button
                      type="button"
                      onClick={() => setShowAllTaxFields((v) => !v)}
                      className="w-full min-h-[44px] flex items-center justify-between text-[13px] font-bold text-[#1a1a1a] cursor-pointer"
                    >
                      <span>詳細税務パラメータを編集（{taxSchema.schema.fields.length}項目）</span>
                      {showAllTaxFields ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    {showAllTaxFields && (
                      <div className="mt-2 space-y-4 max-h-[360px] overflow-y-auto pr-1">
                        {taxSchema.schema.groups.map((grp) => {
                          const fields = taxSchema.schema.fields.filter((f) => f.group === grp.id);
                          if (fields.length === 0) return null;
                          return (
                            <div key={grp.id} className="space-y-2">
                              <div className="text-[12px] font-bold text-[#5109ad] border-b border-[#949494] pb-1">
                                {grp.label_ja}
                              </div>
                              <div className="grid grid-cols-1 gap-2">
                                {fields.map((f) => {
                                  const rawVal =
                                    getNestedValue(effectiveTaxProfile, f.key) ?? f.default;
                                  if (f.input_type === 'boolean') {
                                    return (
                                      <label
                                        key={f.key}
                                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#f8f8f8] border border-[#949494] text-[12px]"
                                      >
                                        <span className="text-[#1a1a1a] font-bold">{f.label_ja}</span>
                                        <input
                                          type="checkbox"
                                          checked={Boolean(rawVal)}
                                          onChange={(e) =>
                                            handleTaxFieldChange(f.key, e.target.checked)
                                          }
                                          className="w-4 h-4 accent-[#5109ad]"
                                        />
                                      </label>
                                    );
                                  }
                                  return (
                                    <label key={f.key} className="space-y-1">
                                      <span className="block text-[11px] font-bold text-[#4d4d4d] truncate">
                                        {f.label_ja} {f.unit ? `(${f.unit})` : ''}
                                      </span>
                                      <input
                                        type="number"
                                        step={f.step ?? 'any'}
                                        min={f.min ?? undefined}
                                        max={f.max ?? undefined}
                                        value={Number(rawVal ?? 0)}
                                        onChange={(e) =>
                                          handleTaxFieldChange(f.key, Number(e.target.value))
                                        }
                                        className="w-full min-h-[40px] px-2.5 rounded-lg bg-white border border-[#7f7f7f] text-[13px] font-bold es-numeric text-[#1a1a1a]"
                                      />
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleSave}
                className="w-full min-h-[44px] rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[13px] font-bold cursor-pointer"
              >
                融資・税務前提を保存して反映
              </button>
            </section>
          </div>
        )}

        {/* COLUMN 3 (OWNER ONLY): ③ 分離済み 設定 > システム・管理者 */}
        {isOwner && (
          <div className="space-y-4 min-w-0">
            <section className="es-card p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                  ③ 設定 &gt; システム・管理者
                </h2>
                <span className="px-2 py-0.5 rounded bg-[#e6e6e6] border border-[#4d4d4d] text-[#1a1a1a] text-[11px] font-bold">
                  分離維持
                </span>
              </div>

              <p className="text-[13px] text-[#4d4d4d] leading-relaxed">
                アカウント管理・API連携・ピックアップ一次フィルタ・異常値隔離ログは投資ナビから分離し、オーナー専用エリアで管理しています。
              </p>

              <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
                  <div className="text-[#4d4d4d] font-bold">接続ソース</div>
                  <div className="text-[14px] font-bold text-[#1a1a1a] mt-0.5">
                    {apiMode === 'live' && !usedFallbackMock ? 'live API' : 'mock'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#fdeeee] border border-[#ce0000]">
                  <div className="text-[#a90000] font-bold">異常値隔離中</div>
                  <div className="text-[14px] font-bold text-[#a90000] es-numeric mt-0.5">
                    {quarantinedCount} 件
                  </div>
                </div>
              </div>

              <Link
                href="/settings/filters"
                className="flex items-center justify-between gap-3 rounded-lg bg-white hover:bg-[#f1eafa] border border-[#6f23d0] p-3.5 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[14px] font-bold text-[#5109ad]">
                    <SlidersHorizontal className="w-4 h-4 shrink-0" />
                    <span>ピックアップ一次フィルタ設定</span>
                  </div>
                  <p className="text-[12px] text-[#4d4d4d] mt-1">
                    共通18項目・5カテゴリ閾値・楽観ロック保存（PATCH / PUT）
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-[#5109ad] shrink-0" />
              </Link>

              <Link
                href="/settings/admin"
                className="flex items-center justify-between gap-3 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] p-3.5 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[14px] font-bold text-[#1a1a1a]">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>システム・管理者コンソール</span>
                  </div>
                  <p className="text-[12px] text-[#4d4d4d] mt-1">
                    許可メール管理・APIモード切替・異常値隔離ログ確認
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-[#1a1a1a] shrink-0" />
              </Link>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
