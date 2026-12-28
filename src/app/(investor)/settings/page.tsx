'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LogIn, Plus, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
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

export default function SettingsPage() {
  const {
    isGuest,
    isOwner,
    openAuthModal,
    apiClient,
    profiles,
    activeProfile,
    setActiveProfileId,
    upsertProfile,
    deleteProfile,
    items,
  } = useInvestorApp();

  const [draft, setDraft] = useState<SearchProfile>(activeProfile);
  const [showAreaPicker, setShowAreaPicker] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [hitCount, setHitCount] = useState<PropertyCountResponse | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(activeProfile);
    setConfirmDeleteId(null);
  }, [activeProfile]);

  // 300ms debounced hit-count simulation (runs when at least 1 preset exists)
  useEffect(() => {
    if (isGuest || profiles.length === 0) return;
    const timer = setTimeout(() => {
      apiClient.countPropertiesForProfile(draft, items).then(setHitCount).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [isGuest, profiles.length, apiClient, draft, items]);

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

  const handleCreatePreset = (fromTemplate = false) => {
    const newId = `preset_${Date.now()}`;
    const base = structuredClone(activeProfile);
    const newPreset: SearchProfile = fromTemplate
      ? {
          ...base,
          id: newId,
          name: '1棟アパート標準（関東・〜1.5億）',
          isDefault: profiles.length === 0,
          constraints: {
            ...base.constraints,
            prefectures: ['東京都', '神奈川県', '埼玉県', '千葉県'],
            propertyTypes: ['invest_apartment'],
            maxPriceMan: 15000,
            maxAgeYears: 30,
          },
        }
      : {
          ...base,
          id: newId,
          name: `マイ条件 ${profiles.length + 1}`,
          isDefault: profiles.length === 0,
        };
    upsertProfile(newPreset);
    setActiveProfileId(newId);
    setDraft(newPreset);
    setFormError(null);
    setConfirmDeleteId(null);
  };

  const handleRequestDelete = () => {
    if (confirmDeleteId === activeProfile.id) {
      deleteProfile(activeProfile.id);
      setConfirmDeleteId(null);
    } else {
      setConfirmDeleteId(activeProfile.id);
    }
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
    <div className="space-y-4">
      {/* TopBar */}
      <header className="es-card px-4 lg:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-[20px] lg:text-[22px] font-bold text-[#1a1a1a] leading-tight">
              マイ条件プリセット設定
            </h1>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold border bg-[#f0f9ff] border-[#0066be] text-[#00428c] es-numeric">
              {profiles.length}件登録
            </span>
          </div>
          <p className="text-[13px] text-[#4d4d4d] mt-1">
            {isOwner
              ? '日次フィード・相場観で使う抽出条件プリセットを管理します（融資前提・一次フィルタ・計算モデル・システム管理は左メニューの独立画面へ分離）。'
              : '事前評価済み物件DBに対するマイチャンネル条件を保存します（日次フィードへ即時連動）。'}
          </p>
        </div>
      </header>

      {formError && (
        <div
          role="alert"
          className="rounded-lg bg-[#fdeeee] border border-[#ce0000] px-4 py-3 text-[13px] font-bold text-[#a90000]"
        >
          {formError}
        </div>
      )}

      {/* EMPTY STATE (0 presets saved) */}
      {profiles.length === 0 ? (
        <section
          aria-label="マイ条件プリセット未作成"
          className="es-card p-8 lg:p-12 max-w-2xl mx-auto text-center space-y-5"
        >
          <div className="w-16 h-16 mx-auto rounded-full bg-[#f0f9ff] border border-[#0066be] flex items-center justify-center text-[#00428c]">
            <SlidersHorizontal className="w-8 h-8" aria-hidden="true" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h2 className="text-[18px] font-bold text-[#1a1a1a]">
              マイ条件プリセットがまだありません
            </h2>
            <p className="text-[14px] text-[#4d4d4d] leading-relaxed">
              対象エリア・売出価格上限・築年数・P10割安しきい値をプリセット登録すると、日次フィードと相場観があなたの投資基準で自動的に絞り込まれます。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => handleCreatePreset(false)}
              className="min-h-[48px] px-5 rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>新規プリセットを作成</span>
            </button>
            <button
              type="button"
              onClick={() => handleCreatePreset(true)}
              className="min-h-[48px] px-5 rounded-lg bg-white hover:bg-[#f0f9ff] border border-[#00428c] text-[#00428c] text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>テンプレートから作成（1棟アパート標準）</span>
            </button>
          </div>
          <p className="text-[12px] text-[#666666]">
            ※ プリセットを作成すると、右側に直近DBでのヒット件数予測がリアルタイム表示されます。
          </p>
        </section>
      ) : (
        /* 2-Column Layout: Left = Preset Switcher & Form / Right = Separated Hit Prediction Card */
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-4 items-start">
          {/* LEFT CARD: Preset Switcher Toolbar + Condition Edit Form */}
          <section className="es-card p-4 lg:p-5 space-y-5 min-w-0">
            {/* Unified Preset Toolbar: Switcher + New + Delete closely grouped */}
            <div className="space-y-2 pb-4 border-b border-[#949494]">
              <label
                htmlFor="preset-selector"
                className="block text-[12px] font-bold text-[#4d4d4d]"
              >
                編集中のプリセット（{profiles.length}件保存済み）
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  id="preset-selector"
                  value={activeProfile.id}
                  onChange={(e) => setActiveProfileId(e.target.value)}
                  className="flex-1 min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold text-[#1a1a1a]"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}（〜{p.constraints.maxPriceMan.toLocaleString('ja-JP')}万円）
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCreatePreset(false)}
                    className="flex-1 sm:flex-initial min-h-[44px] px-3.5 rounded-lg bg-white hover:bg-[#f0f9ff] border border-[#00428c] text-[#00428c] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>新規</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRequestDelete}
                    className={`flex-1 sm:flex-initial min-h-[44px] px-3.5 rounded-lg border text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      confirmDeleteId === activeProfile.id
                        ? 'bg-[#a90000] border-[#a90000] text-white'
                        : 'bg-[#fdeeee] hover:bg-[#fbdada] border-[#ce0000] text-[#a90000]'
                    }`}
                  >
                    <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{confirmDeleteId === activeProfile.id ? '削除を確定' : '削除'}</span>
                  </button>
                </div>
              </div>
              {confirmDeleteId === activeProfile.id && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#fdeeee] border border-[#ce0000] px-3 py-2 text-[12px] text-[#a90000]">
                  <span className="font-bold">
                    「{activeProfile.name}」を削除しますか？もう一度「削除を確定」を押すと削除されます。
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[32px] px-2.5 rounded bg-white border border-[#ce0000] text-[#a90000] font-bold shrink-0 cursor-pointer"
                  >
                    キャンセル
                  </button>
                </div>
              )}
            </div>

            {/* Condition Edit Form */}
            <div className="space-y-4">
              <h2 className="text-[16px] font-bold text-[#1a1a1a]">抽出条件の編集</h2>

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

              <button
                type="button"
                onClick={handleSave}
                className="w-full min-h-[48px] rounded-lg bg-[#00428c] hover:bg-[#00316a] text-white text-[14px] font-bold cursor-pointer"
              >
                {savedNotice
                  ? '✓ 保存しました（日次フィード・相場観を再計算済）'
                  : 'このプリセットを保存して再計算'}
              </button>
            </div>
          </section>

          {/* RIGHT INDEPENDENT CARD: Hit Prediction (completely separated from preset switcher) */}
          <aside
            aria-label="ヒット件数予測"
            className="es-card p-4 lg:p-5 space-y-4 border-[#0066be] xl:sticky xl:top-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-bold text-[#1a1a1a]">ヒット件数予測</h2>
              <span className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${volumeBadge.cls}`}>
                {volumeBadge.text}
              </span>
            </div>

            <p className="text-[12px] text-[#4d4d4d]">
              左の抽出条件にもとづく直近DBシミュレーション結果です。
            </p>

            <div className="rounded-lg bg-[#f0f9ff] border border-[#0066be] p-4 space-y-1">
              <div className="text-[12px] font-bold text-[#00428c]">該当物件数（直近取得分）</div>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-[28px] font-bold text-[#1a1a1a] leading-none es-numeric">
                  {totalMatch}件
                </span>
                <span className="text-[12px] font-bold text-[#4d4d4d] es-numeric">
                  / 全 {totalMarket} 件中
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg bg-[#e6f5ec] border border-[#1d8b56] p-3">
                <div className="text-[11px] font-bold text-[#115a36]">P10 合格</div>
                <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                  {exactPass}件
                </div>
              </div>
              <div className="rounded-lg bg-[#fbf5e0] border border-[#927200] p-3">
                <div className="text-[11px] font-bold text-[#8b3200]">指値・準合格</div>
                <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                  {nearPass}件
                </div>
              </div>
            </div>

            <p className="text-[12px] text-[#666666]">
              ※ 推奨ボリュームは週 10〜30 件です。条件を絞る・緩めるとリアルタイムに更新されます。
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
