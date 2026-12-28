'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import ConceptHint from '@/components/investor/ConceptHint';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import OwnerOnlyGuard from '@/components/investor/OwnerOnlyGuard';
import type { SearchProfile } from '@/types/estatescope';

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
    if (!Object.hasOwn(cur, k) || !cur[k] || typeof cur[k] !== 'object') {
      cur[k] = {};
    }
    cur = cur[k] as Record<string, unknown>;
  }
  const lastKey = parts.at(-1);
  if (lastKey) {
    cur[lastKey] = val;
  }
  return root;
}

export default function FinancingSettingsPage() {
  const { isOwner, activeProfile, upsertProfile, taxSchema, taxSchemaLive } = useInvestorApp();

  const [draft, setDraft] = useState<SearchProfile>(activeProfile);
  const [stressAutoApply, setStressAutoApply] = useState(true);
  const [showAllTaxFields, setShowAllTaxFields] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(activeProfile);
  }, [activeProfile]);

  const effectiveTaxProfile = useMemo(() => {
    const base = (taxSchema?.profile || {}) as Record<string, unknown>;
    const override = (draft.financing.taxProfileOverride || {}) as Record<string, unknown>;
    const merged: Record<string, unknown> = structuredClone(base);
    for (const [grp, vals] of Object.entries(override)) {
      if (vals && typeof vals === 'object') {
        const existing = merged[grp] as Record<string, unknown> | undefined;
        merged[grp] = {
          ...existing,
          ...(vals as Record<string, unknown>),
        };
      }
    }
    return merged;
  }, [taxSchema, draft.financing.taxProfileOverride]);

  if (!isOwner) {
    return <OwnerOnlyGuard featureName="融資前提＆30:35:35税務プロファイル" />;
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

  const handleSave = () => {
    upsertProfile(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-4">
      <header className="es-card px-4 lg:px-5 py-4 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-[20px] lg:text-[22px] font-bold text-[#1a1a1a] leading-tight">
            融資前提＆30:35:35税務プロファイル
          </h1>
          <span className="px-2 py-0.5 rounded bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold">
            OWNER 専用
          </span>
        </div>
        <p className="text-[13px] text-[#4d4d4d]">
          日次フィード診断・比較決裁ボード・即席セカンドオピニオンの税引後CF・DSCR・ストレステスト試算に適用される前提条件です。
        </p>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {/* Card 1: Financing Assumptions */}
        <section className="es-card p-4 lg:p-5 space-y-4 border-[#6f23d0]">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-[16px] font-bold text-[#1a1a1a]">融資前提条件</h2>
            <div className="flex items-center gap-1.5">
              <span className="px-2.5 py-0.5 rounded bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold es-numeric">
                DSCR下限 {(draft.criteria.minDscr ?? 1.25).toFixed(2)}
              </span>
              <ConceptHint
                compact
                tone="owner"
                term="DSCR（借入償還余裕率）"
                summary="年間純収益（NOI）÷ 年間ローン返済額で算出する安全指標です。1.0未満は持ち出し赤字、1.25以上は金融機関が安心する水準とされます。"
                impact="この下限を下回る物件はリスク警告や指値対象として扱われます。"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="block text-[12px] font-bold text-[#4d4d4d]">想定金利 (%)</span>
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
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[12px] font-bold text-[#4d4d4d]">融資期間 (年)</span>
              <input
                type="number"
                value={draft.financing.loanTermYears ?? 25}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    financing: { ...prev.financing, loanTermYears: Number(e.target.value) },
                  }))
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[12px] font-bold text-[#4d4d4d]">自己資金 (%)</span>
              <input
                type="number"
                value={Math.round(draft.financing.downPaymentRatio * 100)}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    financing: {
                      ...prev.financing,
                      downPaymentRatio: Math.max(0, Math.min(100, Number(e.target.value))) / 100,
                    },
                  }))
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] font-bold es-numeric text-[#1a1a1a]"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#f1eafa] border border-[#6f23d0]">
            <div>
              <div className="text-[13px] font-bold text-[#1a1a1a]">
                金利+1.0%・空室15% ストレス自動適用
              </div>
              <div className="text-[12px] text-[#4d4d4d]">
                各物件診断で自動的にストレステスト後のDSCRを算出します
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStressAutoApply((v) => !v)}
              className={`min-h-[44px] px-4 rounded-lg text-[13px] font-bold shrink-0 cursor-pointer ${
                stressAutoApply
                  ? 'bg-[#5109ad] text-white'
                  : 'bg-white border border-[#7f7f7f] text-[#1a1a1a]'
              }`}
            >
              {stressAutoApply ? 'ON' : 'OFF'}
            </button>
          </div>
        </section>

        {/* Card 2: 30:35:35 Tax Profile */}
        <section className="es-card p-4 lg:p-5 space-y-4 border-[#6f23d0]">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[16px] font-bold text-[#1a1a1a] es-numeric">
                {spouseSharePct}:{primaryLoanPct}:{corpLoanPct} 税務プロファイル連携
              </h2>
              <ConceptHint
                compact
                tone="owner"
                term="30:35:35 税務プロファイル"
                summary="自己/配偶者枠・本人償却枠・法人CF枠の配分と限界税率にもとづき、減価償却による節税効果とデッドクロス後の税引後手残りを試算する前提です。"
                impact="表面利回りだけでなく「税金まで払った後の実質キャッシュフロー」で物件比較できます。"
              />
            </div>
            <span className="px-2.5 py-0.5 rounded bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36] text-[11px] font-bold">
              {taxSchemaLive ? 'live税務API' : '標準スキーマ'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="py-2 px-1.5 rounded-lg bg-[#5109ad] text-white text-[12px] font-bold es-numeric">
              {spouseSharePct}% 自己/配偶者
            </div>
            <div className="py-2 px-1.5 rounded-lg bg-[#f0f9ff] border border-[#0066be] text-[#00428c] text-[12px] font-bold es-numeric">
              {primaryLoanPct}% 本人償却
            </div>
            <div className="py-2 px-1.5 rounded-lg bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36] text-[12px] font-bold es-numeric">
              {corpLoanPct}% 法人CF
            </div>
          </div>

          <p className="text-[12px] text-[#4d4d4d] es-numeric">
            限界税率 {marginalTaxPct}% ｜ 税引後CF・デッドクロス自動試算（全
            {taxSchema?.schema.fields.length ?? 0}項目）
          </p>

          {taxSchema && (
            <div className="pt-2 border-t border-[#949494]">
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
                <div className="mt-2 space-y-4 max-h-[380px] overflow-y-auto pr-1">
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
                            const rawVal = getNestedValue(effectiveTaxProfile, f.key) ?? f.default;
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
                                    onChange={(e) => handleTaxFieldChange(f.key, e.target.checked)}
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

          <button
            type="button"
            onClick={handleSave}
            className="w-full min-h-[48px] rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[14px] font-bold cursor-pointer"
          >
            {savedNotice
              ? '✓ 融資・税務前提を保存して全画面へ反映しました'
              : '融資・税務前提を保存して全画面へ反映'}
          </button>
        </section>
      </div>
    </div>
  );
}
