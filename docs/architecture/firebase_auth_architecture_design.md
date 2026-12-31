# EstateScope 認証アーキテクチャ詳細設計書（Firebase Authentication 全面移行）

- **対象リポジトリ**: `AnaharaYasuo/realestate_viewer`（Next.js BFF / Web UI）、`AnaharaYasuo/realestate_crawler`（Flask API / Cloud SQL / OpenAPI 3.0）
- **関連 Issue**:
  - 設計書整備: `realestate_viewer#100`
  - Phase 1 バックエンド実装: `realestate_crawler#2711`
  - Phase 1 フロントエンド・Terraform 実装: `realestate_viewer#101`
  - Phase 2 LINE Login 実装: `realestate_crawler#2725` / `realestate_viewer#112`
  - Phase 3 公開キャッシュ・レート制限・退会 UI/API 実装: `realestate_viewer#118`
- **関連設計書**: [`monetization_and_multiplatform_roadmap.md`](./monetization_and_multiplatform_roadmap.md)
- **ステータス**: 承認済み（SSOT）

## 設計方針サマリー
1. 現行の独自 8 時間 HMAC セッショントークン・インメモリ失効リスト・インメモリ許可リスト・アプリ内 IAP 検証を全面廃止する。
2. 認証基盤は GCP デファクトの **Firebase Authentication**（基本機能・50,000 MAU 無料枠内）へ一本化する。
3. **外部アカウント専用**（Google / LINE / 将来 Sign in with Apple）とし、メール・パスワードおよび SMS 認証は無効化する。
4. **クローズド運用はインフラ層の Cloud Run IAP（蓋）のみで維持**し、アプリコードから IAP 依存を完全排除する。
5. ユーザー識別主キーを `email` から `firebase_uid`（＋内部 `viewer_user` / `viewer_user_identity` 抽象化）へ移行する。

---

## 1. 背景と設計目標

### 1.1 現行実装の課題（解消対象）

| 課題 | 現行箇所 | リスク・問題点 |
| :--- | :--- | :--- |
| 独自 HMAC トークン | [`src/lib/auth-server.ts`](../../src/lib/auth-server.ts) | 標準外の自前フォーマット。鍵ローテーション・標準クレーム検証なし |
| リフレッシュトークン不在・401 放置 | [`src/lib/api/client.ts`](../../src/lib/api/client.ts) | 8 時間で失効。401 時の自動更新・ログアウト処理がなく一部サイレント失敗 |
| JS メモリ保持（Bearer 送信） | [`src/components/investor/InvestorProvider.tsx`](../../src/components/investor/InvestorProvider.tsx) | XSS 時にトークン窃取可能。非 IAP 環境ではリロード毎にログアウト |
| インメモリ状態（マルチインスタンス不整合） | [`src/lib/auth-server.ts`](../../src/lib/auth-server.ts) | Cloud Run `max_instance_count = 2` でログアウト失効・allowlist が他インスタンスへ共有されない |
| IAP とアプリ認証の混在 | [`src/lib/auth-server.ts`](../../src/lib/auth-server.ts) / [`src/app/api/backend/[...path]/route.ts`](../../src/app/api/backend/%5B...path%5D/route.ts) | ログアウトしても IAP フォールバックで通ってしまう。IAP ヘッダー転送により別アカウント識別が壊れる |
| `email` 主キー依存 | `realestate_crawler`: `src/crawler/package/models/viewer.py` | LINE ログインのメール未提供ユーザーを扱えない |

### 1.2 非機能・コスト要件

- **認証コスト $0 スタート**:
  - Google / Apple / Custom Token（LINE 用）はすべて Firebase Auth 標準（Tier 1）のため、**月間 50,000 MAU まで無料**（Identity Platform へアップグレードしない場合は基本プロバイダの MAU 課金なし）。
  - Identity Platform のカスタム OIDC（Tier 2: 50 MAU 超から $0.015 / MAU）および SMS 認証は **使用しない**。
- **マルチプラットフォーム将来互換**:
  - [`monetization_and_multiplatform_roadmap.md`](./monetization_and_multiplatform_roadmap.md) 第 6 章に従い、将来の React Native（Expo）アプリが Next.js BFF を経由せず Firebase ID Token で `realestate_crawler` API を直接呼べる構造にする。

---

## 2. 全体アーキテクチャ

```mermaid
flowchart LR
    subgraph Client["クライアント"]
        Web["Web ブラウザ\n(Next.js + Firebase Web SDK)"]
        Mobile["将来: React Native\n(Firebase Native SDK)"]
    end

    subgraph Edge["インフラ層 (Terraform 切替)"]
        IAP["Cloud Run Native IAP\nクローズド期間のみ ON\n(アプリコード非依存)"]
    end

    subgraph BFF["realestate_viewer (Next.js BFF / Cloud Run)"]
        AuthAPI["/api/auth/*\n(session / logout / me / line)"]
        ProxyAPI["/api/backend/[...path]\nCookie 検証 & CSRF チェック\nX-Viewer-User-Id 付与"]
    end

    subgraph IdP["外部認証基盤"]
        FB["Firebase Authentication\n(Google / Apple / Custom Token)"]
        LINE["LINE Login API\n(OAuth 2.0 / OIDC)"]
    end

    subgraph Backend["realestate_crawler (Flask API / Cloud Run)"]
        ViewerAPI["/api/viewer/* & /api/evaluation/*\nFirebase ID Token または\n信頼済み BFF ヘッダー検証"]
        SQL["Cloud SQL (MySQL 8.4)\nviewer_user / viewer_user_identity\nprofiles / triages / notes"]
    end

    Web --> IAP --> AuthAPI
    Web --> IAP --> ProxyAPI
    Web -.->|"Google サインイン\nID Token 自動更新"| FB
    Web -.->|"LINE 認可リダイレクト"| LINE
    AuthAPI <-->|"トークン検証\ncreateCustomToken\nSession Cookie 発行/検証"| FB
    AuthAPI <-->|"認可コード交換\nID Token 検証"| LINE
    ProxyAPI -->|"Cloud Run OIDC + X-API-KEY\n+ X-Viewer-User-Id + X-Viewer-Role"| ViewerAPI
    Mobile -.->|"将来: Authorization Bearer\n(Firebase ID Token 直接送信)"| ViewerAPI
    ViewerAPI --> SQL
```

### 2.1 クローズド維持 ⇄ 一般公開の切替設計（アプリコード変更ゼロ）

| モード | Terraform `var.iap_enabled` | Cloud Run `roles/run.invoker` | アプリ側認証コード | 挙動 |
| :--- | :--- | :--- | :--- | :--- |
| **クローズド期間（現在）** | `true` | IAP Service Agent のみ（`allowed_google_emails` に `roles/iap.httpsResourceAccessor`） | Firebase Auth のみ | 許可された Google アカウント以外はエッジで遮断。内部では Guest / Member (Google・LINE) / Owner を全ロール実機検証可能 |
| **一般公開（Phase 3）** | `false` | `allUsers`（公開 Web） | **変更なし（0行）** | 未ログインは Guest 閲覧可、Google/LINE で誰でも会員登録可、Owner のみ Custom Claims 保護 |

---

## 3. 認証プロバイダ設計（外部アカウント専用）

Firebase Console で **メール/パスワード・匿名・電話番号（SMS）をすべて無効化**し、以下のみ許可する。

| プロバイダ | 実装フェーズ | 接続方式 | 課金区分 | 備考 |
| :--- | :--- | :--- | :--- | :--- |
| **Google** | Phase 1 | Firebase 標準 `GoogleAuthProvider`（`signInWithPopup` / モバイル Web は `signInWithRedirect` フォールバック） | Tier 1（無料枠 5万 MAU） | メール検証済み属性あり |
| **LINE** | Phase 2 | LINE Login OAuth 2.0（Authorization Code + PKCE）→ Next.js コールバック検証 → `adminAuth.createCustomToken()` | Tier 1（無料枠 5万 MAU） | Identity Platform カスタム OIDC（Tier 2）は **使用禁止** |
| **Apple** | Phase 3（iOS 前） | Firebase 標準 `OAuthProvider("apple.com")` | Tier 1（無料枠 5万 MAU） | App Store 審査要件（他社ソーシャルログイン併用時必須） |

### 3.1 LINE Login + Firebase Custom Token 詳細フロー（Phase 2）

```mermaid
sequenceDiagram
    actor User as ユーザー
    participant Web as Web (Next.js UI)
    participant BFF as Next.js (/api/auth/line/*)
    participant LINE as LINE Login API
    participant FB as Firebase Auth (Admin/Web SDK)
    participant DB as Cloud SQL (via Backend)

    User->>Web: 「LINE でログイン」押下
    Web->>BFF: GET /api/auth/line/start
    BFF->>BFF: state, nonce, PKCE code_verifier 生成
    BFF-->>Web: 302 Redirect (LINE 認可画面)\nSet-Cookie: line_oauth (HttpOnly, 5分, state/nonce/verifier)
    User->>LINE: LINE 認可承認
    LINE-->>BFF: GET /api/auth/line/callback?code=...&state=...
    BFF->>BFF: Cookie の state と一致検証 & Cookie 即時削除
    BFF->>LINE: POST /oauth2/v2.1/token (code + code_verifier)
    LINE-->>BFF: access_token + id_token
    BFF->>LINE: POST /oauth2/v2.1/verify (id_token + client_id + nonce)
    LINE-->>BFF: sub (LINE userId), name, picture, email(任意)
    BFF->>DB: viewer_user_identity で (provider="line", sub) 照会 / 新規作成 -> canonical_uid 取得
    BFF->>FB: adminAuth.createCustomToken(canonical_uid, { provider: "line" })
    FB-->>BFF: customToken
    BFF-->>Web: 短命 HttpOnly Cookie + /auth/line-complete 経由で POST /api/auth/line/exchange (1回消費)
    Web->>FB: signInWithCustomToken(auth, customToken)
    FB-->>Web: Firebase ID Token + Refresh Token
    Web->>BFF: POST /api/auth/session (Authorization: Bearer idToken)
    BFF->>FB: adminAuth.createSessionCookie(idToken, { expiresIn: 5日 })
    BFF-->>Web: Set-Cookie: es_session (HttpOnly, Secure, SameSite=Lax)
```

- `createCustomToken` の返却直後に Web クライアントが `signInWithCustomToken` を呼ぶことで、クライアント SDK に通常の Firebase Refresh Token が保存される。以降のリフレッシュ・セッション更新・ログアウトは Google ログインと **100% 同一コードパス** となる。
- Custom Token を URL クエリパラメータ（`?token=...`）で渡すことはアクセスログや Referer 漏洩リスクがあるため禁止し、短命 `HttpOnly` Cookie 経由のワンタイム交換エンドポイント（`POST /api/auth/line/exchange`）で受け渡す。

---

## 4. トークン・セッション・期限切れ時の自動リフレッシュ設計

### 4.1 トークン種別と有効期限

| トークン | 発行元 | 有効期限 | 保存先 | 用途 |
| :--- | :--- | :--- | :--- | :--- |
| **Firebase ID Token**（アクセストークン） | Firebase Auth | **1 時間** | Firebase Web SDK（IndexedDB / メモリ） | セッション Cookie 発行・再発行の証明。将来 Mobile からの API 直接認証 |
| **Firebase Refresh Token** | Firebase Auth | 長期（明示失効まで有効） | Firebase Web SDK | ID Token の自動再取得 |
| **Firebase Session Cookie (`es_session`)** | Next.js BFF (`adminAuth.createSessionCookie`) | **5 日間**（環境変数 `FIREBASE_SESSION_MAX_AGE_DAYS` で 1〜14 日調整可） | ブラウザ `HttpOnly; Secure; SameSite=Lax; Path=/` Cookie | Web BFF の全 API リクエスト認証（JS から読み取り不可＝XSS 耐性） |

### 4.2 トークン切れ（`401`）時の自動リフレッシュ＆競合制御フロー

```mermaid
sequenceDiagram
    participant UI as フロント画面 (複数並列 API 呼出)
    participant Client as EstateScopeApiClient (Single-Flight)
    participant BFF as Next.js BFF (/api/backend/* & /api/auth/session)
    participant FB as Firebase Web SDK / Auth

    UI->>Client: API A, API B を並列呼出
    Client->>BFF: Cookie (es_session) 付きリクエスト
    BFF-->>Client: 401 Unauthorized (Cookie 期限切れ / 未設定)
    Note over Client: Single-Flight ロック取得\n(進行中 refreshPromise を共有し多重実行を防止)
    Client->>FB: auth.currentUser?.getIdToken(true)
    alt リフレッシュトークン有効
        FB-->>Client: 新 Firebase ID Token
        Client->>BFF: POST /api/auth/session (Bearer newIdToken)
        BFF->>FB: verifyIdToken & createSessionCookie (5日)
        BFF-->>Client: 200 OK + Set-Cookie: es_session
        Client->>BFF: 失敗した API A, API B を 1 回のみ自動リトライ
        BFF-->>Client: 200 OK
        Client-->>UI: ユーザーに気づかれず正常応答
    else リフレッシュトークン失効 / 未ログイン
        FB-->>Client: auth/user-token-expired 等エラー
        Client->>Client: 認証状態を guest へリセット
        Client-->>UI: AuthModal を自動表示\n「セッション有効期限が切れました。再ログインしてください」
    end
```

### 4.3 ログアウト（単端末 vs 全端末強制失効）

- **通常ログアウト (`POST /api/auth/logout`)**:
  1. サーバー側で `es_session` Cookie を `Max-Age=0` で即時削除。
  2. クライアント側で `signOut(auth)` を実行（その端末の Refresh Token を破棄）。他端末のログイン状態は維持。
- **全端末ログアウト / 権限剥奪時 (`POST /api/auth/logout?all=true` または管理 CLI)**:
  1. サーバー側で `adminAuth.revokeRefreshTokens(uid)` を実行。
  2. BFF の全リクエスト検証で **`adminAuth.verifySessionCookie(cookie, /* checkRevoked= */ true)`** を常時有効化しているため、全端末の Session Cookie が即座に `401` で拒否される。

### 4.4 CSRF 対策（Cookie 認証の必須ガード）

1. **Cookie 属性**: `HttpOnly`, `Secure`（`NODE_ENV === 'production'`）, `SameSite=Lax`, `Path=/`。
2. **状態変更リクエスト（`POST` / `PUT` / `PATCH` / `DELETE`）の Origin 検証**:
   - リクエストの `Origin`（欠落時は `Referer` のオリジン）が `APP_ORIGIN`（またはリクエスト `Host`）と完全一致しない場合は **`403 Forbidden`** で即拒否する。
   - API クライアントは `X-Requested-With: estatescope-web` を付与し、単純フォーム送信を二重防御する。

---

## 5. ユーザー識別・アカウント統合・権限（RBAC）・退会設計

### 5.1 ユーザー識別モデルと複数プロバイダ連携

LINE ログインではメールアドレスが取得できないケースがあるため、**`email` ではなく `firebase_uid` を主キーとしてユーザーを識別**する。さらに Google と LINE を後から 1 ユーザーへ統合できるよう、Cloud SQL に以下の 2 テーブルを新設する。

```mermaid
erDiagram
    VIEWER_USER ||--o{ VIEWER_USER_IDENTITY : "has"
    VIEWER_USER ||--o{ VIEWER_SEARCH_PROFILE : "owns"
    VIEWER_USER ||--o{ VIEWER_PROPERTY_TRIAGE : "owns"
    VIEWER_USER ||--o{ VIEWER_PROPERTY_NOTE : "owns"

    VIEWER_USER {
        varchar(128) id PK "主キー (canonical firebase_uid)"
        varchar(20) role "member / owner (Firebase Custom Claims と同期)"
        varchar(254) email "nullable (表示・通知用)"
        varchar(120) display_name
        varchar(20) status "active / deleted"
        datetime created_at
        datetime updated_at
        datetime deleted_at "nullable"
    }

    VIEWER_USER_IDENTITY {
        bigint id PK
        varchar(128) user_id FK "VIEWER_USER.id"
        varchar(32) provider "google / line / apple"
        varchar(255) provider_sub "プロバイダ固有不変ID (LINE userId / Google sub)"
        varchar(254) provider_email "nullable"
        datetime linked_at
    }
```

- **ユニーク制約**: `UNIQUE(provider, provider_sub)`
- **セキュリティ原則（自動マージ禁止）**:
  - 初回ログイン時にメールアドレス一致で既存アカウントへ自動統合する処理はアカウント乗っ取りリスクがあるため実装しない。
  - 同一人物が Google と LINE を紐付けたい場合は、ログイン済み状態で「設定 > アカウント連携」から明示的に追加プロバイダを認可し、`viewer_user_identity` に同一 `user_id` でレコードを追加する。

### 5.2 権限（RBAC）とオーナー管理

| ロール | 判定条件 | 許可範囲 |
| :--- | :--- | :--- |
| `guest` | Session Cookie なし / 未認証 | 公開物件一覧（`viewer/properties`）・市場統計・物件カウント・DCF 内訳 |
| `member` | 有効な Session Cookie（`role !== 'owner'`） | Guest 権限 ＋ マイ条件プロファイル保存（DB 同期）・お気に入り同期 |
| `owner` | 有効な Session Cookie かつ Firebase Custom Claims `role === 'owner'` | 全機能（税務シミュレータ・ピックアップフィルタ編集・トリアージ・AI ブリーフ・メモ・URL/条件査定・管理画面） |

- **オーナー権限の付与・剥奪手順**:
  - 環境変数やコードにメールアドレスをハードコードせず、管理スクリプト（`scripts/set-owner-claim.mjs --uid <firebase_uid> --role owner|member`）で `adminAuth.setCustomUserClaims(uid, { role })` ＋ 剥奪時 `revokeRefreshTokens(uid)` ＋ Cloud SQL `viewer_user.role` 更新を一括実行する。

### 5.3 退会（アカウント削除・将来 iOS 審査 5.1.1(v) 準拠）

- `DELETE /api/auth/account`（CSRF 検証・確認フレーズ `"退会する"`・直近 5 分以内の再認証チェック付き）で以下を安全順序で実施する：
  1. **再認証検証**: `Authorization: Bearer <freshIdToken>`（またはボディ `idToken`）の `verifyIdToken(..., true)` による `uid` 一致＋`auth_time` 5 分以内検証、または既存セッションの `authenticatedAt` が 5 分以内であることを確認する。期限超過時は `403 Forbidden`（`code: "REAUTH_REQUIRED"`）を返却し、UI で再認証を促す。
  2. **バックエンドデータ削除**: バックエンド API `DELETE /api/viewer/users/me` 経由で Cloud SQL のユーザー関連データ（`ViewerSearchProfile`, `ViewerPropertyTriage`, `ViewerPropertyNote`, `ViewerUserIdentity`）を削除し、`ViewerUser` を `status="deleted"`・個人情報クリアへ更新。バックエンド設定済み環境で削除が失敗した場合は Firebase ユーザーを削除せず `502` で中断し孤児データを防止する。
  3. **Firebase Auth 失効・削除**: `adminAuth.revokeRefreshTokens(uid)` → `adminAuth.deleteUser(uid)` を実行（`auth/user-not-found` は冪等成功扱い）。
  4. **Cookie 破棄**: ブラウザの `es_session` Cookie を `Max-Age=0` で即時削除。
- `/settings` 画面に `AccountDeletionCard`（ネイティブ `<dialog>` による確認モーダル・確認語入力・再認証導線付き）を配置する。

### 5.4 公開ゲスト向けエンドポイントの短時間キャッシュ ＆ レート制限（Phase 3）

- **対象**: `src/app/api/backend/[...path]/route.ts` の `minRole === 'guest'` ルート（`GET viewer/properties`, `GET viewer/market-stats`, `POST viewer/properties/count`, `GET viewer/properties/<id>/dcf-breakdown`）。
- **短時間キャッシュ（`src/lib/public-endpoint-guard.ts`）**:
  - `GET viewer/properties`（既定 TTL 30 秒 / `PUBLIC_CACHE_PROPERTIES_TTL_MS`）および `GET viewer/market-stats`（既定 TTL 60 秒 / `PUBLIC_CACHE_MARKET_STATS_TTL_MS`）の `200 OK` JSON 応答を **未認証 `guest` リクエストに限定して** LRU 上限付き（200 エントリ）インメモリキャッシュする。
  - 認証済み（`member` / `owner`）リクエストはユーザー固有状態の混入を防ぐため常にキャッシュをバイパスし、`Cache-Control: private, no-store` / `X-Public-Cache: BYPASS` を返す。エラー応答（4xx/5xx）は一切キャッシュしない。
- **レート制限（`src/lib/public-endpoint-guard.ts`）**:
  - クライアント IP（`X-Forwarded-For` 先頭または `X-Real-IP`）ごとに固定ウィンドウ（既定 60 秒 / `PUBLIC_RATE_LIMIT_WINDOW_MS`）で集計し、`guest` 既定 60 req/min（`PUBLIC_RATE_LIMIT_MAX_GUEST`）・認証済み既定 180 req/min（`PUBLIC_RATE_LIMIT_MAX_AUTH`）を超過した場合は `429 Too Many Requests` と `Retry-After` / `X-RateLimit-*` ヘッダーを返却する（バケット上限 5,000 件で期限切れ自動スイープ）。

---

## 6. 両リポジトリの具体的な変更仕様

### 6.1 `realestate_viewer`（Next.js BFF / Frontend）

#### 廃止するファイル・機能
- [`src/lib/auth-server.ts`](../../src/lib/auth-server.ts): 独自 HMAC トークン（`issueSessionToken` / `verifySessionToken` / `revokeSessionToken`）、インメモリ `revokedTokens` / `allowlist`、アプリ内 IAP JWT 検証、`isPreviewLoginEnabled` を全削除。
- [`src/app/api/auth/preview-login/route.ts`](../../src/app/api/auth/preview-login/route.ts) および [`src/app/api/auth/google/route.ts`](../../src/app/api/auth/google/route.ts): 廃止。
- [`src/app/api/admin/allowlist/route.ts`](../../src/app/api/admin/allowlist/route.ts): インメモリ許可リスト API を廃止。

#### 新規・改修するモジュール
1. **`src/lib/firebase-client.ts`**: `firebase/app`, `firebase/auth` 初期化。`NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` 設定時は Emulator 接続。
2. **`src/lib/firebase-admin.ts`**: `firebase-admin/app`, `firebase-admin/auth` シングルトン初期化（Cloud Run 上は鍵ファイル不要の ADC）。
3. **`src/lib/auth-session.ts`**:
   - `verifyRequestSession(req)`: `es_session` Cookie を `verifySessionCookie(cookie, true)` で検証し `{ uid, email, name, role: 'owner' | 'member', provider }` を返却。
   - `assertSameOrigin(req)`: 状態変更メソッドの `Origin` / `Referer` 検証。
4. **認証 API ルート**:
   - `POST /api/auth/session`: `Authorization: Bearer <firebaseIdToken>` を検証し、`createSessionCookie(idToken, { expiresIn })` で `HttpOnly` Cookie を発行。
   - `GET /api/auth/session`: `es_session` Cookie を検証して `{ authenticated, user }` を返却。
   - `POST /api/auth/logout`: `es_session` Cookie 削除（`?all=true` 時は `revokeRefreshTokens` 併用）。
   - *(Phase 2)* `GET /api/auth/line/start`, `GET /api/auth/line/callback`, `POST /api/auth/line/exchange`。
5. **[`src/app/api/backend/[...path]/route.ts`](../../src/app/api/backend/%5B...path%5D/route.ts)**:
   - `verifyRequestSession(req)` + `assertSameOrigin(req)` へ置換。
   - **`X-Goog-IAP-JWT-Assertion` の転送を削除**（バックエンドの IAP 誤認を防止）。
   - バックエンドへ `X-Serverless-Authorization`（Cloud Run OIDC）、`X-API-KEY`、`X-Viewer-User-Id`（`session.uid`）、`X-Viewer-User-Email`（任意）、`X-Viewer-Role` を送信。
6. **[`src/lib/api/client.ts`](../../src/lib/api/client.ts) & [`src/components/investor/InvestorProvider.tsx`](../../src/components/investor/InvestorProvider.tsx)**:
   - `sessionToken` state と `Authorization: Bearer` 付与を廃止（Cookie 自動送信 + `credentials: 'same-origin'`）。
   - `client.ts` に共通 `apiFetch()` と **Single-Flight 401 自動リフレッシュ機構**を実装。
   - [`src/components/investor/AuthModal.tsx`](../../src/components/investor/AuthModal.tsx): Google ログインボタン（Phase 1）、LINE ログインボタン（Phase 2）へ刷新（Stitch ワイヤーフレーム先行同期）。

### 6.2 `realestate_crawler`（Flask API / Cloud SQL / OpenAPI 3.0）

1. **認証ミドルウェア改修（`src/crawler/routes/viewer_api_routes.py`）**:
   - `_resolve_viewer_identity()` の優先順位を以下に刷新：
     1. **`Authorization: Bearer <Firebase ID Token>`**（将来の React Native 直接呼び出し対応）: `google.oauth2.id_token.verify_firebase_token` 等で検証し、`uid` と Custom Claims `role` を取得。
     2. **信頼済み BFF 経由（`X-API-KEY` 一致 + Cloud Run IAM 保護下）**: `X-Viewer-User-Id`（`firebase_uid`）を正本として採用。
     3. *(移行期間の後方互換のみ)* `X-Viewer-User-Email` のみ送信された場合は過渡的に受付可。移行完了後に撤去。
2. **DB スキーママイグレーション（`src/crawler/package/models/viewer.py`）**:
   - `ViewerUser` / `ViewerUserIdentity` テーブルを新設。
   - `ViewerSearchProfile`, `ViewerPropertyTriage`, `ViewerPropertyNote` に `user_id = CharField(max_length=128, db_index=True, blank=True, default="")` を追加し、無停止で `user_id` 正本へ段階移行。
3. **OpenAPI 3.0 同期**:
   - `src/crawler/scripts/generate_swagger_spec.py` を更新し、`docs/api/openapi.yaml` を同期する。

### 6.3 Terraform / GCP IAM / Secret Manager（[`terraform/firebase_auth.tf`](../../terraform/firebase_auth.tf), [`terraform/cloud_run_web_service.tf`](../../terraform/cloud_run_web_service.tf)）

1. **Firebase / Identity Platform リソースの IaC 化（`terraform/firebase_auth.tf`）**:
   - `google_project_service` で `firebase.googleapis.com`・`identitytoolkit.googleapis.com`・`iamcredentials.googleapis.com` を有効化。
   - `google_firebase_project.default`・`google_firebase_web_app.estatescope_web`・`google_identity_platform_config.default`（メール/パスワード・SMS・匿名ログインを明示無効化し `authorized_domains` を管理）・`google_secret_manager_secret.firebase_api_key`（`realestate-firebase-api-key-prod`）を Terraform で宣言管理。
   - `google_identity_platform_default_supported_idp_config.google` も GitHub Secrets（`TF_VAR_FIREBASE_GOOGLE_OAUTH_CLIENT_ID` / `TF_VAR_FIREBASE_GOOGLE_OAUTH_CLIENT_SECRET`）経由で Terraform 管理（Issue #109 で state へ import 済み）。
2. **IAP 蓋の変数化**:
   - `iap_enabled = var.iap_enabled`（既定 `true`）へ変更し、`var.iap_enabled == false` の場合のみ `allUsers` へ `roles/run.invoker` を付与。
   - コンテナ環境変数から `IAP_ENABLED`・`IAP_AUDIENCE`・`ALLOWED_GOOGLE_EMAILS` を削除。
3. **Firebase Admin SDK 用 IAM 権限（鍵ファイルレス ADC）**:
   - Cloud Run 実行 SA（`viewer-api-invoker-${var.environment}`）へ以下を付与：
     - `roles/firebaseauth.editor`
     - **`roles/iam.serviceAccountTokenCreator`**（鍵ファイルなし ADC で `createCustomToken()` の `signBlob` を実行するために必須）
     - `roles/secretmanager.secretAccessor`（`realestate-firebase-api-key-${var.environment}` 参照用）
4. **環境変数・Secret Manager 一覧**（ビルド引数なし Docker イメージ運用のため Cloud Run 実行時環境変数で注入し、`InvestorLayout` と `/api/auth/config` 経由でクライアントへ供給）:

| 変数名 | 種別 | Phase | 用途 |
| :--- | :--- | :--- | :--- |
| `FIREBASE_API_KEY`（ローカル互換: `NEXT_PUBLIC_FIREBASE_API_KEY`） | **Secret Manager**（`realestate-firebase-api-key-prod`） | Phase 1 | Firebase Web SDK API キー（実行時注入） |
| `FIREBASE_AUTH_DOMAIN`（`NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`） | 環境変数（Terraform `data.google_firebase_web_app_config` から自動注入） | Phase 1 | Firebase Auth ドメイン |
| `FIREBASE_PROJECT_ID`（`NEXT_PUBLIC_FIREBASE_PROJECT_ID`） | 環境変数（`sumifu`） | Phase 1 | Firebase プロジェクト ID |
| `FIREBASE_APP_ID`（`NEXT_PUBLIC_FIREBASE_APP_ID`） | 環境変数（Terraform `google_firebase_web_app` から自動注入） | Phase 1 | Firebase Web App ID |
| `FIREBASE_SESSION_MAX_AGE_DAYS` | 環境変数（既定 `5`） | Phase 1 | Session Cookie 有効期限（日） |
| `APP_ORIGIN` | 環境変数 | Phase 1 | CSRF 検証・OAuth コールバック用の正規オリジン URL |
| `LINE_CHANNEL_ID` | 環境変数 | Phase 2 | LINE Login チャネル ID |
| `LINE_CHANNEL_SECRET` | **Secret Manager** | Phase 2 | LINE Login チャネルシークレット |
| `ACCESS_CONTROL_MODE` | 環境変数（`owner_only` \| `public`、本番既定 `owner_only`） | Phase 3 | アプリ側限定アクセスモード制御（`owner_only` で全 API/UI をオーナー専用化し IAP なしでのクローズド運用を実現） |

---

## 7. ローカル開発・CI テスト・セキュリティ検証計画

### 7.1 Firebase Auth Emulator 運用
- ローカル開発および GitHub Actions CI では **Firebase Auth Emulator**（`FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`）を利用し、Google ログイン・Custom Token・Custom Claims・失効テストを本番課金ゼロ・裏口コードゼロで自動実行する。

### 7.2 必須テストケース（TDD）

| カテゴリ | テスト内容 |
| :--- | :--- |
| **認証・Cookie** | 有効 Session Cookie で `member`/`owner` 判定されること。改ざん・期限切れ Cookie で `401` を返すこと |
| **即時失効** | `revokeRefreshTokens` 実行後、有効期限内の Session Cookie でも `verifySessionCookie(..., true)` が `401` を返すこと |
| **401 自動リフレッシュ** | 並列 3 リクエストが同時に `401` を受けた際、`/api/auth/session` が **1 回のみ** 呼ばれ、3 リクエストすべてリトライ成功すること。Refresh Token 失効時は `guest` 化＋`AuthModal` 表示になること |
| **CSRF 防御** | 異オリジン `Origin` からの `POST`/`PUT`/`DELETE` が `403` で拒否されること |
| **IAP 分離検証** | リクエストに `X-Goog-IAP-JWT-Assertion` が含まれていても、BFF がバックエンドへ転送せず Firebase ユーザーの `X-Viewer-User-Id` を渡すこと |
| **ロール境界** | `guest` / `member` がオーナー専用ルートへアクセスした際、必ず `401` / `403` で遮断されること |
| **LINE OAuth（Phase 2）** | `state` / `nonce` / PKCE 不一致で必ず拒否されること。メール未提供の LINE ユーザーでも正常ログイン・プロファイル保存できること |
| **公開キャッシュ・レート制限（Phase 3）** | `guest` の `viewer/properties`・`viewer/market-stats` が短時間キャッシュ HIT すること、`member`/`owner` はバイパスされること、エラー応答がキャッシュされないこと、上限超過時に `429` と `Retry-After` が返ること |
| **退会（Phase 3）** | CSRF/未認証/確認フレーズ不一致/再認証期限切れ（`REAUTH_REQUIRED`）が拒否され、バックエンド失敗時に Firebase ユーザー削除が中断され、正常時は Cloud SQL → Firebase 失効＆削除 → Cookie 破棄の順で完了すること |
| **オーナー限定モード（#121）** | `ACCESS_CONTROL_MODE=owner_only` のとき全バックエンドプロキシ・`/api/properties`・`POST /api/auth/session`・LINE コールバックで非オーナーが 401/403 または `owner_only_restricted` として遮断され、UI に `AuthGate` が表示されること |

---

## 8. 段階的実装ロードマップ

### Phase 1: Firebase Auth 全面移行（Google ログイン・独自トークン廃止）
1. **GCP / Firebase 事前準備**:
   - GCP プロジェクト（`sumifu`）で Firebase Authentication を有効化（Google プロバイダのみ ON、メール/パスワード・SMS は OFF）。
   - Web アプリ登録（`NEXT_PUBLIC_FIREBASE_*` 取得）と、Terraform による SA IAM 権限付与（`roles/firebaseauth.admin`, `roles/iam.serviceAccountTokenCreator`）。
   - オーナー初回ログイン後、管理 CLI で `{ role: "owner" }` Custom Claims を付与。
2. **`realestate_crawler` 側 PR（`#2711`）**:
   - `ViewerUser` / `ViewerUserIdentity` テーブル新設＋既存 3 テーブルへ `user_id` カラム追加＆後方互換維持。
   - `viewer_api_routes.py` の `X-Viewer-User-Id` & Firebase ID Token 検証対応、OpenAPI 3.0 同期。
3. **`realestate_viewer` 側 PR（`#101`）**:
   - 独自 HMAC トークン・`preview-login`・インメモリ `allowlist`・アプリ内 IAP 検証を廃止。
   - Firebase Web/Admin SDK・`HttpOnly` Session Cookie・CSRF ガード・Single-Flight 401 自動リフレッシュを実装。
   - Terraform の `var.iap_enabled` 変数化（既定 `true` のままクローズド維持）。

### Phase 2: LINE Login 追加（無料枠維持・`realestate_crawler#2725` / `realestate_viewer#112`）
1. **Terraform / Secret Manager 基盤（完了）**: `terraform/firebase_auth.tf` に `realestate-line-channel-secret-prod` と `viewer-api-invoker-prod` の `roles/secretmanager.secretAccessor` を定義し、`terraform/cloud_run_web_service.tf` に `var.line_channel_id != ""` 条件付き `dynamic "env"` で `LINE_CHANNEL_ID`・`LINE_CHANNEL_SECRET` を安全注入。
2. **バックエンド外部 ID 解決・明示連携 API（`#2725`）**: `POST /api/viewer/identities/resolve`（メール自動統合禁止・衝突 `409`）および `DELETE /api/viewer/identities/<provider>`（最終プロバイダ解除防止 `400`）。
3. **Next.js BFF / UI（`#112`）**: `src/lib/line-auth.ts`・`/api/auth/line/start`・`/api/auth/line/callback`・`/api/auth/line/exchange`（PKCE `S256` + 署名付き短命 `HttpOnly` Cookie + `nonce` 検証 + `createCustomToken` + URL クエリ非経由のワンタイム交換）・`/auth/line-complete`・`AuthModal`/`AuthGate` の LINE ログインボタン・`/settings` の `AccountLinkingCard`（Google ⇄ LINE 明示連携＆安全解除）を実装。
4. **有効化手順**: LINE Developers コンソールで LINE Login チャネルを作成し、コールバック URL `https://realestate-web-prod-62ys4zbasq-an.a.run.app/api/auth/line/callback` を登録後、`LINE_CHANNEL_SECRET` を Secret Manager へ登録・`TF_VAR_LINE_CHANNEL_ID` を GitHub Secrets へ設定して反映。

### Phase 3: 一般公開準備（`realestate_viewer#118`）＆ アプリ側オーナー限定モード（`#121`）・IAP 廃止
1. **公開ゲスト向けエンドポイントの短時間キャッシュ＆レート制限（完了・`#118`）**: `src/lib/public-endpoint-guard.ts` および `src/app/api/backend/[...path]/route.ts` にて `viewer/properties`（30秒）・`viewer/market-stats`（60秒）の `guest` 限定短時間キャッシュおよび IP ベース固定ウィンドウレート制限（`429` + `Retry-After` + `X-RateLimit-*`）を実装。
2. **退会 UI・API（完了・`#118`）**: `src/lib/account-deletion.ts`・`DELETE /api/auth/account`（CSRF・確認語・直近5分再認証チェック・Cloud SQL 削除 → Firebase 失効＆削除 → Cookie 破棄）および `/settings` の `AccountDeletionCard`（ネイティブ `<dialog>` 確認モーダル・再認証導線）を実装。
3. **アプリ側オーナー限定アクセスモード（完了・`#121`）＆ Cloud Run IAP 無効化（完了・`#124`）＆ モバイル/設定画面ログアウト導線（`#127`）**: `ACCESS_CONTROL_MODE=owner_only` を先行本番デプロイした上で、Terraform にて `iap_enabled = false`・`invoker_iam_disabled = !var.iap_enabled` へ切り替え。あわせてデスクトップ左サイドバーに加え、`/settings` の `AccountLinkingCard` およびモバイル上部バー「切替」から開く `AuthModal` にも「ログアウト」「全端末からログアウト」ボタン（44px 以上タップ領域）を配置。
4. **将来一般公開・モバイル対応**: 一般公開時は Terraform の `access_control_mode = "public"` へ変更するだけで切替可能。React Native アプリ着手時に Sign in with Apple プロバイダを有効化。
