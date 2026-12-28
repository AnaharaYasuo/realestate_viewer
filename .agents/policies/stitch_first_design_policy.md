# Stitch-First デザイン変更ポリシー (realestate_viewer)

## 原則 (不可逆順序)
UI・画面レイアウト・デザインシステムを変更する場合は、**フロントエンド実装より先に Google Stitch のワイヤーフレームを変更する**ことを必須とする。

1. **対象プロジェクト（SSOT）**:
   - Google Stitch Project ID: `16852926640442223814`
   - URL: `https://stitch.google.com/projects/16852926640442223814`
2. **必須フロー**:
   1. 変更対象画面（または新規状態・空状態など）を Google Stitch 上で先に更新・生成する。
   2. 更新した Stitch 画面の ID・タイトル・`route`・`source_uri`・`etag`（Stitch 実サーバー取得値）・`code_paths`・`required_tokens`・更新日時を `design_system/stitch_sync.json` に記録する（`python3 scripts/stitch_guard.py --refresh-etags` で `source_uri`/`etag` を自動同期可能）。
   3. ワイヤーフレーム確定後、フロントエンド実装（`src/app/**`, `src/components/**`, `design_system/**` 等）を行う。
3. **機械的強制（プッシュ時フック ＆ GitHub Actions CI）**:
   - `.githooks/pre-push` および `.agents/scripts/hook_guard.py` が `scripts/stitch_guard.py` を実行し、さらに `.github/workflows/test.yml` が全 PR で `python3 scripts/stitch_guard.py --verify-manifest .` を常時実行する。
   - 以下のいずれかに違反した場合、**`git push` および CI をエラーで拒否する**：
     1. UI 関連ファイルに変更があるのに `design_system/stitch_sync.json` が同一ブランチで更新されていない。
     2. `design_system/stitch_sync.json` の画面エントリに `id` / `title` / `route` / `source_uri` / `etag` / `code_paths` の欠損がある。
     3. `src/app/(investor)/**/page.tsx` に `stitch_sync.json` の `code_paths` へ未紐付けの画面が存在する。
     4. ワイヤーフレーム由来の `required_tokens`（DADS カラー・必須ラベル・ARIA ロール等）が対応実装コードから逸脱・欠落している。
   - Stitch API キー（`STITCH_API_KEY_RAW`）が利用可能な環境では `python3 scripts/stitch_guard.py --verify-remote` により、Stitch 実サーバーの `source_uri`・`etag` との完全一致も検証できる。
4. **明示的除外（見た目変更を伴わないロジック修正のみ）**:
   - API 通信や内部状態バグ修正など、UI・レイアウト変更を一切伴わない変更に限り、コミットメッセージに `[no-ui-change]` を含めるか、実行時に `SKIP_STITCH_CHECK=1` を指定することでスキップできる。
