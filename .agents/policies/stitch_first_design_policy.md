# Stitch-First デザイン変更ポリシー (realestate_viewer)

## 原則 (不可逆順序)
UI・画面レイアウト・デザインシステムを変更する場合は、**フロントエンド実装より先に Google Stitch のワイヤーフレームを変更する**ことを必須とする。

1. **対象プロジェクト（SSOT）**:
   - Google Stitch Project ID: `16852926640442223814`
   - URL: `https://stitch.google.com/projects/16852926640442223814`
2. **必須フロー**:
   1. 変更対象画面（または新規状態・空状態など）を Google Stitch 上で先に更新・生成する。
   2. 更新した Stitch 画面の ID・タイトル・更新内容・更新日時を `design_system/stitch_sync.json` に記録する。
   3. ワイヤーフレーム確定後、フロントエンド実装（`src/app/**`, `src/components/**`, `design_system/**` 等）を行う。
3. **機械的強制（プッシュ時フック）**:
   - `.githooks/pre-push` および `.agents/scripts/hook_guard.py` が `scripts/stitch_guard.py` を実行する。
   - UI 関連ファイル（`src/app/**`, `src/components/**`, `design_system/*.css`, `design_system/*.json`（`stitch_sync.json` 除く）, `DESIGN.md`）に変更が含まれるのに、`design_system/stitch_sync.json` が同一ブランチで更新されていない場合、**`git push` をエラーで拒否する**。
4. **明示的除外（見た目変更を伴わないロジック修正のみ）**:
   - API 通信や内部状態バグ修正など、UI・レイアウト変更を一切伴わない変更に限り、コミットメッセージに `[no-ui-change]` を含めるか、実行時に `SKIP_STITCH_CHECK=1` を指定することでスキップできる。
