# CI ガバナンス・品質・セキュリティゲート仕様書 (`realestate_viewer`)

本ドキュメントは、`AnaharaYasuo/realestate_viewer` における CI チェック、セキュリティスキャン、レビューゲート、独立 Terraform 構成（Cloud Run v2 + Native IAP）、および二段階リリース（`master` → `production`）体制の正本仕様書です。  
バックエンドリポジトリ `AnaharaYasuo/realestate_crawler` と同一の品質・ガバナンス水準を維持しつつ、フロントエンド／デザインシステム運用に最適化しています。

---

## 1. ブランチ運用と二段階リリース

| ブランチ | 役割 | マージ元制限 | 主な保護ルール |
| :--- | :--- | :--- | :--- |
| `master` | 開発統合（デフォルト） | 作業ブランチ（Issue 紐付け必須） | 必須ステータスチェック厳格化 (`strict: true`)、`enforce_admins: true`、未解決会話スレッド 0 件必須、強制プッシュ／削除禁止 |
| `production` | 本番リリース | **`master` ブランチのみ** | `Verify Source Branch is master` 必須、`enforce_admins: true`、強制プッシュ／削除禁止 |

- `master` へのマージ後、`.github/workflows/auto-release-pr.yml` が `master` → `production` の Release PR を自動作成・同期し、Auto-merge を有効化します。
- `master` 以外のブランチから `production` へ直接作成された PR は `.github/workflows/production-gate.yml` により即座に自動クローズされます。
- ローカル強制として `.agents/hooks.json`（`.agents/scripts/hook_guard.py`）および `.githooks/`（`pre-push`, `post-checkout`, `post-merge`）を配置します。

---

## 2. CI / CD ワークフロー一覧とパスフィルター設計

`DESIGN.md`・`README.md`・`docs/**/*.md` のみのドキュメント／デザイン記述変更では、不要なアプリビルド・テスト・SonarCloud 解析を実行せず高速にスキップ通過させる設計を厳守します。

| ワークフロー | 必須チェック名 | トリガー | 役割 |
| :--- | :--- | :--- | :--- |
| `issue-gate.yml` | `Verify GitHub Issue Association` | PR (`master`) | Issue 先行起票・タイトル `[#N]`・ブランチ名・受入基準・SDD・TDD の 4-Gate 検証 |
| `test.yml` | `test` | PR (`master`), push (`production`) | `scripts/ci/**`・`tests/ci/**` 変更時は CI 単体テスト、アプリコード変更時は `lint`/`typecheck`/`test`/`build` を実行 |
| `codeql.yml` | `CodeQL Scan (actions)` / `CodeQL Scan (javascript-typescript)` | PR (`master`), 週次 | GitHub CodeQL による静的解析・SARIF 登録 |
| `security-scan.yml` | `Trivy Security Scan (SCA & IaC)` / `Semgrep SAST Scan (TypeScript/React)` | PR (`master`) | 依存脆弱性・IaC 設定不備（HIGH/CRITICAL）・OWASP/React SAST 検査 |
| `sonar.yml` | `SonarCloud Scan` | PR (`master`) | アプリコード変更時かつ `SONAR_TOKEN` 設定時に SonarCloud Quality Gate 検証 |
| `sonar-qg-ops.yml` | — | 手動 (`workflow_dispatch`) | SonarCloud Quality Gate (`AnaharaYasuo_realestate_viewer`) の運用メンテナンス |
| `snyk.yml` | `Snyk Daily Security Scan` | 日次 (09:00 JST) / 手動 | Snyk OSS + Snyk Code スキャン（`SNYK_TOKEN` 未設定時は安全スキップ） |
| `dependabot-automerge.yml` | — | PR (`dependabot[bot]`) | patch / minor 更新の Auto-merge 有効化 |
| `review-gate.yml` | `Verify All Review Conversations Resolved` | PR / レビュー / 対象ワークフロー完了 | 未解決会話・チェックボックス・CodeRabbit・セキュリティスキャン・Code Scanning アラートを包括判定 |
| `terraform-plan.yml` | `Terraform Validate & Plan` | PR (`master`, `production`, `terraform/**`) | `terraform fmt -check` / `terraform validate`（常時実行）および GCP WIF 設定時の `terraform plan` |
| `prowler-gcp-audit.yml` | `Prowler GCP Audit` | 週次 (月曜 09:00 JST) / 手動 | GCP Cloud Run / IAM セキュリティ監査（GCP Secrets 未設定時は安全スキップ） |
| `production-gate.yml` | `Verify Source Branch is master` | PR (`production`) | `production` への直接 PR を拒否・自動クローズ |
| `auto-release-pr.yml` | `Ensure Production Release PR` | push (`master`) | `master` → `production` の Release PR 自動作成・Auto-merge 有効化 |
| `deploy-production.yml` | — | push (`production`) / 手動 | Trivy IaC スキャン → Docker Build & Artifact Registry Push → `terraform apply` → Cloud Run (`realestate-web-prod`) 更新 |

---

## 3. 本番 GCP インフラ構成（案 2: 独立 Terraform State）

- **ディレクトリ**: `terraform/`（GCS backend: `sumifu-terraform-state` / prefix: `realestate-viewer/prod`）
- **実行基盤**: Cloud Run v2 (`realestate-web-prod`, `asia-northeast1`, `min=0 / max=2`, `1 vCPU / 512Mi`, `cpu_idle=true`)
- **認証**: Cloud Run Native IAP (`iap_enabled = true`) + IAP サービスエージェント (`google_project_service_identity.iap_sa` → `roles/run.invoker`) + カスタム OAuth クライアント紐付け (`google_iap_settings.viewer_web_iap_settings`) + `allowed_google_emails` に対する `roles/iap.httpsResourceAccessor`
- **共有リソース参照 (`data` ブロック)**: `realestate_crawler` が管理する `realestate-crawler-prod` (Artifact Registry)、`realestate-api-prod` (Cloud Run)、`viewer-api-invoker-prod` (SA)、`realestate-estimation-api-key-prod` (Secret Manager) を読み取り専用参照。
- **Drift 防止**: `viewer_web_service` に `lifecycle { ignore_changes = [template[0].containers[0].image] }` を設定し、`deploy-production.yml` からの `:<sha>` 更新と競合しない設計とする。

---

## 4. 4-Gate ガバナンス規約 (`scripts/ci/ci_governance_gate.py`)

- **Gate A (Issue-Driven)**: PR 本文に `Closes/Fixes/Resolves #<N>`、タイトル先頭に `[#<N>] `、ブランチ名に `<N>` トークン、OPEN な Issue であり `issue.created_at <= pr.created_at` であること（`dependabot[bot]` は免除）。
- **Gate B (受入基準完了)**: 紐付け Issue に 1 件以上の受入基準チェックボックスがあり未完了 0 件、PR 本文のチェックリストも未完了 0 件であること。
- **Gate C (SDD)**: `src/`, `app/`, `components/`, `lib/`, `design_system/`, `scripts/`, `.github/workflows/` の変更時は `docs/**/*.md` の仕様書更新を含むこと。
- **Gate D (TDD)**: `src/`, `app/`, `components/`, `lib/`, `scripts/` の実行コード（`.ts/.tsx/.js/.jsx/.mjs/.cjs/.py`）または `.github/workflows/*.yml` 変更時は、`tests/**` または `*.test.*` / `*.spec.*` の追加・更新を含むこと。

---

## 5. 外部連携シークレット・ツール設定

以下のシークレットを設定すると、外部品質ゲートおよび GCP 本番デプロイが完全自動で稼働します（未設定時は CI をブロックせず安全にスキップします）。

1. **GCP WIF / Project / IAP**: `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `GCP_PROJECT_ID` (既定: `sumifu`), `TF_VAR_ALLOWED_GOOGLE_EMAILS`（JSON 配列形式、例: `["user@example.com"]`）, `TF_VAR_IAP_OAUTH_CLIENT_ID`, `TF_VAR_IAP_OAUTH_CLIENT_SECRET`（個人 GCP プロジェクトのカスタム OAuth クライアントを `google_iap_settings` で IAP へ紐付け。デプロイ SA に `roles/iap.settingsAdmin` が必要）
2. **SonarCloud**: `SONAR_TOKEN`（プロジェクト `AnaharaYasuo_realestate_viewer` / 組織 `anaharayasuo`）
3. **Snyk**: `SNYK_TOKEN`
4. **CodeRabbit**: GitHub App の対象リポジトリに `AnaharaYasuo/realestate_viewer` を追加

---

## 6. Stitch-First デザイン変更強制フック (`pre-push`)

UI・デザイン変更（`src/app/**`, `src/components/**`, `design_system/**`, `DESIGN.md`）を行う際は、実装前に Google Stitch（プロジェクト `16852926640442223814`）のワイヤーフレームを更新し、`design_system/stitch_sync.json` に同期記録を残すことを必須とする。

- **機械強制箇所**: `.githooks/pre-push` および `.agents/scripts/hook_guard.py` から `scripts/stitch_guard.py` を呼び出し、UI 関連ファイルに変更があるにもかかわらず `design_system/stitch_sync.json` が未更新のブランチは `git push` を拒否する。
- **非ビジュアル変更の明示除外**: 見た目・レイアウト変更を伴わないロジック修正のみの場合は、コミットメッセージに `[no-ui-change]` を付与するか `SKIP_STITCH_CHECK=1` を指定してスキップできる。

---

## 7. CI 重複キャンセル・先行 PR 待機ゲート・ローカル事前チェック (Issue #91)

- **PR 重複実行キャンセル**: `test.yml`, `sonar.yml`, `security-scan.yml`, `codeql.yml` に `concurrency`（`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`）を設定し、修正 Push 時の古い PR 実行を自動キャンセルする（`production` への push 実行はキャンセルしない）。
- **先行 PR 待機ゲート (`wait-for-ahead-pr`, `strict: true` 維持)**: `master` ブランチ保護の `strict: true` を維持したまま、アクティブな先行 PR（PR 番号が若く Draft／Bot でない直近 15 分以内更新の PR）が存在する間は `test.yml` の後続テストを最大 20 分待機し、待機中に `master` が更新された場合は無駄なテスト実行を省略して最新 `master` の取り込みを促す。
- **高失敗率チェックのローカル事前検証 (`scripts/ci/local_pre_push_check.py`)**: `.githooks/pre-commit`（`--staged` モード）、`.githooks/pre-push`、および Agent PreToolUse Hook（`.agents/scripts/hook_guard.py` の `git commit` / `git push` 両タイミング）から機械的に強制実行し、以下をローカルで Fail-Fast 検知する (Issue #91, #106, #115)：
  1. **SDD / TDD 差分検証**（`docs/**/*.md` および `tests/**` 更新漏れ、`pre-push` 時）
  2. **SonarSource 公式 `eslint-plugin-sonarjs` (`eslint.config.mjs`)**: TS/TSX/JS に対し公式ルール（`sonarjs/cognitive-complexity <= 15`［S3776］、`no-nested-conditional`［S3358］、`no-collapsible-if`［S1066］、`no-duplicated-branches`［S1871］、`no-identical-functions`［S4144］、`no-all-duplicated-branches`［S3923］、`no-redundant-boolean`［S1125］）を強制実行（`node_modules` 未導入環境のみ軽量チェッカーにフォールバック）
  3. **公式 SonarQube CLI (`sonar analyze secrets`)**: 認証済み環境（`SONARQUBE_CLI_TOKEN` / `SONAR_TOKEN` / `~/.config/sonar/token`）でシークレット混入を自動ブロック
  4. **VS Code SonarLint Connected Mode (`.vscode/settings.json`)**: `organization: anaharayasuo` / `projectKey: AnaharaYasuo_realestate_viewer` へ接続設定済み

---

## 8. 依存関係キャッシュ最適化 (Issue #139)

- `.github/workflows/test.yml` の `app-tests` ジョブにある `actions/setup-node@v7` で `cache: 'npm'` および `cache-dependency-path: package-lock.json` を有効化し、毎回の依存ダウンロード時間を削減する。
- `tests/ci/test_test_workflow_cache.py` にてキャッシュ設定が維持されていることを機械的に検証する。
