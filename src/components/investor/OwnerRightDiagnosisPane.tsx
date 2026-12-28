'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  MessageSquarePlus,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import { toTaxSimulatePropertyPayload } from '@/lib/api/normalizer';
import { calcStressTest, inferLoanTermYears } from '@/lib/domain/financeCalc';
import type { PropertyNote, TaxSimulationResult, ViewerPropertyItem } from '@/types/estatescope';

interface OwnerRightDiagnosisPaneProps {
  item: ViewerPropertyItem;
}

export default function OwnerRightDiagnosisPane({ item }: OwnerRightDiagnosisPaneProps) {
  const router = useRouter();
  const {
    apiClient,
    activeProfile,
    triageProperty,
    notesMap,
    addPropertyNote,
  } = useInvestorApp();

  const [taxSim, setTaxSim] = useState<TaxSimulationResult | null>(null);
  const [loadingTax, setLoadingTax] = useState(false);
  const [noteCategory, setNoteCategory] = useState<PropertyNote['category']>('broker_reply');
  const [noteBody, setNoteBody] = useState('');
  const [copiedQuestions, setCopiedQuestions] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingTax(true);
    const annualRentMan = item.annualRentMan ?? Math.round(item.priceMan * 0.075);
    apiClient
      .simulateTax(
        {
          property: toTaxSimulatePropertyPayload(item),
          asking_price_man: item.priceMan,
          annual_rent_man: annualRentMan,
          profile_override: activeProfile.financing.taxProfileOverride,
        },
        {
          propertyType: String(item.propertyType),
          structure: item.structure,
          ageYears: item.ageYears,
          units: item.units,
          interestRate: activeProfile.financing.interestRate,
          downPaymentRatio: activeProfile.financing.downPaymentRatio,
        }
      )
      .then((res) => {
        if (active) setTaxSim(res.data.simulation);
      })
      .catch(() => {
        if (active) setTaxSim(null);
      })
      .finally(() => {
        if (active) setLoadingTax(false);
      });
    return () => {
      active = false;
    };
  }, [apiClient, item, activeProfile]);

  const stressScenarios = useMemo(() => {
    const annualRentMan = item.annualRentMan ?? Math.round(item.priceMan * 0.075);
    const loanTermYears = inferLoanTermYears(
      item.structure,
      item.ageYears,
      activeProfile.financing.loanTermYears
    );
    const base = {
      priceMan: item.priceMan,
      annualRentMan,
      opexRatio: 0.18,
      downPaymentRatio: activeProfile.financing.downPaymentRatio,
      interestRate: activeProfile.financing.interestRate,
      loanTermYears,
    };
    return [
      { label: '標準', ...calcStressTest({ ...base, stressVacancyAdd: 0, stressRateAdd: 0 }) },
      { label: '金利+1.0% / 空室+10%', ...calcStressTest({ ...base, stressVacancyAdd: 0.1, stressRateAdd: 0.01 }) },
      { label: '極端 +2.0% / 空室+20%', ...calcStressTest({ ...base, stressVacancyAdd: 0.2, stressRateAdd: 0.02 }) },
    ];
  }, [item, activeProfile]);

  const landmineHypotheses = useMemo(() => {
    const out: string[] = [];
    if (item.riskFlags.isUnbuildable) out.push('再建築不可または接道義務未達の可能性あり（融資不可リスク）');
    if (item.riskFlags.isLeasehold) out.push('借地権物件：地代・更新料・承諾料の精査が必須');
    if (item.riskFlags.retainingWallRisk !== 'none') out.push('擁壁・がけ条例の改修リスク（建築確認・検査済証確認）');
    if ((item.ageYears ?? 0) >= 28) out.push(`築${item.ageYears}年：大規模修繕（屋根・外壁・給排水管）の履歴確認`);
    if (item.riskFlags.isAsIsCondition) out.push('現況渡し・契約不適合責任免責の特約条件を要確認');
    if (out.length === 0) {
      out.push('レントロールと直近2年の修繕履歴・滞納状況・AD水準を仲介へ事前確認');
    }
    return out;
  }, [item]);

  const brokerQuestions = useMemo(
    () => [
      `1. ${item.propertyName} の最新レントロール（各戸家賃・入居時期・更新条件）をご共有いただけますか？`,
      `2. 建築確認済証・検査済証の有無および直近の大規模修繕履歴を教えてください。`,
      `3. 目標指値 ${item.targetBidPriceMan ? `${item.targetBidPriceMan.toLocaleString('ja-JP')}万円` : 'ご相談'} での買付検討にあたり、売主様の価格目線を伺えますでしょうか？`,
    ],
    [item]
  );

  const propertyNotes = notesMap[item.id] || [];

  const handleCopyQuestions = async () => {
    try {
      await navigator.clipboard.writeText(brokerQuestions.join('\n'));
      setCopiedQuestions(true);
      setTimeout(() => setCopiedQuestions(false), 2000);
    } catch {
      // ignore clipboard errors in headless environments
    }
  };

  const handleAddNote = async () => {
    if (!noteBody.trim()) return;
    await addPropertyNote(item.id, noteCategory, noteBody);
    setNoteBody('');
  };

  const handleSendToComparison = async () => {
    await triageProperty(
      item.id,
      {
        status: 'shortlisted',
        targetBidPriceMan: item.targetBidPriceMan,
        triggerAiBrief: true,
      },
      `${item.propertyName} を検討中（比較・決裁ボード）へ送付しました`
    );
    router.push('/decisions');
  };

  const postTaxCfMan = taxSim?.shared_scheme?.post_tax_net_cashflow_man ?? null;
  const deadCrossYear = taxSim?.depreciation?.dead_cross_year ?? null;

  return (
    <div className="mt-4 pt-4 border-t-2 border-[#6f23d0] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f1eafa] text-[#5109ad] text-[12px] font-bold">
          <Building2 className="w-3.5 h-3.5" />
          <span>OWNER 実戦診断（融資・30:35:35税務）</span>
        </span>
        {item.targetBidPriceMan && (
          <span className="text-[12px] font-bold text-[#5109ad] es-numeric">
            目標指値 {item.targetBidPriceMan.toLocaleString('ja-JP')}万
          </span>
        )}
      </div>

      {/* 30:35:35 Tax CF & Dead Cross */}
      <div className="rounded-lg bg-[#f1eafa] border border-[#6f23d0] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 text-[12px] font-bold text-[#5109ad]">
          <span>30:35:35 税引後キャッシュフロー試算</span>
          <span className="es-numeric">
            金利 {(activeProfile.financing.interestRate * 100).toFixed(2)}% / 自己資金{' '}
            {Math.round(activeProfile.financing.downPaymentRatio * 100)}%
          </span>
        </div>
        {loadingTax ? (
          <p className="text-[12px] text-[#4d4d4d]">税務シミュレーションを計算中...</p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white border border-[#949494] rounded p-2">
              <div className="text-[11px] text-[#4d4d4d]">税引後年間CF</div>
              <div
                className={`text-[14px] font-bold es-numeric mt-0.5 ${
                  (postTaxCfMan ?? 0) >= 0 ? 'text-[#115a36]' : 'text-[#a90000]'
                }`}
              >
                {postTaxCfMan !== null
                  ? `${postTaxCfMan >= 0 ? '+' : ''}${postTaxCfMan.toFixed(1)}万`
                  : '—'}
              </div>
            </div>
            <div className="bg-white border border-[#949494] rounded p-2">
              <div className="text-[11px] text-[#4d4d4d]">DSCR（標準）</div>
              <div className="text-[14px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {stressScenarios[0].dscr.toFixed(2)}x
              </div>
            </div>
            <div className="bg-white border border-[#949494] rounded p-2">
              <div className="text-[11px] text-[#4d4d4d]">デッドクロス</div>
              <div className="text-[14px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {deadCrossYear ? `${deadCrossYear}年目` : '安全圏'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3-Scenario Stress Test */}
      <div className="space-y-1.5">
        <h4 className="text-[13px] font-bold text-[#1a1a1a]">3段階ストレステスト（金利・空室）</h4>
        <table className="es-table-dense border border-[#949494] bg-white">
          <thead>
            <tr className="bg-[#f2f2f2] text-[#1a1a1a] text-left">
              <th className="text-[12px] font-bold">シナリオ</th>
              <th className="text-[12px] font-bold text-right">DSCR</th>
              <th className="text-[12px] font-bold text-right">税前CF/年</th>
            </tr>
          </thead>
          <tbody>
            {stressScenarios.map((sc) => (
              <tr key={sc.label}>
                <td className="text-[12px] text-[#1a1a1a]">{sc.label}</td>
                <td className="text-[12px] font-bold text-right es-numeric">
                  {sc.dscr.toFixed(2)}x
                </td>
                <td
                  className={`text-[12px] font-bold text-right es-numeric ${
                    sc.preTaxCf < 0 ? 'text-[#a90000] bg-[#fdeeee]' : 'text-[#115a36]'
                  }`}
                >
                  {sc.preTaxCf >= 0 ? '+' : ''}
                  {Math.round(sc.preTaxCf).toLocaleString('ja-JP')}万
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* AI Landmine Hypotheses */}
      <div className="rounded-lg bg-[#fdeeee] border border-[#ce0000] p-3 space-y-1.5">
        <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#a90000]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>AI 地雷仮説・重点確認ポイント</span>
        </div>
        <ul className="space-y-1 text-[12px] text-[#1a1a1a] list-disc pl-4">
          {landmineHypotheses.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      </div>

      {/* Broker Question Copy */}
      <button
        type="button"
        onClick={() => void handleCopyQuestions()}
        className="w-full min-h-[44px] px-3 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        {copiedQuestions ? (
          <>
            <Check className="w-4 h-4 text-[#115a36]" />
            <span>仲介確認テンプレをコピーしました</span>
          </>
        ) : (
          <>
            <Copy className="w-4 h-4" />
            <span>仲介への確認質問（3点）をコピー</span>
          </>
        )}
      </button>

      {/* Quick Broker Memo */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="owner-memo-input" className="text-[13px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5">
            <MessageSquarePlus className="w-4 h-4 text-[#5109ad]" />
            <span>仲介メモ（{propertyNotes.length}件）</span>
          </label>
          <select
            aria-label="メモ種別"
            value={noteCategory}
            onChange={(e) => setNoteCategory(e.target.value as PropertyNote['category'])}
            className="min-h-[36px] px-2 rounded border border-[#949494] bg-white text-[12px] text-[#1a1a1a]"
          >
            <option value="broker_reply">仲介回答</option>
            <option value="site_visit">現地確認</option>
            <option value="bank_consult">銀行相談</option>
            <option value="general">所感</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            id="owner-memo-input"
            type="text"
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="仲介からの回答・指値感触を記録..."
            className="flex-1 min-h-[44px] px-3 rounded-lg border border-[#4d4d4d] bg-white text-[14px] text-[#1a1a1a]"
          />
          <button
            type="button"
            onClick={() => void handleAddNote()}
            className="es-target px-3 rounded-lg bg-[#1a1a1a] hover:bg-[#4d4d4d] text-white text-[13px] font-bold inline-flex items-center justify-center cursor-pointer"
          >
            保存
          </button>
        </div>
        {propertyNotes.slice(0, 2).map((n) => (
          <div key={n.id} className="text-[12px] bg-[#f2f2f2] border border-[#949494] rounded p-2 text-[#1a1a1a]">
            {n.body}
          </div>
        ))}
      </div>

      {/* Primary Owner CTA: Send to Comparison Board */}
      <button
        type="button"
        onClick={() => void handleSendToComparison()}
        className="w-full min-h-[48px] px-4 rounded-lg bg-[#5109ad] hover:bg-[#3f0786] text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        <Send className="w-4 h-4" />
        <span>＋ 比較・決裁ボードへ送る</span>
      </button>

      {item.isAnomaly && (
        <div className="rounded-lg bg-[#fdeeee] border border-[#ce0000] p-2.5 text-[12px] text-[#a90000] flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>隔離理由: {item.anomalyReason}</span>
        </div>
      )}
    </div>
  );
}
