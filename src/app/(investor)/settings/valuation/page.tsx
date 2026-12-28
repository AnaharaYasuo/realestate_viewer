'use client';

import { useEffect, useState } from 'react';
import { Calculator, Cpu, Database, Eye, RefreshCw, ShieldCheck } from 'lucide-react';
import ConceptHint from '@/components/investor/ConceptHint';
import { useInvestorApp } from '@/components/investor/InvestorProvider';
import OwnerOnlyGuard from '@/components/investor/OwnerOnlyGuard';
import ReferenceMasterDetailDrawer from '@/components/investor/ReferenceMasterDetailDrawer';

interface ReferenceMasterItem {
  key: string;
  label: string;
  category: string;
  table: string;
  record_count: number | null;
  last_synced_at: string | null;
  schedule: string;
  usage: string;
}

interface ValuationModelConfig {
  dcf: {
    holding_years: number;
    discount_illiquidity_spread_pct: number;
    selling_cost_ratio: number;
    rentable_ratio_dev: number;
    struct_rent_factor: Record<string, number>;
    struct_cap_spread_pct: Record<string, number>;
    struct_age_decay: Record<string, [number, number]>;
    demolition_unit_cost_man?: Record<string, number>;
    min_demolition_cost_man?: number;
    physical_floor_haircut?: number;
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
  reference_masters?: ReferenceMasterItem[];
}

const DEFAULT_REFERENCE_MASTERS: ReferenceMasterItem[] = [
  {
    key: 'rent_market_potential',
    label: '周辺賃料相場マスタ',
    category: '賃料・収益',
    table: 'rent_market_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '自社DB集計: 日次 / 外部メッシュ: 週次',
    usage: '市区町村・構造・広さ別の想定賃料単価を参照し、DCF理論価格の年間収入と期待利回りを算出します。',
  },
  {
    key: 'cap_rate_benchmark_potential',
    label: '期待利回りベンチマーク',
    category: '賃料・収益',
    table: 'cap_rate_benchmark_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '日次同期',
    usage: 'エリア別の基準キャップレート（還元利回り）を供給し、DCFの割引率・出口還元率の基準にします。',
  },
  {
    key: 'land_price_potential',
    label: '市区町村 地価公示・基準地価',
    category: '地価・積算',
    table: 'land_price_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '月次（公表期 14日TTL）',
    usage: '国交省 L01/L02 の市区町村平均地価・前年比上昇率を参照し、積算価格やエリア成長性を評価します。',
  },
  {
    key: 'land_price_point_potential',
    label: '全国標準地 地価ポイント（座標）',
    category: '地価・積算',
    table: 'land_price_point_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '月次（約4.7万標準地）',
    usage: '物件座標から最寄りの標準地を検索し、町丁目レベルのミクロ地価単価を精密に算出します。',
  },
  {
    key: 'hazard_map_potential',
    label: '洪水・土砂災害ハザードマップ',
    category: 'ハザード・規制',
    table: 'hazard_map_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '月次（TTL 30日）',
    usage: '国土数値情報 A31/A33 の浸水深・土砂警戒レベルを参照し、担保価値の割引やリスク警告へ反映します。',
  },
  {
    key: 'urban_planning_zone_potential',
    label: '用途地域・建ぺい/容積率規制',
    category: 'ハザード・規制',
    table: 'urban_planning_zone_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '月次（TTL 30日）',
    usage: '用途地域ごとの上限建ぺい率・容積率を参照し、建て替えボリュームや容積余力を査定します。',
  },
  {
    key: 'station_potential',
    label: '駅別 1日乗降客数（S12）',
    category: '立地・人口',
    table: 'station_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '月次（TTL 30日）',
    usage: '最寄り駅の乗降客数から賃貸需要の強さ・出口の流動性を数値化します。',
  },
  {
    key: 'municipal_potential',
    label: '自治体 人口・世帯・所得（e-Stat）',
    category: '立地・人口',
    table: 'municipal_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '月次（TTL 30日）',
    usage: '人口増減率・平均課税所得・人口密度を参照し、長期的な賃貸需要を予測します。',
  },
  {
    key: 'future_population_potential',
    label: '将来推計人口（社人研 2035年）',
    category: '立地・人口',
    table: 'municipal_future_potential',
    record_count: null,
    last_synced_at: null,
    schedule: '四半期（TTL 90日）',
    usage: '10年後の人口維持率を織り込み、出口売却時の空室・価格下落リスクを評価します。',
  },
  {
    key: 'macro_economic_index',
    label: 'マクロ経済・金利指標',
    category: 'マクロ・建物',
    table: 'macro_economic_index',
    record_count: null,
    last_synced_at: null,
    schedule: '日次チェック・月次更新',
    usage: 'REPI不動産価格指数・10年国債利回り・建設物価指数を参照し、相場局面の変化を反映します。',
  },
  {
    key: 'building_master',
    label: 'マンション建物マスタ',
    category: 'マクロ・建物',
    table: 'building_master',
    record_count: null,
    last_synced_at: null,
    schedule: '日次更新',
    usage: '同一マンションの過去売出・階数・総戸数情報を集約し、区分マンションの査定精度を高めます。',
  },
];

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
    demolition_unit_cost_man: { SRC: 3.5, RC: 3.0, S: 2.2, LS: 1.8, W: 1.5 },
    min_demolition_cost_man: 80,
    physical_floor_haircut: 0.85,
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
  reference_masters: DEFAULT_REFERENCE_MASTERS,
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

function formatSyncDate(iso: string | null): string {
  if (!iso) return '同期状況未取得';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ValuationModelSettingsPage() {
  const { isOwner } = useInvestorApp();
  const [config, setConfig] = useState<ValuationModelConfig>(DEFAULT_VALUATION_MODEL_CONFIG);
  const [source, setSource] = useState<'live' | 'default'>('default');
  const [loading, setLoading] = useState(false);
  const [selectedMaster, setSelectedMaster] = useState<ReferenceMasterItem | null>(null);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/backend/viewer/valuation-model-config', {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as Partial<ValuationModelConfig>;
        if (data.dcf && data.ml) {
          setConfig({
            dcf: data.dcf,
            ml: data.ml,
            reference_masters:
              data.reference_masters && data.reference_masters.length > 0
                ? data.reference_masters
                : DEFAULT_REFERENCE_MASTERS,
          });
          setSource('live');
          return;
        }
      }
      setSource('default');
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

  const masters = config.reference_masters ?? DEFAULT_REFERENCE_MASTERS;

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
            各専門項目の「? 解説」をクリックすると概念と査定への影響を確認できます。下部では保有している参照マスタ（周辺賃料・地価・ハザード等）の件数も確認できます。
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadConfig()}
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
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-[#00428c]" aria-hidden="true" />
              <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                1. 10年保有 DCF 理論価格モデル前提
              </h2>
            </div>
            <ConceptHint
              term="DCF（ディスカウント・キャッシュフロー）法"
              summary="将来10年間に得られる純賃料収入（NOI）と10年後の売却予想額を、リスクに応じた割引率で現在価値に割り戻して「本来いくらなら買う価値があるか（理論価格）」を算出する評価手法です。"
              impact="売出価格に左右されず、収益力ベースで割安・割高を客観判定できます。"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-[#4d4d4d]">保有期間</span>
                <ConceptHint
                  compact
                  term="保有期間"
                  summary="購入してから賃貸運用を続け、出口（売却）を想定する年数です。10年間の賃料下落や空室を織り込んだうえで10年目の売却価格を見積もります。"
                  impact="期間中の収益と出口価値のバランスを決める基本前提です。"
                />
              </div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {config.dcf.holding_years}年
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-[#4d4d4d]">非流動性スプレッド</span>
                <ConceptHint
                  compact
                  term="非流動性スプレッド"
                  summary="不動産は株のように数秒で現金化できず売却に数ヶ月かかるため、その「売りにくさのリスク」を割引率に上乗せする安全マージンです。"
                  impact="値が大きいほど割引率が上がり、DCF理論価格は保守的（低め）になります。"
                />
              </div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                +{config.dcf.discount_illiquidity_spread_pct.toFixed(2)}%
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-[#4d4d4d]">売却諸費用率</span>
                <ConceptHint
                  compact
                  term="売却諸費用率"
                  summary="10年後の出口売却時に発生する仲介手数料（売買価格×3%＋6万円）や印紙税などのコストを、売却想定額から差し引く割合です。"
                  impact="手取り売却額を現実的に見積もり、理論価格の過大評価を防ぎます。"
                />
              </div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {(config.dcf.selling_cost_ratio * 100).toFixed(1)}%
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-[#4d4d4d]">開発レンタブル比</span>
                <ConceptHint
                  compact
                  term="開発レンタブル比"
                  summary="建物の延床面積のうち、共用廊下・階段・エントランスなどを除いて「実際に賃料を生む専有面積」が占める割合です。"
                  impact="土地から新築アパートを建てた場合の想定収益（最有効使用価値）を算出するときに掛けます。"
                />
              </div>
              <div className="text-[20px] font-bold text-[#1a1a1a] es-numeric mt-0.5">
                {Math.round(config.dcf.rentable_ratio_dev * 100)}%
              </div>
            </div>
          </div>

          {/* Structure Parameters Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-[13px] font-bold text-[#1a1a1a]">構造別補正係数・キャップレート</h3>
              <ConceptHint
                compact
                term="構造別補正（賃料・Capスプレッド・年劣化）"
                summary="同じ立地・広さでも SRC/RC は木造より防音性・耐久性が高いため、①賃料倍率（賃料補正）、②期待利回りの上乗せ幅（Capスプレッド）、③築年数による賃料下落率と底値（年劣化/下限）を構造ごとに変えています。"
                impact="木造は Cap スプレッド +0.70%・年劣化 1.10% と厳しめに評価され、構造リスクを価格へ反映します。"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12px] border-collapse es-numeric">
                <thead>
                  <tr className="border-b-2 border-[#7f7f7f] text-left text-[#4d4d4d]">
                    <th scope="col" className="py-2 pr-2">構造</th>
                    <th scope="col" className="py-2 px-2">賃料補正</th>
                    <th scope="col" className="py-2 px-2">Cap スプレッド</th>
                    <th scope="col" className="py-2 px-2">年劣化 / 下限</th>
                    <th scope="col" className="py-2 pl-2">解体単価 (万円/㎡)</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(STRUCT_LABELS).map((code) => {
                    const decay = config.dcf.struct_age_decay[code];
                    const spread = config.dcf.struct_cap_spread_pct[code] ?? 0;
                    const demoUnit =
                      config.dcf.demolition_unit_cost_man?.[code] ??
                      DEFAULT_VALUATION_MODEL_CONFIG.dcf.demolition_unit_cost_man?.[code];
                    return (
                      <tr key={code} className="border-b border-[#d4d4d4]">
                        <td className="py-2 pr-2 font-bold text-[#1a1a1a]">{STRUCT_LABELS[code]}</td>
                        <td className="py-2 px-2 font-bold">
                          ×{(config.dcf.struct_rent_factor[code] ?? 1).toFixed(2)}
                        </td>
                        <td className="py-2 px-2 font-bold">
                          {spread >= 0 ? `+${spread.toFixed(2)}%` : `${spread.toFixed(2)}%`}
                        </td>
                        <td className="py-2 px-2 text-[#4d4d4d]">
                          {decay
                            ? `${(decay[0] * 100).toFixed(2)}%/年 (下限 ${Math.round(decay[1] * 100)}%)`
                            : '-'}
                        </td>
                        <td className="py-2 pl-2 font-bold text-[#1a1a1a]">
                          {demoUnit != null ? `${demoUnit.toFixed(1)}万/㎡` : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="text-[11px] text-[#4d4d4d] mt-1.5 es-numeric">
                ※ 耐用年数超過時（区分マンション除く）は解体費（構造別単価×延床面積・下限{' '}
                {config.dcf.min_demolition_cost_man ?? 80}万円）を控除し、物理残存フロアは換金掛け目{' '}
                {Math.round((config.dcf.physical_floor_haircut ?? 0.85) * 100)}% を適用します。
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-[#f0f9ff] border border-[#0066be] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#00428c]">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>DCF 計算ポリシー</span>
              </div>
              <ConceptHint
                compact
                term="ターゲットリーク完全遮断"
                summary="査定の答えである「売出価格」や売出価格から計算された「掲載表面利回り」を、理論価格の入力に一切混ぜない原則です。"
                impact="売主の強気な値付けに引きずられず、純粋な周辺相場と収益力だけで割安度を判定できます。"
              />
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
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-[#5109ad]" aria-hidden="true" />
              <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                2. 機械学習（ML）アンサンブル構成 ＆ P10判定
              </h2>
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-2 text-[12px]">
            <div className="p-3 rounded-lg bg-[#f1eafa] border border-[#6f23d0] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <dt className="font-bold text-[#5109ad]">お宝判定の基準分位点</dt>
                <ConceptHint
                  compact
                  tone="owner"
                  term="P10（下限予測値）"
                  summary="AIが予測する適正価格のばらつき（分布）のうち、下位10%にあたる「かなり保守的な下限ライン」を基準にする考え方です。"
                  impact="平均値ではなく下限見積もり（P10）よりさらに安い物件だけをお宝扱いするため、高値掴みリスクを大幅に減らせます。"
                />
              </div>
              <dd className="text-[13px] font-bold text-[#1a1a1a]">
                {config.ml.decision_quantile}
              </dd>
            </div>

            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <dt className="font-bold text-[#4d4d4d]">交差検証・リーク防止</dt>
                <ConceptHint
                  compact
                  tone="owner"
                  term="GroupKFold（リーク防止）"
                  summary="同じマンションの別部屋や同じ町丁目の物件が「学習データ」と「テストデータ」に分かれてしまうカンニング現象を防ぐ検証手法です。"
                  impact="見知らぬエリア・初見の物件でも通用する、実戦ベースの予測精度を担保します。"
                />
              </div>
              <dd className="text-[13px] font-bold text-[#1a1a1a]">
                {config.ml.cv_strategy}
              </dd>
            </div>

            <div className="p-3 rounded-lg bg-[#f2f2f2] border border-[#949494] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <dt className="font-bold text-[#4d4d4d]">学習パイプライン / 対象ソース</dt>
                <ConceptHint
                  compact
                  tone="owner"
                  term="2段階スタッキング"
                  summary="1段階目で立地・面積・築年数などの数値スペックから基礎査定額を出し、2段階目で画像スコアや周辺相場とのズレを補正する二段構えの予測構造です。"
                  impact="数値だけでは見抜けない内装・外観の劣化や間取りの良し悪しを最終価格へ反映できます。"
                />
              </div>
              <dd className="text-[13px] font-bold text-[#1a1a1a] es-numeric">
                2段階スタッキング（{config.ml.stages.join(' → ')}） / 全{config.ml.portal_count}社ポータル
              </dd>
            </div>
          </dl>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-[13px] font-bold text-[#1a1a1a]">種別ごとの 4モデル アンサンブル重み</h3>
              <ConceptHint
                compact
                tone="owner"
                term="4モデル アンサンブル重み"
                summary="特徴の異なる4つのAIアルゴリズム（LightGBM・XGBoost・CatBoost・RandomForest）の予測値を加重平均する比率です。"
                impact="単一モデルのクセや外れ値によるブレを打ち消し、物件種別ごとに最も精度が高い組み合わせを採用しています。"
              />
            </div>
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

      {/* Section 3: Held External Reference Masters (Rent, Land Price, Hazard, etc.) */}
      <section className="es-card p-4 lg:p-5 space-y-4 border-[#4d4d4d]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-[#00428c]" aria-hidden="true" />
            <div>
              <h2 className="text-[16px] font-bold text-[#1a1a1a]">
                3. 保有参照マスタ・外部基礎データ（周辺賃料・地価・ハザード等）
              </h2>
              <p className="text-[12px] text-[#4d4d4d]">
                DCF 理論価格や ML 査定の裏付けとして Cloud SQL に保持・定期同期している公的データおよび市場マスタの一覧です。
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded bg-[#f0f9ff] border border-[#0066be] text-[#00428c] text-[11px] font-bold es-numeric">
            全 {masters.length} マスタ
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {masters.map((m) => (
            <article
              key={m.key}
              className="rounded-lg bg-[#f9fafb] border border-[#949494] p-3.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-block px-2 py-0.5 rounded bg-white border border-[#7f7f7f] text-[10px] font-bold text-[#4d4d4d] mb-1">
                    {m.category}
                  </span>
                  <h3 className="text-[13px] font-bold text-[#1a1a1a] leading-snug">{m.label}</h3>
                </div>
                <ConceptHint compact term={m.label} summary={m.usage} />
              </div>

              <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-[#d4d4d4]">
                <div>
                  <div className="text-[10px] text-[#666666] font-bold">保有レコード数</div>
                  <div className="text-[18px] font-bold text-[#1a1a1a] es-numeric">
                    {m.record_count !== null ? `${m.record_count.toLocaleString('ja-JP')} 件` : 'API接続時表示'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-[#666666] font-bold">更新周期 / 最終同期</div>
                  <div className="text-[11px] font-bold text-[#4d4d4d]">{m.schedule}</div>
                  {m.last_synced_at && (
                    <div className="text-[10px] text-[#666666] es-numeric">
                      {formatSyncDate(m.last_synced_at)}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="text-[10px] font-mono text-[#666666] truncate">table: {m.table}</div>
                <button
                  type="button"
                  onClick={() => setSelectedMaster(m)}
                  className="min-h-[44px] px-3 rounded-lg bg-white hover:bg-[#f0f9ff] border border-[#00428c] text-[#00428c] text-[12px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Eye className="w-4 h-4" aria-hidden="true" />
                  <span>詳細データを見る</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <ReferenceMasterDetailDrawer
        master={selectedMaster}
        onClose={() => setSelectedMaster(null)}
      />
    </div>
  );
}
