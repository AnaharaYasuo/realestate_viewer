export interface PrefectureRegionGroup {
  region: string;
  prefectures: readonly string[];
}

/**
 * All 47 Japanese prefectures ordered North-to-South (JIS X 0401 order)
 * grouped by geographic region for accessible, predictable area filtering.
 */
export const PREFECTURE_REGION_GROUPS: readonly PrefectureRegionGroup[] = [
  {
    region: '北海道・東北',
    prefectures: ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県'],
  },
  {
    region: '関東',
    prefectures: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県'],
  },
  {
    region: '甲信越・北陸',
    prefectures: ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県'],
  },
  {
    region: '東海',
    prefectures: ['岐阜県', '静岡県', '愛知県', '三重県'],
  },
  {
    region: '関西',
    prefectures: ['滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'],
  },
  {
    region: '中国・四国',
    prefectures: [
      '鳥取県',
      '島根県',
      '岡山県',
      '広島県',
      '山口県',
      '徳島県',
      '香川県',
      '愛媛県',
      '高知県',
    ],
  },
  {
    region: '九州・沖縄',
    prefectures: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'],
  },
] as const;

export const ALL_PREFECTURES: readonly string[] = PREFECTURE_REGION_GROUPS.flatMap(
  (g) => g.prefectures
);
