export type PropertyTypeCode =
  | 'mansion'
  | 'kodate'
  | 'tochi'
  | 'invest_kodate'
  | 'invest_apartment'
  | 'invest_building';

export type CompanyCode =
  | 'sumifu'
  | 'mitsui'
  | 'tokyu'
  | 'nomura'
  | 'kenbiya'
  | 'homes'
  | 'athome'
  | 'misawa'
  | 'smtrc'
  | 'daiwa'
  | 'daikyo'
  | 'sekisui'
  | 'mizuho'
  | 'reguide'
  | 'afr'
  | 'heim'
  | 'keikyu'
  | 'keio'
  | 'keisei'
  | 'odakyu'
  | 'rearie'
  | 'seibu'
  | 'sotetsu'
  | 'sumai1'
  | 'sumirin'
  | 'totate'
  | 'mid_brokers'
  | 'other';

export type PlotShapeType = 'regular' | 'irregular' | 'flagpole' | 'unknown';

export interface RouteAccess {
  railway: string;
  station: string;
  walkMinute: number | null;
  busStation?: string;
  busWalkMinute?: number | null;
}

export interface MunicipalPotentialData {
  prefecture: string;
  city: string;
  populationGrowthRate: number;
  averageIncome: number; // 千円
  totalPopulation: number | null;
  incomeGrowthRate: number | null;
  populationDensity: number | null; // 人/km2
}

export interface StationPotentialData {
  stationName: string;
  railwayLine: string;
  passengerVolume: number; // 人/日
}

export interface PropertyEvaluationData {
  firstStagePredictedPrice: number | null; // 万円
  firstStageP10Price: number | null; // 万円
  predictionUncertaintyRatio: number | null;
  isFirstStagePassed: boolean;
  secondStagePredictedPrice: number | null; // 万円
  interiorScore: number | null; // 1.0 - 5.0
  layoutScore: number | null; // 1.0 - 5.0
  maintenanceScore: number | null; // 1.0 - 5.0
  maintenanceComment: string;
  investmentScore: number | null; // 0 - 100
  cashflowScore: number | null; // 0 - 100
  financeScore: number | null; // 0 - 100
  totalInvestmentScore: number | null; // 0 - 100
  monthlyLandRent: number | null; // 円
  landRentLiability: number | null; // 万円
  estimatedSekisanPrice: number | null; // 万円
  sekisanRatio: number | null; // %
  netOperatingIncome: number | null; // 万円/年 (NOI)
  debtService: number | null; // 万円/年 (ADS)
  cashFlow: number | null; // 万円/年
  dscr: number | null;
  cocReturn: number | null; // %
  expectedGrossYield: number | null; // %
  expectedNetYield: number | null; // %
  estimatedAnnualRent: number | null; // 円/年
  dcfTheoreticalPrice: number | null; // 万円
  plotShapeType: PlotShapeType;
  plotShapeDescription: string;
  shadowAreaRatio: number | null; // 0.0 - 1.0
  frontageLengthEst: number | null; // m
}

export interface PropertyRecord {
  id: string;
  propertyId: number;
  company: CompanyCode;
  propertyType: PropertyTypeCode;
  propertyName: string;
  pageUrl: string;
  price: number; // 万円
  priceStr: string;
  address: string;
  prefecture: string;
  city: string;
  traffic: string;
  routes: RouteAccess[];
  senyuMenseki: number | null; // m2 (mansion)
  tochiMenseki: number | null; // m2 (kodate/tochi/invest)
  tatemonoMenseki: number | null; // m2 (kodate/invest)
  madori: string;
  kouzou: string;
  kaisu: string;
  chikunengetsu: string | null; // YYYY-MM
  chikunengetsuStr: string;
  kanrihi: number | null; // 円/月
  syuzenTsumitate: number | null; // 円/月
  chidai: number | null; // 円/月
  grossYield: number | null; // % (掲載利回り)
  annualRent: number | null; // 円/年 (掲載想定)
  currentStatus: string;
  inputDate: string; // YYYY-MM-DD
  updateDateTime: string; // ISO
  evaluation: PropertyEvaluationData;
  municipalPotential?: MunicipalPotentialData;
  stationPotential?: StationPotentialData;
}

export interface UserSession {
  uid: string;
  email: string;
  name: string;
  role: 'admin' | 'viewer';
  authMode: 'firebase_session';
  provider?: 'google' | 'line' | 'apple' | 'unknown';
  authenticatedAt: string;
}

export interface AllowlistEntry {
  email: string;
  role: 'admin' | 'viewer';
  note: string;
  addedAt: string;
  addedBy: string;
}

export interface PropertiesApiMeta {
  dataSource: 'realestate_api' | 'schema_preview';
  upstreamConfigured: boolean;
  upstreamError?: string;
  totalCount: number;
  lastSyncedAt: string;
}

export interface PropertiesApiResponse {
  items: PropertyRecord[];
  meta: PropertiesApiMeta;
}

export const COMPANY_LABELS: Record<CompanyCode, string> = {
  sumifu: '住友不動産販売',
  mitsui: '三井のリハウス',
  tokyu: '東急リバブル',
  nomura: '野村の仲介＋',
  kenbiya: '健美家',
  homes: "LIFULL HOME'S",
  athome: 'アットホーム',
  misawa: 'ミサワホーム',
  smtrc: '三井住友トラスト',
  daiwa: '大和ハウス',
  daikyo: '大京穴吹不動産',
  sekisui: '積水ハウス',
  mizuho: 'みずほ不動産販売',
  reguide: 'リガイド',
  afr: '朝日不動産',
  heim: 'セキスイハイム',
  keikyu: '京急不動産',
  keio: '京王不動産',
  keisei: '京成不動産',
  odakyu: '小田急不動産',
  rearie: 'リアリエ',
  seibu: '西武不動産',
  sotetsu: '相鉄不動産',
  sumai1: '住まい1',
  sumirin: '住友林業ホームサービス',
  totate: 'トータテ',
  mid_brokers: '中堅仲介',
  other: 'その他',
};

export const PROPERTY_TYPE_LABELS: Record<PropertyTypeCode, string> = {
  mansion: '区分マンション',
  kodate: '戸建',
  tochi: '土地',
  invest_kodate: '投資用戸建',
  invest_apartment: '一棟アパート・収益物件',
  invest_building: '一棟ビル・マンション',
};

export const PLOT_SHAPE_LABELS: Record<PlotShapeType, string> = {
  regular: '整形地',
  irregular: '不整形地',
  flagpole: '旗竿地',
  unknown: '判定不能',
};
