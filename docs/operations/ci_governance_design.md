# CI ガバナンス・品質・セキュリティゲート仕様書 (`realestate_viewer`)

本ドキュメントは、`AnaharaYasuo/realestate_viewer` における CI チェック、セキュリティスキャン、レビューゲート、および二段階リリース（`main` → `production`）体制の正本仕様書です。  
バックエンドリポジトリ `AnaharaYasuo/realestate_crawler` と同一の品質・ガバナンス水準を維持しつつ、フロントエンド／デザインシステム運用に最適化しています。

---

## 1. ブランチ運用と二段階リリース

| ブランチ | 役割 | マージ元制限 | 主な保護ルール |
| :--- | :--- | :--- | :--- |
| `main` | 開発統合（デフォルト） | 作業ブランチ（Issue 紐付け必須） | 必須ステータスチェック厳格化 (`strict: true`)、`enforce_admins: true`、未解決会話スレッド 0 件必須、強制プッシュ／削除禁止 |
| `production` | 本番リリース | **`main` ブランチのみ** | `Verify Source Branch is main` 必須、`enforce_admins: true`、強制プッシュ／削除禁止 |

- `main` へのマージ後、`.github/workflows/auto-release-pr.yml` が `main` → `production` の Release PR を自動作成・同期し、Auto-merge を有効化します。
- `main` 以外のブランチから `production` へ直接作成された PR は `.github/workflows/production-gate.yml` により即座に自動クローズされます。

---

## 2. CI ワークフロー一覧とパスフィルター設計

`DESIGN.md`・`README.md`・`docs/**/*.md` のみのドキュメント／デザイン記述変更では、不要なアプリビルド・テスト・SonarCloud 解析を実行せず高速にスキップ通過させる設計を厳守します。

| ワークフロー | 必須チェック名 | トリガー | `DESIGN.md` / `docs/**` のみの変更時 | 役割 |
| :--- | :--- | :--- | :--- | :--- |
| `issue-gate.yml` | `Verify GitHub Issue Association` | PR (`main`) | Issue 紐付け・受入基準のみ高速検証（SDD/TDD 不要） | Issue 先行起票・タイトル `[#N]`・ブランチ名・受入基準・SDD・TDD の 4-Gate 検証 |
| `test.yml` | `test` | PR (`main`), push (`production`) | **アプリテストをスキップし即座に成功** | `dorny/paths-filter` により `scripts/ci/**` 変更時は CI 単体テスト、アプリコード変更時は `lint`/`typecheck`/`test`/`build` を実行 |
| `codeql.yml` | `CodeQL Scan (actions)` / `CodeQL Scan (javascript-typescript)` | PR (`main`), 週次 | `actions` のみ軽量実行（JS/TS ファイル未配置時は安全スキップ） | GitHub CodeQL による静的解析・SARIF 登録 |
| `security-scan.yml` | `Trivy Security Scan (SCA & IaC)` / `Semgrep SAST Scan (TypeScript/React)` | PR (`main`) | Trivy はリポ全体軽量走査、Semgrep は対象コード存在時のみ実行 | 依存脆弱性・設定不備（HIGH/CRITICAL）・OWASP/React SAST 検査 |
| `sonar.yml` | `SonarCloud Scan` | PR (`main`) | **スキップ通過（解析しない）** | アプリコード変更時かつ `SONAR_TOKEN` 設定時に SonarCloud Quality Gate 検証 |
| `snyk.yml` | `Snyk Daily Security Scan` | 日次 (09:00 JST) / 手動 | PR 時実行なし | Free プラン月間上限遵守のため日次・手動のみ Snyk OSS + Snyk Code を実行 |
| `review-gate.yml` | `Verify All Review Conversations Resolved` | PR / レビュー / 対象ワークフロー完了 | 実行（レビュー会話解決＋セキュリティ完了確認） | 未解決会話・未完了チェックボックス・`CHANGES_REQUESTED`・CodeRabbit・セキュリティスキャン・Code Scanning アラートを包括判定 |
| `production-gate.yml` | `Verify Source Branch is main` | PR (`production`) | — | `production` への直接 PR を拒否・自動クローズ |
| `auto-release-pr.yml` | `Ensure Production Release PR` | push (`main`) | — | `main` → `production` の Release PR 自動作成・Auto-merge 有効化 |

---

## 3. 4-Gate ガバナンス規約 (`scripts/ci/ci_governance_gate.py`)

- **Gate A (Issue-Driven)**: PR 本文に `Closes/Fixes/Resolves #<N>`、タイトル先頭に `[#<N>] `、ブランチ名に `<N>` トークン、OPEN な Issue であり `issue.created_at <= pr.created_at` であること（`dependabot[bot]` は免除）。
- **Gate B (受入基準完了)**: 紐付け Issue に 1 件以上の受入基準チェックボックスがあり未完了 0 件、PR 本文のチェックリストも未完了 0 件であること。
- **Gate C (SDD)**: `src/`, `app/`, `components/`, `lib/`, `design_system/`, `scripts/`, `.github/workflows/` の変更時は `docs/**/*.md` の仕様書更新を含むこと。
- **Gate D (TDD)**: `src/`, `app/`, `components/`, `lib/`, `scripts/` の実行コード（`.ts/.tsx/.js/.jsx/.mjs/.cjs/.py`）または `.github/workflows/*.yml` 変更時は、`tests/**` または `*.test.*` / `*.spec.*` の追加・更新を含むこと。

---

## 4. 外部連携シークレット・ツール設定

以下の任意シークレット／GitHub App を有効化すると、すべての外部品質ゲートが完全自動で稼働します（未設定時は CI をブロックせず安全にスキップします）。

1. **SonarCloud**: GitHub Secret `SONAR_TOKEN` を設定し、SonarCloud 側でプロジェクト `AnaharaYasuo_realestate_viewer`（組織 `anaharayasuo`）を紐付け。
2. **Snyk**: GitHub Secret `SNYK_TOKEN` を設定（日次・手動スキャンで自動利用）。
3. **CodeRabbit**: GitHub App の対象リポジトリに `AnaharaYasuo/realestate_viewer` を追加（`.coderabbit.yaml` で `DESIGN.md` と `docs/**` を自動除外済み）。
