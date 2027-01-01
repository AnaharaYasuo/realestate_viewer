# EstateScope v2 ハイブリッド日次フィード UI 外部設計書（全 8 画面・3種ロール対応）

- **対象リポジトリ**: `AnaharaYasuo/realestate_viewer`（バックエンド対構成: `AnaharaYasuo/realestate_crawler`）
- **ステータス**: 承認済み（Google Stitch 反映済み）
- **デザイン正本（v2 Google Stitch）**: `https://stitch.google.com/projects/16852926640442223814`
- **デザイン正本（v1 Figma 参照・保全）**: `https://www.figma.com/design/5mz0A5nzt3RctsNkGUNYeJ`（旧 5 画面）
- **デザインシステム正本（SSOT）**: [`DESIGN.md`](../../DESIGN.md) / [`design_system/estatescope_dads_tokens.json`](../../design_system/estatescope_dads_tokens.json)（デジタル庁 DADS v2.18.5 継承）

---

## 1. 背景と設計コンセプト（ハイブリッド構成 × 4大投資家ペルソナ・マルチトラック）

旧 v1（5 画面ワークフロー分離型）をベースに、**TechFeed / daily.dev / Superhuman / Feedly / Product Hunt / Particle News** の日次配信型情報サイト UI パターンを融合したハイブリッド構成（全 8 画面＋設定分離）へ進化させ、さらに「資産価値割安のみ」の単一ピックアップから **不動産投資家の最大ボリュームゾーン 4 戦略（💎資産割安 / 💰高CF・高利回り / 🏦積算オーバー / 📉値下げ・指値チャンス）のマルチトラック日次目玉ピックアップ** へと拡張する。

| 取り入れた日次配信 UI パターン | 参照モデル | EstateScope での適用 |
|---|---|---|
| **4大戦略マルチトラック × 高密度フィード** | TechFeed | 日次目玉ピックアップの4戦略トラック切替（`資産割安 / 高CF・高利回り / 積算オーバー / 値下げ・指値`）＋複数該当マルチバッジ＋ `P10割安度` スコアバッジ |
| **冒頭 30 秒ブリーフィング / Chips / 密度切替** | daily.dev | 折りたたみ式「本日の市況／オーナー朝ブリーフィング」、モバイル横スクロール Chips、行/カード切替、事実ベース正規化見出し |
| **Split Inbox × Inbox Zero トリアージ × 右ペイン常設** | Superhuman / Readwise Reader | オーナー専用の優先レーン分離（`未確認 / 値下げ速報 / 指値準合格 / 異常値隔離`）、3択ワンクリック仕分け、一覧遷移なしの右ペイン実戦診断 |
| **複数ポータル重複統合 ＆ 価格差分ハイライト** | Feedly / Inoreader | 同一物件の複数媒体掲載を 1 カードに統合（`3媒体統合・最安`）、値下げ Before→After 強調 |
| **日別セクション区切り** | Product Hunt | `今日 / 昨日` の明確な境界線により毎日の巡回漏れを防止 |
| **二面性 AI サマリー** | Particle News | `買い材料（割安根拠）` vs `注意点 / AI地雷仮説` の 2 列対比表示 |
| **フルワイド専用ワークスペース併用** | EstateScope v1 | 横幅を要する「比較・決裁ボード（4件並列）」と「相場観・散布図」は左サイドバーからフルワイド画面へ切替 |

---

## 2. 3種ロールモデル権限マトリクス

```text
① ゲスト（アカウントなし / Public）
   └─ 公開情報の閲覧 ＋ 一時フィルタのみ
       │  ログイン（Google 等）で拡張
       ▼
② 一般会員（Member）
   └─ 閲覧 ＋ 「マイ条件プリセット（マイチャンネル）」保存 ＋ 「お気に入り」端末同期
       │  オーナー権限（Owner）でフル開放
       ▼
③ オーナー（Owner：管理者・投資家本人）
   └─ 上記 ＋ Split Inbox 3択仕分け・異常値隔離・融資/30:35:35税務試算・即席URL診断・比較決裁ボード・分離済み管理者設定
```

| 機能 / エリア | ① ゲスト（未ログイン） | ② 一般会員（Member） | ③ オーナー（Owner） |
|---|:---:|:---:|:---:|
| **認証** | 不要 | 簡易ログイン | オーナー権限ログイン |
| **今日のブリーフィング** | ○ 市況・新着・値下げ・注目上位 | ○ ＋マイ条件ヒット件数 | ◎ ＋未確認件数・最優先お宝TOP3・異常値隔離数 |
| **公式チャンネル閲覧 / 一時フィルタ / 行・カード切替** | ○（保存なし） | ○ 同左 | ◎ 同左 |
| **マイ条件プリセット（マイチャンネル）保存** | △ ログイン誘導（Phase 1 は `localStorage` 簡易保存可） | ○ 作成・編集・端末同期 | ◎ 同左＋散布図連動チューニング反映 |
| **お気に入り（ブックマーク）** | ×（ログイン誘導） | ○ 保存・一覧閲覧 | ◎ 3択仕分けへ統合 |
| **物件詳細（右ペイン / ボトムシート）** | ○ 基本スペック・価格推移・重複統合・P10割安度・AI要点（強み/注意点）・元URL | ○ 同左＋お気に入り | ◎ ＋自分の融資/30:35:35税務CF・目標指値逆算・3段階ストレステスト・AI地雷仮説・仲介メモ・質問コピー・比較ボード送付 |
| **相場観・割安分布＆市場答え合わせ** | ○ 閲覧・一時フィルタのみ | ○ 閲覧・マイ条件重ね合わせ | ◎ ＋分布連動条件チューニング保存 |
| **Split Inbox ＆ 3択仕分け（検討中/値下げ待ち/見送り）** | × 非表示 | × 非表示 | ◎ フル利用 |
| **異常値隔離（Quarantine）** | × 非表示（ノイズ除去済みのみ） | × 非表示 | ◎ 専用タブ＆隔離カード確認 |
| **即席セカンドオピニオン（外部URL持ち込み）** | × 非表示 | × 非表示 | ◎ フル利用（オンデマンドAI） |
| **買い付け候補の比較・決裁ボード（PDF/Excel出力）** | × 非表示 | × 非表示 | ◎ フル利用 |
| **融資前提＆30:35:35税務プロファイル** | × 非表示 | × 非表示 | ◎ フル利用 |
| **設定 > システム・管理者（アカウント・API連携）** | × 非表示 | × 非表示 | ◎ フル利用（メインナビから分離） |

---

## 3. 全 8 画面一覧と責務

| # | デバイス / サイズ | 画面名 | 対象ロール | 旧 v1 からの対応・主な責務 |
|---|---|---|---|---|
| **01** | Desktop `1440×900` | `01_Desktop_日次フィード_一般・会員版` | ゲスト / 一般会員 | 新設。3ペイン（左：閲覧＋マイ条件＋公式チャンネル / 中央：市況ブリーフィング＋一時フィルタ＋日別フィード / 右：閲覧専用プレビュー） |
| **02** | Desktop `1440×900` | `02_Desktop_日次フィード_オーナー版` | オーナー専用 | 新設（v1 画面02をPC 3ペイン拡張）。Split Inbox（未確認/値下げ/準合格/隔離）＋3択仕分け＋右ペイン実戦診断（30:35:35税務・ストレステスト・仲介メモ・比較送付） |
| **03** | Mobile `390×844` | `03_Mobile_日次フィード_一般・会員版` | ゲスト / 一般会員 | 新設。横スクロールチャンネル Chips＋1行ブリーフィング＋カード閲覧＆お気に入り＋詳細ボトムシート＋BottomNav |
| **04** | Mobile `390×844` | `04_Mobile_日次フィード_オーナー版` | オーナー専用 | v1 画面02の進化版。マイ条件 Chips＋Split タブ（隔離含む）＋3択高速仕分け＋実戦診断ボトムシート＋BottomNav |
| **05** | Desktop `1440×900` | `05_Desktop_相場観・割安分布＆市場答え合わせ` | 全ロール（調整のみ Owner） | v1 画面05を新サイドバーへ統合。4 KPI＋価格×P10散布図＋市場答え合わせログ＋オーナー専用「分布連動条件チューニング」 |
| **06** | Desktop `1440×900` | `06_Desktop_買い付け候補の比較・決裁ボード` | オーナー専用 | v1 画面04を新サイドバーへ統合。AI優先提案＋4件横並び Dense 比較＋AI融資審査ブリーフ＋仲介メモログ＋銀行打診 PDF/Excel 出力 |
| **07** | Mobile `390×844` | `07_Mobile_即席セカンドオピニオン` | オーナー専用 | v1 画面03を継承。外出先・仲介通話中の URL 持ち込み即席診断・目標指値逆算・3段階ストレステスト・AI地雷仮説・質問コピー |
| **08** | Desktop `1440×900` | `08_Desktop_条件プリセット・融資前提＆管理設定` | 一般会員（左列）/ オーナー（全3列） | v1 画面01を拡張＆権限分離。①マイ条件プリセット＆日次ヒット予測 / ②融資前提＆30:35:35税務 / ③分離済み `設定 > システム・管理者` |

---

## 4. 情報設計（IA）および DADS アクセシビリティ厳守事項

1. **トリアージ状態 4 状態厳守**: オーナーの仕分けは `未確認（Inbox）`＋ 3択（`検討中` / `値下げ待ち` / `見送り`）の計 4 状態に固定し、分類箱を増やさない。一般会員は `お気に入り`（ON/OFF）の 1 軸のみとする。
2. **「チャンネル条件」と「融資・税務前提」の分離**: エリア・価格帯・種別・利回り等の抽出条件は「マイ条件プリセット」単位で複数保持し、金利・融資期間・自己資金・30:35:35税務プロファイルはオーナー共通設定として全物件評価へ適用する。
3. **管理・システム設定の分離維持**: アカウント管理・API 連携・クローラー運用監視はメイン投資ナビに混在させず、オーナー専用の **`設定 > システム・管理者`** へ分離する。
4. **DADS v2.18.5 不変制約の継承**: すべての実装画面は [`DESIGN.md`](../../DESIGN.md) および [`design_system/estatescope_dads_tokens.json`](../../design_system/estatescope_dads_tokens.json) に従い、テキストコントラスト `4.5:1` 以上、非テキスト枠線 `3.0:1` 以上（影のみカード禁止）、フォーカス 2 重枠（`#000000` + `#ffd43d`）、操作領域 `44×44px` 以上、必須 `※` / エラー `＊` 接頭辞、`tabular-nums` 等幅数字を厳守する。

---

## 5. バックエンド（`realestate_crawler`）API 連携前提

- **マルチテナント対応 DB 前提**:
  - 初期から `users` テーブル（`role: 'member' | 'owner'`）を定義し、保存系テーブル（マイ条件プリセット、お気に入り、仕分けステータス、仲介メモ、融資/税務設定）に `user_id` を持たせる。
- **3 層 API 認可境界**（契約正本: `realestate_crawler` 側の `docs/api/openapi.yaml`）:
  1. `Public`（認証不要）: 公開物件フィード、市況ブリーフィング、価格履歴・複数媒体統合、P10割安度、事前計算済み AI 要点、相場観散布図（閲覧のみ）。
  2. `Member`（ログイン必須・`member` / `owner`）: マイ条件プリセット CRUD、お気に入り CRUD。
  3. `Owner`（`role === 'owner'` 限定）: 3択仕分け、異常値隔離参照、オンデマンド AI（即席URL診断・詳細地雷分析）、比較・決裁ボード＆銀行打診出力、融資・30:35:35税務設定、システム・管理者設定。
- **API コスト防衛**: 一般会員のマイ条件プリセットおよびお気に入りは事前評価済み DB へのフィルタリングのみで完結させ、オンデマンド LLM 実行は `Owner` 専用に限定する。

---

## 実装取り込み履歴 (Issue #8)

- Next.js 16 (App Router) ベースの EstateScope フロントエンド・BFF API ルート (src/app/**, src/components/**, src/lib/**, server.ts) を取り込み済み。
- セキュリティ強化: Figma Sync API の同一オリジン・パス検証 (js/request-forgery 対策)、UrlValuationView の URL サニタイズ、settings のプロトタイプ汚染防止、線形時間メールアドレス検証 Regex、キーボードアクセシビリティ (Escape / Enter / Space) 対応を実施。
- デプロイ構成は独立 `terraform/` + ルート `Dockerfile`（案 2）へ統一し、`integration/realestate_crawler/` の重複 IaC/Dockerfile を廃止。

---

## 6. Firebase Authentication 認証・セッション管理・ログインモーダル仕様 (Issue #100 / #101)

- **アプリ内認証とインフラ IAP の完全分離**:
  - Cloud Run Native IAP はクローズドβ期間中のインフラアクセス制御（`terraform/variables.tf` の `var.iap_enabled = true`）のみに専念させ、アプリコード内の IAP JWT 検証・`X-Goog-IAP-JWT-Assertion` 転送・独自 HMAC セッショントークン（`src/lib/auth-server.ts`）・`preview-login`・インメモリ許可リストを全廃止した。
  - 詳細設計正本: [`docs/architecture/firebase_auth_architecture_design.md`](../architecture/firebase_auth_architecture_design.md)。
- **Firebase Session Cookie 検証 (`src/lib/auth-session.ts`, `src/lib/firebase-admin.ts`)**:
  - `POST /api/auth/session` で Firebase ID Token を検証し、`HttpOnly; Secure; SameSite=Lax` の `es_session` Cookie（既定 5 日）を発行してバックエンド `POST /api/viewer/users/sync` へユーザー同期する。
  - 全保護 API・BFF プロキシ（`/api/backend/*`）は `verifySessionCookie(cookie, /* checkRevoked= */ true)` と CSRF 同一オリジン検証（`isSameOriginRequest`）を実施し、`X-Viewer-User-Id`（`firebase_uid`）をバックエンドへ伝達する。
  - `POST /api/auth/logout?all=true` で `revokeRefreshTokens(uid)` による全端末即時失効に対応する。
- **Single-Flight 401 自動リフレッシュ (`src/lib/api/sessionFetch.ts`)**:
  - Cookie 期限切れ等で `401` を受信した場合、並列リクエスト間でリフレッシュを 1 回に集約し、`auth.currentUser.getIdToken(true)` → `POST /api/auth/session` で Cookie を無停止再発行して元リクエストを 1 回だけ自動リトライする。リフレッシュ失敗時は `guest` 化して `AuthModal` を自動表示する。
- **ログインモーダル (`src/components/investor/AuthModal.tsx`)**:
  - 外部アカウント認証のみ対応（Phase 1: Google ログイン / Phase 2: LINE ログイン予定）。メール/パスワード・SMS 認証は提供しない。
  - オーナーロール付与は Firebase Custom Claims 管理 CLI（`scripts/set-owner-claim.mjs`）で行う。

---

## 7. Slack 日次割安ピックアップ統合仕様 (Issue #23)

- **デザイン正本（Google Stitch `16852926640442223814` 追加ノード）**:
  - `09_Desktop_日次割安ピックアップ_Slack連携案 (/triage)` (`node_16153036905146026828`)
  - `10_Mobile_日次割安ピックアップ_一覧 (/triage)` (`node_12106308781337905129`)
  - `11_Mobile_日次割安ピックアップ_詳細シート (/triage)` (`node_10339914170359021782`)
- **API 連携**:
  - `EstateScopeApiClient.fetchPropertyFeed` が `/api/backend/viewer/properties?limit=200` と `/api/backend/viewer/properties?recommended_only=true&limit=100` を並列取得して ID 統合する。
- **日次フィード UX**:
  - `/triage` の左サイドバー「配信チャンネル」、モバイル横スクロール Chips、Split Inbox タブの先頭に **`日次割安ピックアップ`** を配置しデフォルト表示とする。
  - 配信日時（`slackNotifiedAt`）の JST 日付ごとに「本日配信」「昨日配信」「YYYY/MM/DD 配信」セクションへグルーピングし、配信日新しい順で表示する。
  - 右ペインおよびモバイル詳細ボトムシートに Slack 配信と同等の AI 多面鑑定レポート（高評価ポイント・物理/法的DDチェック・地域/駅力/ハザード/物件スペック/出口戦略のアコーディオン）を表示する。
- **3 ロール公開境界**:
  - **Guest / Member**: 日次割安ピックアップ一覧・配信日別グルーピング・AI 評価・AI 多面鑑定レポートを閲覧可能。
  - **Owner 限定**: 元祖・狼旅団 団長の辛口実戦目利き（カード 1 行抜粋および詳細カード）、3 択ワンクリック仕分け、30:35:35 税務・融資診断、比較・決裁ボード送付。

---

## 8. 設定画面完全分離・プリセットUI刷新・割安率レンジバー・計算モデル表出 (Issue #31)

- **Stitch 全画面ワイヤーフレーム完備（Desktop＋Mobile 全25画面 / `design_system/stitch_sync.json`）**:
  - `08/08b/08m/08bm`（`/settings` 通常＋0件空状態）、`08c/08cm`（`/settings/financing`）、`12/12m`（`/settings/filters` デュアルレンジバー）、`13/13m`（`/settings/admin`）、`14/14m`（`/settings/valuation`）、`05m/06m/07d` を整備。
- **設定画面の完全分離**:
  - `/settings`: **マイ条件プリセット**専用画面。上部に近接配置した 1 行ツールバー（`<select>` 切替＋`＋ 新規`＋`削除`、すべて 44px 以上・ラベル併用）と抽出条件フォーム、独立した**ヒット件数予測カード**を分離配置。プリセット 0 件時は専用の空状態（Empty State）を表示。
  - `/settings/financing`（Owner 専用）: **融資前提＆30:35:35税務プロファイル**を独立ルートへ分離。
  - `/settings/filters`（Owner 専用）: **ピックアップ一次フィルタ設定**。割安率下限〜上限・安全弁を**デュアルレンジスライダー＋数値入力併用 UI** へ刷新し、さらにカテゴリ別閾値エディタへ種別ごとの拡張数値しきい値12項目（総戸数上限・1戸あたり面積・表面利回り・築年数・専有/建物/土地面積・管理費＋修繕積立金上限・間口下限、Issue #34）を追加。
  - `/settings/valuation`（Owner 専用）: **査定・DCF・ML 計算モデル設定**を独立ルートとして新設し、10年保有DCF前提・積算単価・4モデルアンサンブル重み（P10下限予測）に加え、クリック解説ヒント（`ConceptHint`）および**保有参照マスタ・外部基礎データ（周辺賃料・地価・ハザード等 全11マスタの保有件数・同期状況）**を可視化（Issue #44）。
  - `/settings/admin`（Owner 専用）: **システム・管理者設定**を独立ルートとして維持。
- **`/triage` 表示整理**:
  - 差分の乏しい「カード｜高密度行」表示切替トグルを廃止し、単一の標準カード表示へ統一。

---

## 9. API 通信中ブロッキング・ローディングオーバーレイ仕様 (Issue #36)

- **デザイン正本（Google Stitch `16852926640442223814` 追加ノード）**:
  - `15_Desktop_API通信中ブロッキングローディング状態` (`node_16202363198124470731`)
  - `15m_Mobile_API通信中ブロッキングローディング状態` (`node_11080516165174999518`)
- **参照カウント方式トラッカー（`src/lib/api/loadingTracker.ts`）**:
  - `beginBlockingLoad(label)` / `withBlockingLoad(label, task)` / `useBlockingLoadingState()` により、複数の非同期 API 通信が並列実行されても全リクエスト完了（エラー終了含む）までローディング状態を維持し、確実に解除する。
- **操作ブロックと DADS v2.18.5 アクセシビリティ要件（`src/components/GlobalLoadingOverlay.tsx`, `src/components/investor/InvestorShell.tsx`）**:
  - **0ms 即時操作ロック**: ローディング開始と同時に `InvestorShell` へ HTML 標準 `inert` / `aria-busy` を付与し、さらに透明ポインター吸収層（`global-loading-lock`）・アクティブフォーカス解除・キー入力抑止（ブラウザリロード等の修飾キーを除く）により、クリック・タップ・キーボード操作を即座にブロックする。
  - **500ms 表示ディレイ ＆ 350ms 最小表示時間（Issue #48）**: 短時間通信（`500ms` 未満）でのチラつきを防止するため、視覚的な暗転オーバーレイ・スピナーカード（`z-[100]`、`role="status"`、`aria-live="polite"`、`aria-busy="true"`、高コントラスト枠線 `#00428c` 2px）は `LOADING_SHOW_DELAY_MS = 500` を超えた場合のみ表示する。いったん表示を開始した場合は境界時間でのフラッシュを防ぐため `LOADING_MIN_VISIBLE_MS = 350` 以上表示してから解除する。
  - `@media (prefers-reduced-motion: no-preference)` によるオプトイン回転と `@media (forced-colors: active)` 枠線維持に準拠する。
- **適用範囲**:
  - `EstateScopeApiClient` 全非同期 API 通信（物件フィード・件数集計・税務スキーマ・税務試算・AI ブリーフ・URL/手動査定・ピックアップフィルタ取得/保存）
  - `InvestorProvider`（IAP セッション確認・ログアウト）、`AuthModal`、`AllowlistAdminView`、`/settings/valuation`

---

## 10. Stitch ワイヤーフレーム参照・整合チェックの恒久機械ガード (Issue #42)

- **マニフェスト v2 構造（`design_system/stitch_sync.json`）**:
  - 全 27 画面に Google Stitch 実サーバーから取得した `source_uri`・`etag` および実装ファイル紐付け `code_paths`・必須トークン `required_tokens` を記録。
- **3 層機械検証（`scripts/stitch_guard.py`）**:
  1. **マニフェスト＆ETag 整合**: 全画面の必須メタデータ検証、および `--verify-remote` / `--refresh-etags` による Google Stitch MCP v2 実サーバーとの ETag 突合。
  2. **ルート網羅性**: `src/app/(investor)/**/page.tsx` の全画面が `stitch_sync.json` の `code_paths` に紐づいていることを検証（未登録画面の追加をブロック）。
  3. **ワイヤーフレーム由来トークン突合**: 各画面の `required_tokens`（DADS キーカラー・必須ラベル・アクセシビリティ属性等）が対応コードに維持されていることを自動検証。
- **恒久適用ポイント**:
  - ローカル: `.githooks/pre-push` および `.agents/scripts/hook_guard.py`
  - CI: `.github/workflows/test.yml`（`python3 scripts/stitch_guard.py --verify-manifest .` および `tests/ci/test_stitch_guard.py`）

---

## 11. 外部 AI セカンドオピニオン連携＆相談テンプレート切替 (Issue #37)

- **デザイン正本（Google Stitch `16852926640442223814` 更新ノード）**:
  - `07d_Desktop_即席セカンドオピニオン (/second-opinion)` (`node_14249539926921805445`)
  - `07_Mobile_即席セカンドオピニオン` (`node_12500906782313562721`)
  - `EstateScope — Daily Feed (Owner)` (`node_11069223841492453516`)
  - `11_Mobile_日次割安ピックアップ_詳細シート (/triage)` (`node_10339914170359021782`)
- **対応外部 AI（URL クエリによるプロンプトプリセット対応 4 サービス）**:
  - ChatGPT (`https://chatgpt.com/?q=...`)
  - Perplexity (`https://www.perplexity.ai/search?q=...`) — 「エリア・ハザード裏取り」テンプレート選択時に推奨バッジを表示
  - Claude (`https://claude.ai/new?q=...`)
  - Grok (`https://grok.com/?q=...`)
- **ハイブリッド動作＆URL 文字数安全弁 (`src/lib/domain/externalAiPrompt.ts`)**:
  - 日本語 UTF-8 パーセントエンコードによる URL 膨張を考慮し、URL クエリには安全上限（3,600 文字以内）に自動切り詰めしたコンパクト版プロンプトをプリセットしつつ、リンククリック時にフル版 Markdown プロンプトをクリップボードへ同時コピーする。
- **相談テンプレート（観点）4 種切替 (`src/components/investor/ExternalAiConsultPanel.tsx`)**:
  1. `総合判定`（買い／指値／見送り）
  2. `エリア・ハザード裏取り`
  3. `指値・仲介交渉`
  4. `銀行持ち込み相談`
  - 送信前プレビュー、追加メモ入力（URL プリセットとフル版双方へ即時反映）、フル版コピー機能を備える。
- **配置と 3 ロール分離**:
  - `/second-opinion`（Owner 専用）および `/triage` の物件詳細ペイン／モバイル詳細シートの両方に共通コンポーネントとして配置。
  - Guest / Member セッション時は `includeOwnerContext: false` により、Owner 専用情報（目標指値・融資前提・税引後 CF・DSCR・地雷仮説）をプロンプトへ一切混入しない。
- **ランチャーボタンのコンテナクエリ＆2段構成 (Issue #66)**:
  - 狭いサイドペイン（`/triage` 右ペイン等）でも `Perplexity` 等の「おすすめ」バッジと用途説明（`Web検索特化` 等）が重ならないよう、パネルに `@container`（`grid-cols-1 @xs:grid-cols-2`）を適用し、各ボタン内部を「1段目: サービス名（下線）＋おすすめバッジ（`flex-wrap`）＋外部リンクアイコン」「2段目: 用途説明」の2段構成（`flex-col`, `min-h-[44px]`）とする。

---

## 12. 査定モデル前提・保有参照マスタ BFF プロキシ接続 (Issue #52)

- **BFF ホワイトリスト接続 (`src/app/api/backend/[...path]/route.ts`)**:
  - `ALLOWED_ROUTES` に `GET viewer/valuation-model-config`（`minRole: 'owner'`, `timeoutMs: 15_000`）および `GET viewer/reference-masters/[a-z0-9_]{1,64}`（`minRole: 'owner'`, `timeoutMs: 20_000`）を登録し、`/settings/valuation` からバックエンドへのライブ接続および各マスタ詳細取得を有効化する。
- **参照マスタ実テーブル名整合 (`src/app/(investor)/settings/valuation/page.tsx`)**:
  - フォールバック定義 `DEFAULT_REFERENCE_MASTERS` の将来推計人口マスタのテーブル名をバックエンド実テーブル `municipal_future_potential` に統一する。
- **参照マスタ詳細レコード閲覧ドロワー (`src/components/investor/ReferenceMasterDetailDrawer.tsx`, Issue #58)**:
  - 各マスタカードの「詳細データを見る」ボタンからスライドオーバードロワー（`role="dialog"`, `aria-modal="true"`, `Escape` キー閉じ対応）を開き、キーワード検索・表示件数切替（25/50/100件）・前後ページネーション付きで実データを Dense テーブル表示する。
  - Google Stitch `16852926640442223814` へ `/settings/valuation`（Desktop `node_5956202451227966212` / Mobile `node_8898559302735146680`）および独立ドロワー専用画面（Desktop `node_18225587426736757939` / Mobile `node_10417378010740088375`）を反映・グリッド整頓し、`design_system/stitch_sync.json` を同期する。

---

## 13. DCF理論価格・10年後出口PV 完全計算内訳表示 ＆ 構造別解体単価可視化 (Issue #55)

- **デザイン正本（Google Stitch `16852926640442223814` 更新ノード）**:
  - `EstateScope — Daily Feed (Owner)` (`node_11069223841492453516`) — `/triage` 詳細ペインに DCF 完全計算内訳アコーディオンを配置
  - `14_Desktop_査定・DCF・ML計算モデル設定 (/settings/valuation)` (`node_5956202451227966212`) — 構造別解体単価（万円/㎡・下限80万円）と物理残存フロア掛け目（85%）を追加
- **BFF ホワイトリスト接続 (`src/app/api/backend/[...path]/route.ts`)**:
  - `ALLOWED_ROUTES` に `GET viewer/properties/[0-9]{1,20}/dcf-breakdown`（`minRole: 'guest'`, `timeoutMs: 15_000`）を登録し、物件ごとのバックエンド実計算内訳（`DCFBreakdown`）をオンデマンド取得可能にする。
- **完全計算内訳コンポーネント (`src/components/investor/DcfBreakdownCard.tsx`, `src/lib/domain/dcfFallback.ts`)**:
  - `/triage` 詳細ペインの DCF 内訳アコーディオン展開時にバックエンドの実計算内訳を取得・キャッシュし、①10年純収益PV・10年後出口PV・初期改修/開発費控除の積み上げ構成、②10年後出口PVの採用根拠（収益復帰価格 vs 土地・建物残存フロア＆構造別解体費、割引係数）、③採用前提パラメータ（割引率・出口Cap・空室率・賃料下落率・OPEX/CapEx率）、④1〜10年次キャッシュフロー推移テーブルを表示する。
  - オフライン／モック時のフォールバック計算では、従来の売出表面利回り（`grossYieldPct`）混入や `dcfMan × netYield` 残差の歪みを廃し、`annualRentMan` 等を用いた整合的10年DCF近似＋「簡易試算」バッジを表示する。
- **モデル前提画面拡張 (`src/app/(investor)/settings/valuation/page.tsx`)**:
  - 構造別補正テーブルに「解体単価（万円/㎡）」列（SRC: 3.5 / RC: 3.0 / S: 2.2 / LS: 1.8 / W: 1.5、下限80万円）を追加する。

---

## 14. 本番 API 障害時のモックデータサイレントフォールバック廃止 ＆ エラー／モック明示バナー (Issue #63)

- **サイレントフォールバック廃止 (`src/lib/api/client.ts`)**:
  - `apiMode === 'live'` で `/api/backend/viewer/properties` が非 2xx 応答（504/500 等）または通信例外を返した場合、架空のモック物件（`MOCK_VIEWER_PROPERTIES`）へフォールバックする挙動を廃止し、空一覧（`items: []`）・`usedFallbackMock: false`・明示的な `errorMessage` を返却する。
  - `MOCK_VIEWER_PROPERTIES` は `apiMode === 'mock'`（明示的なモックモード切替時）のみ使用する。
- **全画面共通ステータス／エラーバナー (`src/components/investor/InvestorShell.tsx`)**:
  - `feedNotice` が存在する場合は `<main>` 上部に `role="alert"` のエラーバナー（原因メッセージ＋「再読み込み」ボタン）を表示する。
  - `apiMode === 'mock' || usedFallbackMock` の場合は `<main>` 上部に `role="status"` のモック警告バナーを表示し、架空データであることを明示する。
- **データソース判定整合 (`src/app/(investor)/triage/page.tsx`)**:
  - `DcfBreakdownCard` に渡す `dataSource` 判定に `!usedFallbackMock` を含める。



---

## 15. 異常値自動隔離ログ画面における検出閾値の可視化 (Issue #70)

- **デザイン正本（Google Stitch `16852926640442223814` 更新ノード）**:
  - `13_Desktop_システム・管理者設定 (/settings/admin)` (`node_8577275435533416246`) — 異常値自動隔離ログセクションに DADS Dense テーブル形式で全5ルールの検出閾値を配置
  - `13m_Mobile_システム・管理者設定 (/settings/admin)` (`node_4999791471301236114`) — 390px モバイル幅向けの定義リストカード形式で全5ルールの検出閾値を配置
- **閾値定義の SSOT 化 (`src/lib/domain/anomalyGuard.ts`)**:
  - `ANOMALY_GUARD_THRESHOLDS` 定数および `ANOMALY_GUARD_RULES`（5ルール: 売出価格レンジ / ML予測価格乖離倍率 / DCF理論価格乖離倍率 / 積算比率 / 投資物件表面利回りレンジ）をエクスポートし、`evaluateAnomalyGuard()` の判定ロジックと画面表示の唯一の正本とする。
- **管理画面への表示 (`src/app/(investor)/settings/admin/page.tsx`)**:
  - 異常値自動隔離ログ（`#anomalies`）セクション内に「異常値の検出閾値（5ルール）」を常時表示（隔離件数 0 件時も参照可能）し、数値は `.es-numeric`（`tabular-nums`）・DADS コントラスト基準（文字 4.5:1 以上、枠線 3.0:1 以上）を遵守する。

---

## 16. DCF理論価格の内訳における10年後土地・建物売却価格の算出根拠表示 (Issue #73)

- **デザイン正本（Google Stitch `16852926640442223814` 更新ノード）**:
  - `EstateScope — Daily Feed (Owner)` (`node_11069223841492453516`) — `/triage` 詳細ペインの DCF 完全計算内訳アコーディオン内・物理残存フロア直下に「10年後 土地売却価格の算出根拠」「10年後 建物売却価格（／解体費）の算出根拠」の定義リストを配置
  - `11_Mobile_日次割安ピックアップ_詳細シート (/triage)` (`node_10339914170359021782`) — 390px モバイル詳細シート向けに DCF 内訳と10年後土地・建物売却価格の算出根拠ブロックを配置
- **型定義 ＆ フォールバック (`src/types/estatescope.ts`, `src/lib/domain/dcfFallback.ts`)**:
  - `DcfLandResidualBasis`・`DcfBuildingResidualBasis` を追加し、バックエンド API (`GET /api/viewer/properties/{id}/dcf-breakdown`, crawler Issue #2625) の `terminal_value.land_basis` / `building_basis` を直接描画する。
  - オフライン・モック時や旧バックエンド応答時でも `property_assumptions` から整合的な根拠を補完表示する。
- **算出根拠 UI (`src/components/investor/DcfBreakdownCard.tsx`)**:
  - 「10年後出口PV（ターミナルバリュー）の算出根拠」内にセマンティック定義リスト（`<dl>`）として以下を常時表示する：
    1. **10年後 土地売却価格の算出根拠**: 区分マンションは `専有面積 × 敷地権持分20% × 基準地価単価 × 各種補正`、戸建・一棟・土地は `土地面積 × 基準地価単価 × 規模・接道間口・権利・再建築不可・調整区域/地目補正` を式と円/㎡単価付きで明示（名目横ばい前提・諸費3.5%・残存フロア掛け目85%の控除関係も注記）。
    2. **10年後 建物売却価格（／解体費）の算出根拠**: 構造・法定耐用年数・現在築年数 → 10年後築年数を起点に、残存耐用年数あり（`建物面積 × 再調達単価 × 残存率`）、耐用年数超過・解体費計上（`−max(下限80万, 建物面積 × 解体単価)`）、区分マンション耐用超過（単独解体費なし 0万円）、更地開発前提（`想定開発延床 × 再調達単価 × 築10年残存率`）の 4 モードをそのまま数式付きで表示する。
  - 全数値に `.es-numeric`（`tabular-nums`）を適用し、DADS WCAG 2.2 AA（文字コントラスト 4.5:1 以上、枠線 3.0:1 以上）を遵守する。

---

## 17. 日次フィード(`/triage`)情報構造リデザイン・47都道府県JIS順対応・運用ヘルス/異常値の管理画面統合 (Issue #76)

- **デザイン正本（Google Stitch `16852926640442223814` 更新ノード 6 画面）**:
  - `EstateScope — Daily Feed (Public / Member)` (`node_5964822641581719026`)
  - `EstateScope — Daily Feed (Owner)` (`node_11069223841492453516`)
  - `03_Mobile_日次フィード_一般・会員版` (`node_7474293787079616923`)
  - `04_Mobile_日次フィード_オーナー版` (`node_1696273259028440406`)
  - `13_Desktop_システム・管理者設定 (/settings/admin)` (`node_8577275435533416246`)
  - `13m_Mobile_システム・管理者設定 (/settings/admin)` (`node_4999791471301236114`)
- **メンタルモデルに沿った 2 段固定構造 (`src/app/(investor)/triage/page.tsx`)**:
  - **1 段目（親タブ・下線・排他）**: Owner は純粋な投資家仕分けキュー 4 本（`日次割安` / `未確認` / `値下げ` / `指値準合格`）、Guest/Member は `日次割安` / `すべて` / `新着` / `値下げ`（＋Member は `お気に入り`）。
  - **2 段目（子ツールバー・親タブに常時 AND 適用）**: 統合条件レンズ（`すべて` ＋ マイ条件プリセット[選択時に `InvestorProvider` の `activeProfile` 融資・指値計算基準も同期し、`SearchProfile.constraints` 全項目を適用] ＋ 親タブ重複 2 種を除外した公式チャンネル 4 種 `P10割安お宝` / `首都圏1都3県` / `一棟アパート` / `築古高利回り`）＋ エリア絞り込み ＋ 物件種別 ＋ `AI S/Aのみ`（Owner）＋ 並び替え。
  - 上段チャンネルチップ行・4 枚 KPI 朝ブリーフカード・異常値隔離タブ・チャンネル↔タブ相互上書き `useEffect` を `/triage` から撤去し、モバイルのファーストビューで物件カードを即時表示する。
- **全国 47 都道府県・地方ブロック別 JIS 順エリア絞り込み (`src/lib/domain/prefectures.ts`)**:
  - 読み込みデータ存在県のみの 50 音順表示を廃止し、全国 47 都道府県（愛知県等含む）を地方ブロック別・JIS 北→南順（件数付き）で常時選択可能とする。
- **PC 左サイドバー純化（案 A: `src/components/investor/InvestorShell.tsx`）**:
  - PC 左サイドバーから条件プリセット・公式チャンネル・トリアージ箱を撤去し、純粋なワークスペースナビ＋設定専用へ整理（`設定 > システム・管理者` 横に隔離件数バッジを表示）。
- **管理者設定画面への運用ヘルス統合 (`src/app/(investor)/settings/admin/page.tsx`)**:
  - `/triage` から移設した「本日のクロール・配信ヘルス（最終同期時刻・本日配信件数・AI評価 S/A 候補数・異常値隔離件数）」を `/settings/admin` 最上部に配置し、異常値検出閾値（5 ルール）および隔離ログへ連続参照できるようにする。

---

## 18. 4大投資家ペルソナ・マルチトラック日次目玉ピックアップ UI ＆ トラック別フィルタ設定 (Issue #85)

従来の「資産価値（ML予測比・P10下限）の割安物件のみ」を日次ピックアップする構造から、日本の不動産投資家の最大ボリュームゾーン 4 戦略を網羅する **マルチトラック日次目玉ピックアップ** へプロダクト全体像を拡張する（バックエンド対構成: `realestate_crawler` Issue #2653）。

- **デザイン正本（Google Stitch `16852926640442223814` 更新ノード 4 画面）**:
  - `09_Desktop_日次割安ピックアップ_Slack連携案 (/triage)` (`node_16153036905146026828`)
  - `10_Mobile_日次割安ピックアップ_一覧 (/triage)` (`node_12106308781337905129`)
  - `12_Desktop_ピックアップ一次フィルタ (/settings/filters)` (`node_11395371339787081885`)
  - `12m_Mobile_ピックアップ一次フィルタ (/settings/filters)` (`node_2094029627127710680`)
- **4大ボリュームゾーン戦略トラック定義 (`src/types/estatescope.ts`)**:
  1. **`asset_bargain`（資産割安）**: キャピタルゲイン・資産価値重視層向け（`#00428c` / DADS light-blue-1000）
  2. **`high_cf`（高CF・高利回り）**: インカム・手残りCF最優先層（最大母数）向け（`#0b6623` / DADS green）
  3. **`sekisan_over`（積算オーバー）**: 融資伸び・BS防衛・土地値重視層向け（`#5109ad` / DADS purple-900）
  4. **`price_drop`（値下げ・指値チャンス）**: 売り急ぎ狙い・交渉で割安を創る実戦派向け（`#994d00` / DADS orange-dark）
- **`/triage` 日次ピックアップ拡張 (`src/app/(investor)/triage/page.tsx`)**:
  - `daily_picks` タブ選択時に **戦略トラック別切替バー**（`すべて` / `資産割安` / `高CF・高利回り` / `積算オーバー` / `値下げ・指値` ＋ 各トラック件数 `tabular-nums`）を表示し、全ロール（Guest / Member / Owner）が自分の投資スタイルに応じた目玉物件を即座に絞り込めるようにする。
  - 各物件カードおよび右詳細ペイン／モバイル詳細シートに **マルチトラック・バッジ** を表示（複数トラック同時該当物件は複数バッジを並記して「ダブル／トリプルお宝」を一目で識別可能とする）。
  - すべてのボタンは 44×44px 以上・文字コントラスト 4.5:1 以上・枠線 3.0:1 以上・色＋テキストラベル併用（DADS v2.18.5 不変制約）を遵守する。
- **`/settings/filters` 戦略トラック別ピックアップ設定 (`src/app/(investor)/settings/filters/page.tsx`)**:
  - Owner 専用設定画面に「**戦略トラック別ピックアップ設定（4大ボリュームゾーン）**」セクションを追加し、各トラックの有効/無効トグル、**サイト掲載 上位%（件数上限なし・`site_top_percentile` 既定 `5.0%`、範囲 `0.5`〜`50.0%`）**、Slack 通知・AI 鑑定枠（Stage 1/2 独立クォータ）、トラック固有閾値（実質利回り下限・異常利回り上限・DSCR下限・DCF割安率下限・推定積算比率下限・旗竿地除外・値下げ回数/率/額・掲載日数・仮指値準合格条件）をバックエンド `GET/PUT/PATCH /api/viewer/recommendation-filters`（`config.tracks`）と完全双方向連携する。
- **サイト掲載（上限なし厳選）と Slack 配信枠の 2 層分離 (Issue #94 / バックエンド `realestate_crawler#2696`)**:
  - サイト（`/triage`）のピックアップ掲載には固定件数上限を設けず、「絶対品質ライン（品質保証）× トラック内上位 $P\%$（希少性保証）」を満たす物件を全件表示する。
  - Slack へ日次配信・AI 多面鑑定された最上位物件（`isSlackNotified=true`）には、`/triage` の一覧カードおよび詳細ペイン上で `🔥 Slack厳選` バッジを表示してサイト厳選物件と区別可能とする。

## 13. ハンバーガーメニュー採用とナビゲーション構成の洗練 (Issue #130)
- **アイコンのみハンバーガーメニュー＆スライドインドロワー (`src/components/investor/InvestorShell.tsx`)**:
  - モバイルヘッダー左端に `44×44px` のアイコンのみハンバーガーボタン（`aria-label="メニューを開く"`、`aria-controls="mobile-nav-drawer"`、`aria-expanded` 管理）を配置し、余計な「メニュー」テキストや運用ボタン（再取得・ロール切替）をヘッダーから排除してスリム化する。
  - スライドインドロワー内にデスクトップサイドバーと共通のナビゲーション（ワークスペース・条件/設定5画面・最新データ再取得・ロール切替・ログアウト）を集約し、モバイルからの到達不能画面をゼロにする。Escape キーおよびルート遷移で自動クローズする。
- **ロール別ボトムナビの重複排除と名称統一**:
  - **OWNER (4タブ)**: `フィード` (`/triage`) / `比較(件数)` (`/decisions`) / `即席診断` (`/second-opinion`) / `相場観` (`/market`) — 設定系はドロワー＆設定ハブへ集約。
  - **MEMBER (4タブ)**: `フィード` (`/triage`) / `保存(件数)` (`/triage?tab=favorites`) / `相場観` (`/market`) / `マイ条件` (`/settings`)。
  - **GUEST (3タブ)**: `フィード` (`/triage`) / `相場観` (`/market`) / `ログイン` — ヘッダーとの重複ログインボタンを解消。
- **設定ハブ・サブナビゲーション (`src/app/(investor)/settings/layout.tsx`)**:
  - Owner が `/settings*` を開いた際、横スクロール可能な設定サブナビタブ（`マイ条件` / `融資・税務` / `一次フィルタ` / `査定モデル` / `システム管理(隔離件数)`）を上部に常時表示し、モバイルでも5つの設定画面をシームレスに行き来可能とする。

## 14. `/triage` 注目お宝カルーセル・モバイル絞込ボトムシートと認知複雑度リファクタ (Issue #136)
- **本日の注目お宝カルーセル (`FeaturedPicksCarousel`)**:
  - 日次割安ビュー（`daily_picks`）上部に、AI 評価 `S` / `AAA` / `AA` / `A` または `Slack厳選` 物件（最大6件）を横スクロールカードでハイライト表示し、縦フィードとの視覚的な強弱を付ける（`aria-label="本日の注目お宝"`）。
- **モバイル絞込・並び替えボトムシート (`MobileFilterBottomSheet`)**:
  - モバイルの二次絞込パネルをインライン展開からモーダルボトムシート（`role="dialog"`, `aria-modal="true"`, `aria-label="絞り込み・並び替えシート"`）へ刷新し、ファーストビューを押し下げずにエリア（47都道府県）・種別・AI S/A 絞込を行えるようにする。
- **フラット下線親タブ＆モバイル重複タブ解消 (`TriageParentTabBar`)**:
  - 親タブバーをフラットな下線インジケーターへ整理し、モバイル幅（`< sm`）では Member ボトムナビと重複する `お気に入り` 親タブを非表示とする。
- **Sonar S3776 準拠モジュール分割**:
  - `src/app/(investor)/triage/page.tsx` 内のフィルタ・ソート・カード・詳細ペイン・多面鑑定レポート・モーダル群をすべて独立関数・コンポーネントへ分割し、全関数の認知複雑度を 15 以下に保つ。




