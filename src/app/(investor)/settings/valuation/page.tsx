'use client';

import { useEffect, useState } from 'react';
import { Calculator, Cpu, RefreshCw, ShieldCheck } from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import OwnerOnlyGuard from '@/components/investor/OwnerOnlyGuard';
import { withBlockingLoad } from '@/lib/api/loadingTracker';

interface ValuationModelConfig {
  dcf: {
    holding_years: number;
    discount_illiquidity_spread_pct: number;
    selling_cost_ratio: number;
    rentable_ratio_dev: number;
    struct_rent_factor: Record<string, number>;
    struct_cap_spread_pct: Record<string, number>;
    struct_age_decay: Record<string, [number, number]>;
    policy: string[];
  };
  ml: {
    algos: string[];
    stages: string[];
    cv_strategy: string;
    decision_quantile: string;
    portal_count: number;
    ensemble_weights: Record<string, Record<string, number>>;
  };
}

const DEFAULT_VALUATION_MODEL_CONFIG: ValuationModelConfig = {
  dcf: {
    holding_years: 10,
    discount_illiquidity_spread_pct: 0.4,
    selling_cost_ratio: 0.035,
    rentable_ratio_dev: 0.82,
    struct_rent_factor: { SRC: 1.07, RC: 1.05, S: 1.01, LS: 0.99, W: 0.95 },
    struct_cap_spread_pct: { SRC: -0.1, RC: 0.0, S: 0.3, LS: 0.45, W: 0.7 },
    struct_age_decay: {
      SRC: [0.007, 0.66],
      RC: [0.0075, 0.65],
      S: [0.009, 0.6],
      LS: [0.0095, 0.58],
      W: [0.011, 0.54],
    },
    policy: [
      'ターゲットリーク完全遮断: 売出価格・掲載表面利回りは DCF 理論価格の入力から除外',
      '100% 決定論的算定: 周辺賃料マスタ・地価・ハザード・構造係数のみで算出（LLM 不使用）',
    ],
  },
  ml: {
    algos: ['LightGBM', 'XGBoost', 'CatBoost', 'RandomForest'],
    stages: ['first (特徴量一次予測)', 'second (スタッキング補正)'],
    cv_strategy: 'GroupKFold（同一マンション/近接グループリーク防止）',
    decision_quantile: 'P10（下限予測値によるリスク調整後お宝判定）',
    portal_count: 30,
    ensemble_weights: {
      mansion: { lgb: 0.35, xgb: 0.35, cat: 0.15, rf: 0.15 },
      kodate: { lgb: 0.35, xgb: 0.45, cat: 0.1, rf: 0.1 },
      apartment: { lgb: 0.35, xgb: 0.45, cat: 0.1, rf: 0.1 },
      tochi: { lgb: 0.3, xgb: 0.25, cat: 0.25, rf: 0.2 },
    },
  },
};

const CATEGORY_LABELS: Record<string, string> = {
  mansion: '中古マンション',
  kodate: '戸建',
  apartment: '一棟アパート・マンション',
  tochi: '土地',
};

const STRUCT_LABELS: Record<string, string> = {
  SRC: 'SRC（鉄骨鉄筋コンクリート）',
  RC: 'RC（鉄筋コンクリート）',
  S: 'S（重量鉄骨）',
  LS: 'LS（軽量鉄骨）',
  W: 'W（木造）',
};

export default function ValuationModelSettingsPage() {
  const { isOwner } = useInvestorApp();
  const [config, setConfig] = useState<ValuationModelConfig>(DEFAULT_VALUATION_MODEL_CONFIG);
  const [source, setSource] = useState<'live' | 'default'>('default');
  const [loading, setLoading] = useState(false);

  const loadConfig = async () => {
    setLoading(true);
    try {
      await withBlockingLoad('査定・DCF・MLモデル設定を読み込み中...', async () => {
        const res = await fetch('/api/backend/viewer/valuation-model-config', {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = (await res.json()) as Partial<ValuationModelConfig>;
          if (data.dcf && data.ml) {
            setConfig(data as ValuationModelConfig);
            setSource('live');
            return;
          }
        }
        setSource('default');
      });
    } catch {
      setSource('default');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOwner) {
      void loadConfig();
    }
  }, [isOwner]);

  if (!isOwner) {
    return <OwnerOnlyGuard featureName="査定・DCF・ML 計算モデル設定" />;
  }

  return (
    <div className="space-y-4">
      <header className="es-card px-4 lg:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-[20px] lg:text-[22px] font-bold text-[#1a1a1a] leading-tight">
              査定・DCF・ML 計算モデル設定
            </h1>
            <span className="px-2 py-0.5 rounded bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] text-[11px] font-bold">
              OWNER 専用
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                source === 'live'
                  ? 'bg-[#e6f5ec] border-[#1d8b56] text-[#115a36]'
                  : 'bg-[#f0f9ff] border-[#0066be] text-[#00428c]'
              }`}
            >
              {source === 'live' ? 'live モデルAPI同期済' : '標準定数表示'}
            </span>
          </div>
          <p className="text-[13px] text-[#4d4d4d] mt-1">
            10年保有DCF理論価格・積算評価・4モデルアンサンブルML査定（P10下限予測）の計算前提と採用パラメータを確認できます。
          </p>
        </div>

        <button
          type="button"
          onClick={loadConfig}
          disabled={loading}
          className="min-h-[44px] px-4 rounded-lg bg-white hover:bg-[#f2f2f2] border border-[#4d4d4d] text-[13px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>最新前提を再取得</span>
        </button>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {/* Section 1: DCF Valuation Assumptions */}
        <section className="es-card p-4 lg:p-5 space-y-4 border-[#0066be]">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#00428c]" aria-hidden="true" />
            <h2 className="text-[16px] font-bold text-[#1a1a1a]">
              1. 10年保有 DCF 理論価格モデル前提
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <div className="text-[11px] font-bold text-[#4d4d4d]">保有期間</div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {config.dcf.holding_years}年
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <div className="text-[11px] font-bold text-[#4d4d4d]">非流動性スプレッド</div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                +{config.dcf.discount_illiquidity_spread_pct.toFixed(2)}%
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <div className="text-[11px] font-bold text-[#4d4d4d]">売却諸費用率</div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {(config.dcf.selling_cost_ratio * 100).toFixed(1)}%
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <div className="text-[11px] font-bold text-[#4d4d4d]">開発レンタブル比</div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {Math.round(config.dcf.rentable_ratio_dev * 100)}%
              </div>
            </div>
          </div>

          {/* Structure Parameters Table */}
          <div className="space-y-2">
            <h3 className="text-[13px] font-bold text-[#1a1a1a]">構造別補正係数・キャップレート</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-[12px] border-collapse es-numeric">
                <thead>
                  <tr className="border-b-2 border-[#7f7f7f] text-left text-[#4d4d4d]">
                    <th className="py-2 pr-2">構造</th>
                    <th className="py-2 px-2">賃料補正</th>
                    <th className="py-2 px-2">Cap スプレッド</th>
                    <th className="py-2 pl-2">年劣化 / 下限</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(STRUCT_LABELS).map((code) => {
                    const decay = config.dcf.struct_age_decay[code];
                    const spread = config.dcf.struct_cap_spread_pct[code] ?? 0;
                    return (
                      <tr key={code} className="border-b border-[#d4d4d4]">
                        <td className="py-2 pr-2 font-bold text-[#1a1a1a]">{STRUCT_LABELS[code]}</td>
                        <td className="py-2 px-2 font-bold">
                          ×{(config.dcf.struct_rent_factor[code] ?? 1).toFixed(2)}
                        </td>
                        <td className="py-2 px-2 font-bold">
                          {spread >= 0 ? `+${spread.toFixed(2)}%` : `${spread.toFixed(2)}%`}
                        </td>
                        <td className="py-2 pl-2 text-[#4d4d4d]">
                          {decay ? `${(decay[0] * 100).toFixed(2)}%/年 (下限 ${Math.round(decay[1] * 100)}%)` : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg bg-[#f0f9ff] border border-[#0066be] p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#00428c]">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>DCF 計算ポリシー</span>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[12px] text-[#1a1a1a]">
              {config.dcf.policy.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Section 2: ML Ensemble & P10 Decision Model */}
        <section className="es-card p-4 lg:p-5 space-y-4 border-[#6f23d0]">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-[#5109ad]" aria-hidden="true" />
            <h2 className="text-[16px] font-bold text-[#1a1a1a]">
              2. 機械学習（ML）アンサンブル構成 ＆ P10判定
            </h2>
          </div>

          <dl className="grid grid-cols-1 gap-2 text-[12px]">
            <div className="p-3 rounded-lg bg-[#f1eafa] border border-[#6f23d0]">
              <dt className="font-bold text-[#5109ad]">お宝判定の基準分位点</dt>
              <dd className="text-[13px] font-bold text-[#1a1a1a] mt-0.5">
                {config.ml.decision_quantile}
              </dd>
            </div>
            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <dt className="font-bold text-[#4d4d4d]">交差検証・リーク防止</dt>
              <dd className="text-[13px] font-bold text-[#1a1a1a] mt-0.5">
                {config.ml.cv_strategy}
              </dd>
            </div>
            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <dt className="font-bold text-[#4d4d4d]">学習パイプライン / 対象ソース</dt>
              <dd className="text-[13px] font-bold text-[#1a1a1a] mt-0.5 es-numeric">
                2段階スタッキング（{config.ml.stages.join(' → ')}） / 全{config.ml.portal_count}社ポータル
              </dd>
            </div>
          </dl>

          <div className="space-y-2.5">
            <h3 className="text-[13px] font-bold text-[#1a1a1a]">種別ごとの 4モデル アンサンブル重み</h3>
            <div className="space-y-2.5">
              {Object.entries(config.ml.ensemble_weights).map(([cat, weights]) => {
                const lgb = Math.round((weights.lgb ?? 0) * 100);
                const xgb = Math.round((weights.xgb ?? 0) * 100);
                const catb = Math.round((weights.cat ?? 0) * 100);
                const rf = Math.round((weights.rf ?? 0) * 100);
                return (
                  <div
                    key={cat}
                    className="p-3 rounded-lg bg-white border border-[#949494] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-bold text-[#1a1a1a]">
                        {CATEGORY_LABELS[cat] ?? cat}
                      </span>
                      <span className="text-[#4d4d4d] font-bold es-numeric">
                        LGB {lgb}% / XGB {xgb}% / Cat {catb}% / RF {rf}%
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-full overflow-hidden flex border border-[#7f7f7f]">
                      <div style={{ width: `${lgb}%` }} className="bg-[#00428c]" title={`LightGBM ${lgb}%`} />
                      <div style={{ width: `${xgb}%` }} className="bg-[#5109ad]" title={`XGBoost ${xgb}%`} />
                      <div style={{ width: `${catb}%` }} className="bg-[#1d8b56]" title={`CatBoost ${catb}%`} />
                      <div style={{ width: `${rf}%` }} className="bg-[#927200]" title={`RandomForest ${rf}%`} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
