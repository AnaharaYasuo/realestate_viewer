# ブランチ運用およびリリース完了ポリシー (realestate_crawler 準拠 / viewer 版)

## 原則 (不可逆順序)
1. **Issue先行起票**: コードに触れる前に GitHub Issue を `## Acceptance Criteria` と未完了 `- [ ]` 付きで起票する (`- [x]` 先付け禁止)。
2. **ブランチ名**: `<type>-<issue_num>-<slug>` (type: feat/fix/chore/docs/refactor/test/perf/ci)。`git worktree add .worktrees/<branch> -b <branch> origin/main` で作成し、メイン作業ツリーで切り替えない。
3. **PR**: タイトル先頭 `[#<N>]`、本文 `Closes #<N>`。Issue は open かつ PR より先に作成済みで、受入基準を全て `- [x]` にしてから PR を出す。
4. **ゲート**: `.github/workflows/issue-gate.yml` が強制 (main 保護 + enforce_admins)。
5. **リリース**: `main` -> `production` の PR のみ許可 (`production-gate.yml`)。`production` へのマージ完了をもってタスク完了とする。

## ローカル強制
`git config core.hooksPath .githooks` を実行すると `.githooks/pre-push` が Issue番号なしブランチの push を拒否する (`main`/`production`/削除は除外)。
