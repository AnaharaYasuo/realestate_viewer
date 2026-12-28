# realestate_viewer (EstateScope UI)

[`AnaharaYasuo/realestate_crawler`](https://github.com/AnaharaYasuo/realestate_crawler) と対になる、**EstateScope フロントエンド / ビューア UI** 専用リポジトリです。

---

## アーキテクチャ境界（`realestate_crawler` との責務分離）

| リポジトリ | 責務 | 契約境界 |
|---|---|---|
| `AnaharaYasuo/realestate_crawler` | 物件クロール、ML 価格推定（P10 割安度）、API 提供（`/api/viewer/*`, `/api/evaluation/*`） | OpenAPI 3.0 (`docs/api/openapi.yaml`) |
| **`AnaharaYasuo/realestate_viewer`**（本リポジトリ） | EstateScope UI（v2 ハイブリッド日次フィード全 8 画面、3種ロール UI、DADS デザインシステム） | OpenAPI 3.0 クライアントとして疎結合連携 |

---

## デザイン・設計ドキュメント（SSOT）

- **AI 共通デザイン仕様**: [`DESIGN.md`](DESIGN.md)（デジタル庁デザインシステム DADS v2.18.5 不変制約に完全準拠）
- **v2 ハイブリッド UI 外部設計書（全 8 画面・3種ロール）**: [`docs/external_design/estatescope_v2_hybrid_ui_external_design.md`](docs/external_design/estatescope_v2_hybrid_ui_external_design.md)
- **機械可読デザイントークン**: [`design_system/estatescope_dads_tokens.json`](design_system/estatescope_dads_tokens.json)
- **CSS / Tailwind v4 テーマ**: [`design_system/estatescope_dads_theme.css`](design_system/estatescope_dads_theme.css)
- **Google Stitch プロトタイプ（v2 正本）**: https://stitch.google.com/projects/16852926640442223814
- **Figma ワイヤーフレーム（旧 v1 参照・保全）**: https://www.figma.com/design/5mz0A5nzt3RctsNkGUNYeJ

---

## 3種ロールモデル概要

1. **ゲスト（Public / 未ログイン）**: 公開物件フィード、本日の市況ブリーフィング、P10 割安度、事前計算済み AI 要点、相場観マップの閲覧＋一時フィルタのみ
2. **一般会員（Member / ログイン）**: ゲスト機能＋「マイ条件プリセット（マイチャンネル）」保存＆「お気に入り」端末同期
3. **オーナー（Owner）**: 上記＋ Split Inbox 3択仕分け（`未確認 / 検討中 / 値下げ待ち / 見送り` の4状態厳守）、異常値隔離、融資・30:35:35 税務プロファイル試算、即席 URL 診断、買い付け候補の比較・決裁ボード（銀行打診 PDF/Excel 出力）、分離済み `設定 > システム・管理者`

---

## CI・ガバナンス・セキュリティ体制

`realestate_crawler` と同一の品質ゲートおよび二段階リリース（`main` → `production`）を採用しています。詳細は [`docs/operations/ci_governance_design.md`](docs/operations/ci_governance_design.md) を参照してください。

- **Issue / SDD / TDD 4-Gate**: `issue-gate.yml`（Issue 先行起票・受入基準完了・仕様書更新・テスト更新を機械検証）
- **パスフィルター付きテスト**: `test.yml`（`DESIGN.md` / `docs/**` のみの変更時は不要なアプリテストをスキップ通過）
- **多層セキュリティスキャン**: CodeQL (`javascript-typescript`, `actions`), Trivy (SCA & IaC), Semgrep (SAST), SonarCloud, Snyk（日次/手動）
- **レビュー・会話解決ゲート**: `review-gate.yml` + `.coderabbit.yaml`（`DESIGN.md` / `**/*.md` 除外）
- **二段階リリースゲート**: `production-gate.yml`（`main` からのみマージ許可）+ `auto-release-pr.yml`


## 開発環境セットアップ (運用ルール)
- `git config core.hooksPath .githooks` を実行する (Issue番号なしブランチの push を拒否)。
- ブランチは `<type>-<issue_num>-<slug>`。詳細: [.agents/policies/branch_and_release_policy.md](.agents/policies/branch_and_release_policy.md)
