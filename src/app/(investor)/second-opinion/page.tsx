'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Sparkles } from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import ExternalAiConsultPanel from '@/components/investor/ExternalAiConsultPanel';
import OwnerOnlyGuard from '@/components/investor/OwnerOnlyGuard';
import { EstateScopeApiClient } from '@/lib/api/client';
import { buildExternalAiContextFromSecondOpinion } from '@/lib/domain/externalAiPrompt';
import { calcStressTest, inferLoanTermYears } from '@/lib/domain/financeCalc';
import type { SecondOpinionResult } from '@/types/estatescope';

type InputPanel = 'none' | 'manual' | 'email';

const PROGRESS_STAGES = [
  'URLページ解析中...',
  'AI価格モデル（P10 / DCF）推論中...',
  '30:35:35 税務・融資シミュレーション中...',
  '地雷仮説・仲介質問テンプレート生成中...',
];

const SEVERITY_STYLE = {
  high: { label: '高', cls: 'bg-[#fdeeee] border border-[#ce0000] text-[#a90000]' },
  medium: { label: '中', cls: 'bg-[#fbf5e0] border border-[#927200] text-[#8b3200]' },
  low: { label: '低', cls: 'bg-[#e6e6e6] border border-[#7f7f7f] text-[#1a1a1a]' },
} as const;

export default function SecondOpinionPage() {
  const router = useRouter();
  const { isOwner, apiClient, activeProfile, addEvaluatedPropertyToShortlist } = useInvestorApp();

  const [urlInput, setUrlInput] = useState('https://rakumachi.jp/syuueki/item/demo-kawasaki-rc');
  const [inputPanel, setInputPanel] = useState<InputPanel>('none');
  const [running, setRunning] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<SecondOpinionResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [addedShortlist, setAddedShortlist] = useState(false);
  const [useTargetBidForStress, setUseTargetBidForStress] = useState(true);

  const [manualType, setManualType] = useState<'apartment' | 'mansion' | 'kodate' | 'tochi'>(
    'apartment'
  );
  const [manualName, setManualName] = useState('川崎市幸区 1棟RCマンション');
  const [manualAddress, setManualAddress] = useState('神奈川県川崎市幸区南加瀬2丁目');
  const [manualStation, setManualStation] = useState('新川崎');
  const [manualWalk, setManualWalk] = useState(11);
  const [manualPriceMan, setManualPriceMan] = useState(8400);
  const [manualAnnualRentMan, setManualAnnualRentMan] = useState(680);
  const [manualStructure, setManualStructure] = useState('RC造');
  const [manualBuiltYear, setManualBuiltYear] = useState(2007);
  const [manualUnits, setManualUnits] = useState(10);
  const [manualLandM2] = useState(215);
  const [manualBuildingM2] = useState(320);

  const [brokerEmailText, setBrokerEmailText] = useState('');

  // Render an instant initial preview on mount (0ms) for Owner; actual submissions use live apiClient
  useEffect(() => {
    if (!isOwner || result) return;
    let cancelled = false;
    const previewClient = new EstateScopeApiClient('mock', null);
    previewClient
      .runSecondOpinionByManual({
        propertyType: manualType,
        propertyName: manualName,
        address: manualAddress,
        station: manualStation,
        walkMin: manualWalk,
        askingPriceMan: manualPriceMan,
        annualRentMan: manualAnnualRentMan,
        structure: manualStructure,
        builtYear: manualBuiltYear,
        units: manualUnits,
        landAreaM2: manualLandM2,
        buildingAreaM2: manualBuildingM2,
        profile: activeProfile,
      })
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner]);

  const stressRows = useMemo(() => {
    if (!result) return [];
    const basePrice =
      useTargetBidForStress && result.targetBidPriceMan
        ? result.targetBidPriceMan
        : result.askingPriceMan;
    const baseRate = activeProfile.financing.interestRate;
    const termYears = inferLoanTermYears(
      result.structure,
      result.ageYears,
      activeProfile.financing.loanTermYears
    );
    const scenarios = [
      {
        label: `標準 (${(baseRate * 100).toFixed(2)}% / 空室10%)`,
        interestDelta: 0,
        vacancyRate: 0.1,
      },
      {
        label: `上昇 (${((baseRate + 0.01) * 100).toFixed(2)}% / 空室15%)`,
        interestDelta: 0.01,
        vacancyRate: 0.15,
      },
      {
        label: `極端 (${((baseRate + 0.015) * 100).toFixed(2)}% / 空室20%)`,
        interestDelta: 0.015,
        vacancyRate: 0.2,
      },
    ];
    return scenarios.map((sc) => {
      const out = calcStressTest({
        priceMan: basePrice,
        annualRentMan: result.annualRentMan,
        opexRatio: 0.18,
        downPaymentRatio: activeProfile.financing.downPaymentRatio,
        interestRate: baseRate,
        loanTermYears: termYears,
        stressRateAdd: sc.interestDelta,
        stressVacancyAdd: Math.max(0, sc.vacancyRate - 0.1),
      });
      const monthlyCf = Math.round((out.preTaxCf / 12) * 10) / 10;
      const badge =
        monthlyCf < 0 || out.dscr < 1.0
          ? { text: '赤字', cls: 'bg-[#fdeeee] border border-[#ce0000] text-[#a90000]' }
          : out.dscr < 1.2
          ? { text: '注意', cls: 'bg-[#fbf5e0] border border-[#927200] text-[#8b3200]' }
          : { text: '安全', cls: 'bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36]' };
      return {
        label: sc.label,
        monthlyCf,
        dscr: out.dscr,
        badge,
      };
    });
  }, [result, activeProfile, useTargetBidForStress]);

  const priceTrack = useMemo(() => {
    if (!result) return null;
    const p50 = result.predictedPriceMan ?? Math.round(result.askingPriceMan * 1.07);
    const p10 = result.linkedProperty.evaluation.p10PriceMan ?? Math.round(p50 * 0.91);
    const bid = result.targetBidPriceMan ?? Math.round(result.askingPriceMan * 0.92);
    const ask = result.askingPriceMan;
    const minV = Math.min(bid, p10, ask, p50) * 0.88;
    const maxV = Math.max(bid, p10, ask, p50) * 1.08;
    const span = Math.max(1, maxV - minV);
    const pct = (v: number) => Math.max(4, Math.min(96, ((v - minV) / span) * 100));
    return { p10, p50, bid, ask, p10Pct: pct(p10), bidPct: pct(bid), askPct: pct(ask) };
  }, [result]);

  const brokerMessageText = useMemo(() => {
    if (!result) return '';
    const qs = result.brokerQuestions.slice(0, 3);
    const numbered = qs.map((q, i) => `(${i + 1})${q.replace(/^[①②③\d.)\s]+/, '')}`).join('、');
    const bidStr = result.targetBidPriceMan
      ? `${result.targetBidPriceMan.toLocaleString('ja-JP')}万での指値可能性`
      : '価格交渉の余地';
    return `「お世話になります。${result.propertyName}につき、${numbered || '大規模修繕履歴・現行レントロール'}、および${bidStr}をご教示ください。」`;
  }, [result]);

  if (!isOwner) {
    return <OwnerOnlyGuard featureName="即席セカンドオピニオン" />;
  }

  const handleRunUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!urlInput.trim()) {
      setErrorMsg('＊ 物件URLを入力してください。');
      return;
    }
    setRunning(true);
    setErrorMsg(null);
    setAddedShortlist(false);
    setStageIdx(0);
    try {
      const res = await apiClient.runSecondOpinionByUrl({
        url: urlInput.trim(),
        profile: activeProfile,
        onStage: (i) => setStageIdx(i),
      });
      setResult(res);
    } catch (err) {
      setErrorMsg(`＊ ${err instanceof Error ? err.message : 'URL査定に失敗しました。'}`);
    } finally {
      setRunning(false);
    }
  };

  const handleRunManual = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setRunning(true);
    setErrorMsg(null);
    setAddedShortlist(false);
    try {
      const res = await apiClient.runSecondOpinionByManual({
        propertyType: manualType,
        propertyName: manualName,
        address: manualAddress,
        station: manualStation,
        walkMin: manualWalk,
        askingPriceMan: manualPriceMan,
        annualRentMan: manualAnnualRentMan,
        structure: manualStructure,
        builtYear: manualBuiltYear,
        units: manualUnits,
        landAreaM2: manualLandM2,
        buildingAreaM2: manualBuildingM2,
        profile: activeProfile,
      });
      setResult(res);
      setInputPanel('none');
    } catch (err) {
      setErrorMsg(`＊ ${err instanceof Error ? err.message : '条件査定に失敗しました。'}`);
    } finally {
      setRunning(false);
    }
  };

  const handleExtractBrokerEmail = () => {
    const txt = brokerEmailText;
    const priceMatch = txt.match(/([\d,]+)\s*万円/) || txt.match(/([\d.]+)\s*億円/);
    if (priceMatch) {
      const num = Number(priceMatch[1].replace(/,/g, ''));
      if (Number.isFinite(num) && num > 0) {
        setManualPriceMan(priceMatch[0].includes('億') ? Math.round(num * 10000) : Math.round(num));
      }
    }
    const yieldMatch = txt.match(/(?:利回り|表面)\s*[:：]?\s*([\d.]+)\s*%/);
    if (yieldMatch && manualPriceMan > 0) {
      const y = Number(yieldMatch[1]);
      if (y > 0 && y < 30) {
        setManualAnnualRentMan(Math.round((manualPriceMan * y) / 100));
      }
    }
    const walkMatch = txt.match(/徒歩\s*(\d+)\s*分/);
    if (walkMatch) setManualWalk(Number(walkMatch[1]));
    const yearMatch = txt.match(/(19\d{2}|20\d{2})年/);
    if (yearMatch) setManualBuiltYear(Number(yearMatch[1]));
    const addrMatch = txt.match(/(東京都|神奈川県|埼玉県|千葉県)[^\n\r、。 ]+/);
    if (addrMatch) {
      setManualAddress(addrMatch[0]);
      setManualName(`${addrMatch[0]} 査定候補`);
    }
    setInputPanel('manual');
  };

  const handleCopyQuestions = async () => {
    try {
      await navigator.clipboard.writeText(brokerMessageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleAddToDecisions = () => {
    if (!result) return;
    addEvaluatedPropertyToShortlist(result.linkedProperty);
    setAddedShortlist(true);
    setTimeout(() => router.push('/decisions'), 500);
  };

  const verdictBadge =
    result?.verdict === 'buy_now'
      ? { label: 'P10合格（買い付け推奨）', cls: 'bg-[#e6f5ec] border border-[#1d8b56] text-[#115a36]' }
      : result?.verdict === 'pass'
      ? { label: '見送り推奨', cls: 'bg-[#fdeeee] border border-[#ce0000] text-[#a90000]' }
      : { label: '条件付合格（指値推奨）', cls: 'bg-[#fbf5e0] border border-[#927200] text-[#8b3200]' };

  const isApartmentScheme = activeProfile.constraints.propertyTypes.includes('invest_apartment');

  return (
    <div className="space-y-4 max-w-[820px] mx-auto lg:max-w-none">
      {/* TopBar */}
      <header className="es-card px-4 lg:px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[20px] lg:text-[22px] font-bold text-[#1a1a1a] leading-tight">
              即席セカンドオピニオン
            </h1>
            <span className="px-2 py-0.5 rounded bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold">
              OWNER
            </span>
          </div>
          <p className="text-[13px] text-[#4d4d4d] mt-1">
            外部ポータルURL・仲介マイソク条件からP10理論価格・目標指値・金利ストレステスト・AI地雷仮説を即時試算
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-lg bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[12px] font-bold es-numeric self-start lg:self-center">
          前提: {isApartmentScheme ? '30:35:35' : '現金/扶養枠'} / 金利{' '}
          {(activeProfile.financing.interestRate * 100).toFixed(2)}%
        </span>
      </header>

      {/* URL Input & Modes */}
      <section className="es-card p-4 space-y-3">
        <form onSubmit={handleRunUrl} className="space-y-2">
          <label className="block text-[13px] font-bold text-[#1a1a1a]">
            物件URL <span className="text-[#a90000]">※必須</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://rakumachi.jp/syuueki/..."
              aria-label="物件URL"
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[14px] text-[#1a1a1a]"
            />
            <button
              type="submit"
              disabled={running}
              className="min-h-[44px] px-5 rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[14px] font-bold shrink-0 cursor-pointer disabled:opacity-60"
            >
              {running ? '診断中...' : '即時診断'}
            </button>
          </div>
        </form>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-[13px] font-bold text-[#1a1a1a] truncate es-numeric">
            {result
              ? `${result.propertyName} ${result.askingPriceMan.toLocaleString('ja-JP')}万 / 築${result.ageYears ?? '—'}年 / ${result.expectedGrossYieldPct?.toFixed(1) ?? '—'}%`
              : 'URLを入力して診断、または条件を手入力してください'}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setInputPanel((p) => (p === 'manual' ? 'none' : 'manual'))}
              className={`min-h-[40px] px-3 rounded-lg text-[12px] font-bold border cursor-pointer ${
                inputPanel === 'manual'
                  ? 'bg-[#5109ad] border-[#5109ad] text-white'
                  : 'bg-white border-[#7f7f7f] text-[#1a1a1a]'
              }`}
            >
              条件手入力
            </button>
            <button
              type="button"
              onClick={() => setInputPanel((p) => (p === 'email' ? 'none' : 'email'))}
              className={`min-h-[40px] px-3 rounded-lg text-[12px] font-bold border cursor-pointer ${
                inputPanel === 'email'
                  ? 'bg-[#5109ad] border-[#5109ad] text-white'
                  : 'bg-white border-[#7f7f7f] text-[#1a1a1a]'
              }`}
            >
              仲介メール貼付
            </button>
          </div>
        </div>

        {running && (
          <div className="rounded-lg bg-[#f0f9ff] border border-[#0066be] px-3 py-2.5 flex items-center gap-2 text-[13px] font-bold text-[#00428c]">
            <Sparkles className="w-4 h-4 animate-pulse shrink-0" />
            <span>{PROGRESS_STAGES[stageIdx] ?? PROGRESS_STAGES[0]}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg bg-[#fdeeee] border border-[#ce0000] px-3 py-2.5 text-[13px] font-bold text-[#a90000]"
          >
            {errorMsg}
          </div>
        )}

        {inputPanel === 'manual' && (
          <form
            onSubmit={handleRunManual}
            className="pt-3 border-t border-[#949494] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[13px]"
          >
            <label className="col-span-2 space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">
                物件名 <span className="text-[#a90000]">※必須</span>
              </span>
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[#1a1a1a]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">種別</span>
              <select
                value={manualType}
                onChange={(e) => setManualType(e.target.value as typeof manualType)}
                className="w-full min-h-[44px] px-2.5 rounded-lg bg-white border border-[#7f7f7f] text-[#1a1a1a]"
              >
                <option value="apartment">一棟収益</option>
                <option value="mansion">区分マンション</option>
                <option value="kodate">戸建</option>
                <option value="tochi">土地</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">構造</span>
              <select
                value={manualStructure}
                onChange={(e) => setManualStructure(e.target.value)}
                className="w-full min-h-[44px] px-2.5 rounded-lg bg-white border border-[#7f7f7f] text-[#1a1a1a]"
              >
                <option value="RC造">RC造</option>
                <option value="鉄骨造">鉄骨造</option>
                <option value="木造">木造</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">
                売出価格（万円） <span className="text-[#a90000]">※</span>
              </span>
              <input
                type="number"
                value={manualPriceMan}
                onChange={(e) => setManualPriceMan(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] es-numeric"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">年間想定家賃（万円）</span>
              <input
                type="number"
                value={manualAnnualRentMan}
                onChange={(e) => setManualAnnualRentMan(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] es-numeric"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">建築年</span>
              <input
                type="number"
                value={manualBuiltYear}
                onChange={(e) => setManualBuiltYear(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] es-numeric"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">徒歩（分）</span>
              <input
                type="number"
                value={manualWalk}
                onChange={(e) => setManualWalk(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] es-numeric"
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">住所</span>
              <input
                type="text"
                value={manualAddress}
                onChange={(e) => setManualAddress(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[12px] font-bold text-[#4d4d4d]">総戸数</span>
              <input
                type="number"
                value={manualUnits}
                onChange={(e) => setManualUnits(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-[#7f7f7f] es-numeric"
              />
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={running}
                className="w-full min-h-[44px] rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[13px] font-bold cursor-pointer"
              >
                この条件で査定
              </button>
            </div>
          </form>
        )}

        {inputPanel === 'email' && (
          <div className="pt-3 border-t border-[#949494] space-y-2.5">
            <textarea
              rows={3}
              value={brokerEmailText}
              onChange={(e) => setBrokerEmailText(e.target.value)}
              placeholder="仲介メールやマイソクのテキストをそのまま貼り付け（価格・利回り・築年・駅徒歩を自動抽出します）"
              className="w-full p-3 rounded-lg bg-white border border-[#7f7f7f] text-[13px]"
            />
            <button
              type="button"
              onClick={handleExtractBrokerEmail}
              className="min-h-[44px] px-4 rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[13px] font-bold cursor-pointer"
            >
              条件を自動抽出して入力欄へ反映
            </button>
          </div>
        )}
      </section>

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Left Column */}
          <div className="space-y-4">
            <section className="es-card p-4 space-y-3 border-[#4d4d4d]">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="text-[12px] font-bold text-[#4d4d4d]">
                    総合判定（P10 & DSCR基準）
                  </div>
                  <span className={`inline-block px-2.5 py-1 rounded text-[13px] font-bold ${verdictBadge.cls}`}>
                    {verdictBadge.label}
                  </span>
                </div>

                <div className="text-right">
                  <div className="text-[12px] font-bold text-[#4d4d4d]">目標指値（逆算）</div>
                  <div className="text-[22px] font-bold text-[#1a1a1a] leading-tight es-numeric">
                    {(result.targetBidPriceMan ?? result.askingPriceMan).toLocaleString('ja-JP')}万円
                  </div>
                  <div className="text-[12px] font-bold text-[#8b3200] es-numeric">
                    {result.targetBidPriceMan
                      ? `売出比 ${result.targetBidPriceMan - result.askingPriceMan >= 0 ? '+' : ''}${(
                          result.targetBidPriceMan - result.askingPriceMan
                        ).toLocaleString('ja-JP')}万 (${result.targetBidDiscountPct?.toFixed(1) ?? '0.0'}%)`
                      : '売出価格で基準達成'}
                  </div>
                </div>
              </div>

              {priceTrack && (
                <div className="rounded-lg bg-[#f2f2f2] border border-[#949494] p-3 space-y-2">
                  <div className="relative h-3.5 rounded-full bg-[#cccccc] overflow-hidden">
                    <div
                      className="absolute top-0 bottom-0 left-0 bg-[#e6f5ec] border-r-2 border-[#115a36]"
                      style={{ width: `${priceTrack.p10Pct}%` }}
                    />
                    <span
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#115a36] border-2 border-white"
                      style={{ left: `${priceTrack.bidPct}%` }}
                      title={`目標指値 ${priceTrack.bid}万円`}
                    />
                    <span
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#1a1a1a] border-2 border-white"
                      style={{ left: `${priceTrack.askPct}%` }}
                      title={`売出価格 ${priceTrack.ask}万円`}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[12px] es-numeric flex-wrap">
                    <span className="font-bold text-[#115a36]">
                      ●指値{priceTrack.bid.toLocaleString('ja-JP')} / P10:{priceTrack.p10.toLocaleString('ja-JP')}万
                    </span>
                    <span className="font-bold text-[#1a1a1a]">
                      ●売出 {priceTrack.ask.toLocaleString('ja-JP')}万
                    </span>
                    <span className="text-[#4d4d4d]">
                      P50: {priceTrack.p50.toLocaleString('ja-JP')}万
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* 3-Scenario Stress Test */}
            <section className="es-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-[15px] font-bold text-[#1a1a1a] es-numeric">
                  ストレステスト（
                  {useTargetBidForStress && result.targetBidPriceMan
                    ? `目標指値 ${result.targetBidPriceMan.toLocaleString('ja-JP')}万`
                    : `売出価格 ${result.askingPriceMan.toLocaleString('ja-JP')}万`}
                  ）
                </h2>
                <button
                  type="button"
                  onClick={() => setUseTargetBidForStress((v) => !v)}
                  className="min-h-[36px] px-3 rounded-lg bg-white border border-[#7f7f7f] text-[#1a1a1a] text-[12px] font-bold cursor-pointer shrink-0"
                >
                  {useTargetBidForStress ? '売出価格に切替' : '目標指値に切替'}
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse es-table-dense">
                  <thead>
                    <tr className="bg-[#e6e6e6] border-y border-[#7f7f7f] text-[12px] text-[#1a1a1a]">
                      <th className="py-2 px-2.5 font-bold">シナリオ</th>
                      <th className="py-2 px-2.5 text-right font-bold">月税後CF</th>
                      <th className="py-2 px-2.5 text-right font-bold">DSCR</th>
                      <th className="py-2 px-2.5 text-right font-bold">判定</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#949494]">
                    {stressRows.map((row) => (
                      <tr key={row.label} className="bg-white">
                        <td className="py-2 px-2.5 font-bold text-[#1a1a1a]">{row.label}</td>
                        <td className="py-2 px-2.5 text-right font-bold text-[#1a1a1a] es-numeric">
                          {row.monthlyCf >= 0 ? '+' : ''}
                          {row.monthlyCf.toFixed(1)}万
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-[#4d4d4d] es-numeric">
                          {row.dscr.toFixed(2)}
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${row.badge.cls}`}>
                            {row.badge.text}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Right Column */}
          <div className="space-y-4">
            <section className="es-card p-4 space-y-3">
              <h2 className="text-[15px] font-bold text-[#1a1a1a]">
                AI 地雷仮説（仲介ヒアリング優先項目）
              </h2>
              <div className="space-y-2">
                {result.landmineHypotheses.map((hypothesis, idx) => {
                  const sevKey = idx === 0 ? 'high' : idx === 1 ? 'medium' : 'low';
                  const sev = SEVERITY_STYLE[sevKey];
                  return (
                    <div key={idx} className="flex items-start gap-2.5 text-[13px]">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${sev.cls}`}>
                        {sev.label}
                      </span>
                      <span className="text-[#1a1a1a] leading-relaxed">{hypothesis}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="es-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-bold text-[#1a1a1a]">
                  仲介への確認質問テンプレート
                </h2>
                <span className="text-[12px] text-[#4d4d4d]">地雷仮説から自動生成</span>
              </div>

              <div className="rounded-lg bg-[#f2f2f2] border border-[#949494] p-3 text-[13px] text-[#1a1a1a] leading-relaxed">
                {brokerMessageText}
              </div>

              <button
                type="button"
                onClick={() => void handleCopyQuestions()}
                className="w-full min-h-[44px] rounded-lg bg-[#5109ad] hover:bg-[#3f0787] text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>
                  {copied
                    ? '質問文をコピーしました'
                    : `仲介質問文をコピー（${Math.min(3, result.brokerQuestions.length)}項目）`}
                </span>
              </button>

              <button
                type="button"
                onClick={handleAddToDecisions}
                className="w-full min-h-[44px] rounded-lg border border-[#5109ad] bg-white hover:bg-[#f1eafa] text-[#5109ad] text-[14px] font-bold cursor-pointer"
              >
                {addedShortlist
                  ? '★ 比較・決裁ボードへ追加しました'
                  : '★ この物件を比較・決裁ボードへ追加'}
              </button>
            </section>

            <ExternalAiConsultPanel
              context={buildExternalAiContextFromSecondOpinion(result, activeProfile)}
              accent="owner"
            />
          </div>
        </div>
      )}
    </div>
  );
}
