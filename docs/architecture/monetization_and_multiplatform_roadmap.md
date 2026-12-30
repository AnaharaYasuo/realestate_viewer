# EstateScope マネタイズ戦略ロードマップ ＆ マルチプラットフォーム設計書

> [!NOTE]
> 本資料は、**サラリーマン不動産投資家（一般ライト層 B2C・月額 500〜1,500 円帯）** をターゲットとした将来的な有料化・サブスク化戦略、段階的ロードマップ、および **Web（Next.js）＋ネイティブアプリ（React Native / Expo）併存** を見据えたあるべきプロダクトコード構成をまとめた設計指針です。
> ※ 機能セットは今後も足し引き・検証を続ける前提のため、無料／有料の機能区分けは現時点で固定せず、後から柔軟に出し分けできる器（アーキテクチャ）のみを定義します。

---

## 1. 戦略サマリー（結論）

| 項目 | 決定方針 | 理由・狙い |
| :--- | :--- | :--- |
| **メインターゲット** | サラリーマン不動産投資家（兼業大家・1〜3 戸目の検討層） | 実需（自宅購入）と異なり「購入＝卒業解約」が起きにくく、買い増し・相場監視で長期継続（高 LTV）が見込める |
| **想定エントリー価格** | 月額 **500〜1,500 円**（将来的な上位プラン拡張余地あり） | 1 件でも割安購入できれば何年分も元が取れるため、導入心理ハードルが極めて低い |
| **プラットフォーム戦略** | **Web（Next.js）先行で機能磨き込み ＆ PMF 検証 ➔ 後半で React Native (Expo) 追加・Web 併存** | 初期はストア審査・二重開発を避けて高速ピボットを優先。勝ち筋確定後にアプリ投入で通知コスト削減と習慣化を加速 |
| **フロント技術基盤** | 現行の **Next.js + React + TypeScript** を継続採用 | ドメインロジック・型・API 層を将来の React Native と 100% 共有でき、計算ズレと二重保守を防止できる |

---

## 2. サラリーマン投資家 × Web 先行→アプリ併存の合理性

### 2.1 ターゲットの典型行動とデバイス役割
サラリーマン投資家の物件探索は、明確に **2 つの利用シーン** に分かれます。

1. **平日スキマ時間（通勤・昼休み）＝ スマホで「スピード判断」**
   - 割安物件は買付スピード勝負。新着通知を見て **3 秒で一次判断**（価格・AI 推定価格との乖離・利回り・築年数）し、仲介へ即アクションしたい。
2. **夜・週末 ＝ PC（Web）で「じっくり精査」**
   - 高密度な比較テーブル、DCF / 税引後キャッシュフロー試算、複数物件の横比較・メモ整理を行う。

そのため、**最終的にネイティブアプリを作っても Web を残す構成**がプロダクト価値を最大化します。

### 2.2 課金チャネル比較（Web vs アプリ内課金）

| 観点 | Web 課金（Stripe 等） | ネイティブ課金（App Store / Google Play IAP） |
| :--- | :--- | :--- |
| **決済手数料** | **約 3.6%**（高利益率） | **15%〜30%** |
| **確定申告・経費計上** | **インボイス対応領収書 / 請求書 PDF を自動発行可能**（兼業投資家に好相性） | ストア領収書のみで法人・経費処理がやや煩雑 |
| **ライト層の決済 CVR** | クレカ入力の手間あり（Apple Pay / Google Pay on Web で緩和可） | **Face ID / Touch ID ワンタップで CVR が高い** |
| **リリース・価格改定速度** | **審査なし・即時反映**（ピボットに最適） | 審査あり（外部データ集約・WebView 認定のリスク） |
| **プッシュ通知コスト** | 初期は LINE / メール等で代替可能（※ 規模拡大時に LINE 通数課金増） | **APNs / FCM により大量配信でもほぼ無料** |

> [!TIP]
> **通知コストの分岐点がアプリ化の経済的トリガーになります。**
> 初期は Web 主軸でプロダクト価値と需要を固め、会員数とリアルタイム速報数が増えて外部通知コストや習慣化がボトルネックになり始めたタイミングでネイティブアプリ（FCM / APNs）へ展開すると、収益構造が最も綺麗に噛み合います。

---

## 3. 段階的プロダクトロードマップ

```mermaid
flowchart LR
    P0["Phase 0: 機能磨き込み・基盤整理\nWeb UI/UX改善 / アカウント有無の永続化分離"] --> P1["Phase 1: Web 有料化・PMF検証期\n課金導入 / 速報通知 / プラン検証"]
    P1 --> G1{"アプリ化 Go サイン?\n継続率安定 / 通知・モバイル需要増"}
    G1 -- "未達: 高速ピボット" --> P1
    G1 -- "達成" --> P2["Phase 2: 共通基盤切り出し\nモノレポ化 / Entitlement抽象化"]
    P2 --> P3["Phase 3: アプリ展開・Web併存期\nExpo RN + RevenueCat + Push通知"]
```

### Phase 0: 機能磨き込み ＆ マルチデバイス土台づくり（現在地）
- **目的**: 機能の足し引きを高速に回しつつ、将来 Web（PC/スマホ）とアプリを跨いでも破綻しないコード境界・アカウント設計を整える。
- **重点テーマ**:
  - サラリーマン投資家に刺さるコア体験（物件評価・比較・スマホ閲覧）の試行錯誤
  - **アカウント有無（ゲスト vs ログイン済み）によるデータ永続化モデル** の整理（詳細は第 4 章）
  - 共有予定ロジック（`src/types/`, `src/lib/domain/`, `src/lib/formatters.ts` 等）の純粋 TypeScript 維持

### Phase 1: Web サブスク立ち上げ ＆ PMF 検証期（機能が固まってから着手）
- **目的**: 固まったコア機能をもとに、無料／有料の切り分けや価格帯（月額 500〜1,500 円帯）を Web 上で高速に検証する。
- **構成**: 現行 `realestate_viewer`（Next.js）＋ Web 決済（Stripe 等）＋ 速報通知（LINE / メール等）＋ PWA。
- **ポイント**: 無料／有料の機能境界は固定実装せず、バックエンドの権限フラグ（Entitlement）経由で後から自由に足し引きできる構造にする。

### Phase 2: アプリ化 Go サイン判定 ＆ 共通コア整備
以下のいずれかが顕在化したタイミングでネイティブアプリ化へ移行します。

- **定量的目安**:
  - Web で無料→有料の転換パターンと月次継続率（翌月残存率）が安定してきた
  - 決済画面（カード入力）での離脱がボトルネックになってきた
  - リアルタイム速報の外部通知コスト（LINE 通数課金等）が収益を圧迫し始めた
- **定性的目安**:
  - ユーザーから「プッシュ通知で即気づきたい」「ホーム画面からアプリで毎日巡回したい」という要望が複数発生
- **このフェーズで行う技術準備**:
  - `realestate_viewer` のドメインロジック・型・API クライアントを `packages/shared` へ切り出し

### Phase 3: ネイティブアプリ（React Native / Expo）投入 ＆ Web 併存期
- **目的**: 楽待・健美家と並ぶ「毎日の巡回アプリ」ポジションを獲得し、獲得チャネル（ストア検索）と継続率を引き上げる。
- **構成**:
  - **Web (`apps/web`)**: PC での深掘り分析・比較・Web 決済（領収書発行）の主軸として継続。
  - **Mobile (`apps/mobile`)**: React Native（Expo）でスマホ特化 UI（速報フィード、ワンタップお気に入り、APNs / FCM 即時プッシュ通知）を提供。
  - **課金同期**: **RevenueCat** 等を介し、Web 課金（Stripe）・App Store・Google Play の契約状態を単一のユーザー権限（Entitlement）に統合。
  - **認証要件**: iOS ストア審査要件に合わせ、Google ログインと並列で **Sign in with Apple** を追加。

---

## 4. アカウント有無によるデータ永続化モデル（`localStorage` vs バックエンド DB）

現在 [`src/lib/api/client.ts`](../../src/lib/api/client.ts) では、検索条件（`profiles`）・トリアージ（`triage`）・メモ（`notes`）・AI ブリーフ（`briefs`）が `localStorage` に保存されており、`PHASE1_BACKEND_ENABLED` フラグ配下にバックエンド API（`/viewer/triage`, `/viewer/notes`, `/viewer/briefs`）への同期準備が入っている状態です。

これを将来に向けて **「アカウントの有無で保存先と振る舞いを明確に分ける設計」** に整理します。

| ユーザー状態 | 保存先（正本） | デバイス間同期 | 役割・UX 上の狙い |
| :--- | :--- | :--- | :--- |
| **未ログイン（ゲスト / アカウントなし）** | 端末ローカル（Web: `localStorage` / 将来 Mobile: `AsyncStorage`） | なし（ブラウザ・端末を変えると引き継がれない） | **登録なしで即お試しできる体験** を維持し、初回離脱を防ぐ |
| **ログイン済み（アカウントあり）** | **バックエンド DB（Cloud SQL・ユーザー ID 紐付け）** ※ローカルはキャッシュ扱い | **あり（PC Web ⇄ スマホ Web ⇄ 将来 RN アプリ）** | 自宅 PC で保存した条件・トリアージ・メモを通勤中のスマホからそのまま参照・更新できる。将来の速報通知の配信条件にも直結 |
| **ゲスト ➔ 初回ログイン移行時** | ローカルデータをバックエンド DB へ初回マージ（任意インポート） | 移行完了後に DB を正本化 | お試し中に登録した検索条件やメモをログイン時に失わないようにする |

> [!NOTE]
> `client.ts` のストレージアクセスを **`StorageAdapter` として抽象化** し、「未ログイン時はローカル保存」「ログイン時はバックエンド DB を正本（REST API 経由）」とリポジトリ層で切り替える設計にしておくと、将来の React Native アプリでもまったく同じルールで動作させられます。

---

## 5. あるべきプロダクトコード構成

### 5.1 現行 `realestate_viewer` の移植性監査結果
現行リポジトリのソースコードを検査した結果、**すでに将来のマルチプラットフォーム化に極めて適した分離ができています**。

| 対象パス | ブラウザ / Next.js 依存 | 将来共有可否 | 備考 |
| :--- | :--- | :--- | :--- |
| [`src/types/estatescope.ts`](../../src/types/estatescope.ts), [`src/types/realestate.ts`](../../src/types/realestate.ts) | **0 件** | そのまま共有可能 | 純粋な TypeScript 型定義 |
| [`src/lib/domain/financeCalc.ts`](../../src/lib/domain/financeCalc.ts), [`src/lib/domain/dcfFallback.ts`](../../src/lib/domain/dcfFallback.ts), [`src/lib/domain/anomalyGuard.ts`](../../src/lib/domain/anomalyGuard.ts), [`src/lib/domain/externalAiPrompt.ts`](../../src/lib/domain/externalAiPrompt.ts), [`src/lib/domain/prefectures.ts`](../../src/lib/domain/prefectures.ts) | **0 件** | そのまま共有可能 | 利回り・DCF・異常値ガード等のコア計算 |
| [`src/lib/formatters.ts`](../../src/lib/formatters.ts) | **0 件** | そのまま共有可能 | 価格・利回り・面積の表示整形 |
| [`src/lib/api/normalizer.ts`](../../src/lib/api/normalizer.ts), [`src/lib/api/loadingTracker.ts`](../../src/lib/api/loadingTracker.ts) | **0 件** | そのまま共有可能 | API レスポンス正規化・ロード状態管理 |
| [`src/lib/api/client.ts`](../../src/lib/api/client.ts) | **4 箇所のみ**（`window.localStorage`） | 軽微な抽象化で共有可能 | L308, L320, L329, L340 のストレージ参照と `baseUrl` / 認証ヘッダ注入を外出しすれば完全移植可能 |
| [`src/lib/auth-server.ts`](../../src/lib/auth-server.ts), `src/app/api/**` | Next.js Server 専用 | Web BFF 専用で残留 | Next.js 固有の Cookie 認証・BFF プロキシ層 |
| `src/components/**`, `src/app/**` | DOM / Tailwind 専用 | **共有しない（意図的分離）** | Web は PC 高密度 UI、Mobile は RN ネイティブ UI に最適化 |

### 5.2 ターゲット構成（Phase 2〜3 モノレポ ＆ バックエンド全体図）

```mermaid
flowchart TD
    subgraph Client["フロントエンド・モノレポ (realestate_viewer)"]
        WEB["apps/web\nNext.js 16 + Tailwind CSS\nPC分析テーブル / Web課金 / BFF"]
        MOB["apps/mobile (Phase 3)\nReact Native (Expo)\nスマホ速報カード / Push通知 / IAP"]
        SHARED["packages/shared\nTypeScript 共通コア\ntypes / domain / formatters / api-client / hooks"]
        WEB --> SHARED
        MOB --> SHARED
    end

    subgraph Backend["バックエンド・データ基盤 (realestate_crawler)"]
        API["REST API (OpenAPI 3.0 SSOT)\n物件フィード / AI査定 / ユーザー保存データ"]
        ENT["課金・権限管理 (Entitlements)\n将来プランの柔軟な機能出し分け"]
        NOTIF["通知ディスパッチャ\nLINE / Email / APNs・FCM"]
        DB[("Cloud SQL (MySQL)\n物件・ML査定・ユーザー・保存条件/メモ・権限")]
        API --> ENT
        API --> DB
        ENT --> DB
        NOTIF --> DB
    end

    STRIPE["Web決済 (Stripe等)\nPhase 1以降"] -->|Webhook| ENT
    RC["RevenueCat\nPhase 3以降 (IAP同期)"] -->|Webhook| ENT

    SHARED --> API
```

### 5.3 推奨ディレクトリ構成（モノレポ移行後）

```text
realestate_viewer/
├── apps/
│   ├── web/                     # 現行 Next.js アプリ（PC分析・Web決済・SEO/LP）
│   │   ├── src/app/             # App Router ページ ＆ Web BFF (src/app/api/)
│   │   ├── src/components/      # DOM / Tailwind / DADS v2.18.5 準拠 UI
│   │   └── src/adapters/        # Web 用 StorageAdapter (localStorage) / AuthAdapter
│   └── mobile/                  # Phase 3 で追加: Expo (React Native) アプリ
│       ├── app/                 # Expo Router 画面（速報フィード / 物件詳細 / 設定）
│       ├── components/          # RN ネイティブ UI（View / FlatList / Push 設定）
│       └── adapters/            # Mobile 用 StorageAdapter (SecureStore) / IAP
├── packages/
│   └── shared/                  # Web / Mobile で 100% 共有する純粋 TypeScript パッケージ
│       ├── types/               # estatescope.ts, realestate.ts, entitlement.ts
│       ├── domain/              # financeCalc.ts, dcfFallback.ts, anomalyGuard.ts 等
│       ├── formatters/          # formatters.ts
│       ├── api/                 # normalizer.ts, 抽象化された createApiClient()
│       └── hooks/               # 共通データ取得・フィルタリング・権限判定 Hooks
└── design_system/               # DADS v2.18.5 トークン（Web CSS / RN Theme 双方の源泉）
```

> [!IMPORTANT]
> **UI コンポーネントは無理に 1 コード共通化しない（Core 共通・UI 分離の原則）**
> React Native Web 等で UI まで統一しようとすると、PC の高密度比較テーブルやキーボード操作性が犠牲になりがちです。**「デザインシステムのトークン（色・余白・タイポグラフィ）と TypeScript コアロジックは共通化し、UI コンポーネント層は Web と Mobile でそれぞれの最適体験を書く」** のが最も保守性と UX が高い設計です。

---

## 6. 今から守るべき 5 つのアーキテクチャ設計ルール（手戻り防止チェックリスト）

Phase 0（機能開発・検証）の間から以下 5 点を守っておくことで、将来の有料化とアプリ化が最小コストで繋がります。

1. **「課金手段」と「利用権限（Entitlement）」を分離する**
   - 将来有料化するとき、フロントエンドが決済サービス（Stripe 等）の状態を直接判定せず、バックエンドが返す権限フラグ（Entitlement）だけを参照できるようにしておく（機能の足し引きをコード改修最小で切り替え可能にする）。
2. **`src/lib/domain/`・`src/types/`・`src/lib/formatters.ts` にブラウザ / Next.js 依存を絶対に混ぜない**
   - `window`, `document`, `localStorage`, `next/*` の import を禁止し、純粋な TypeScript として維持する。
3. **[`src/lib/api/client.ts`](../../src/lib/api/client.ts) のストレージ・認証・ベース URL を注入（DI）可能にする**
   - 現状の `window.localStorage` 直接参照（4 箇所）を `StorageAdapter` インターフェースへ切り出し、`createApiClient({ baseUrl, getAuthHeaders, storage })` 形式にできるようにしておく。
4. **アカウントあり＝バックエンド DB 正本、アカウントなし＝ローカル保存の責務を明確化する**
   - 検索条件・トリアージ・メモ・ブリーフをアカウント紐付けで DB 永続化することで、PC Web とスマホ間の同期および将来の通知機能の土台を先に固める。
   - 認証基盤は 1 ユーザーに対して複数の外部ログイン（Google / 将来の Sign in with Apple / Email）を紐付けられる設計にしておく。
5. **ビジネスロジックを Next.js BFF (`src/app/api/**`) に肥大化させない**
   - Next.js の API Route は「Web 用の Cookie 認証変換・プロキシ」に留め、物件検索・AI 査定・ユーザーデータ永続化などのドメイン API はすべてバックエンド（`realestate_crawler` 側の OpenAPI 3.0 定義）へ集約する。
   - これにより、将来の React Native アプリは Next.js を経由せずバックエンド API と直接通信できる。
