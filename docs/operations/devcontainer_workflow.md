# Docker Dev Container 開発・運用手順（ホスト Python 不要）

ホスト（Windows）へ Python をインストールせず、編集〜テスト〜`.githooks/pre-push`（`scripts/stitch_guard.py`）〜`git push`〜`gh` 操作までを Docker コンテナ内で完結させるための手順書。

## 構成ファイル
- `.devcontainer/Dockerfile`: `node:22-alpine` ベース、非 root (`node`)、Node 22 / Python 3 / `py3-yaml` / Git (`relativeworktrees`・`core.autocrlf=true`・`safe.directory`) / GitHub CLI (`gh auth git-credential`)
- `.devcontainer/devcontainer.json`: VS Code / Antigravity Dev Container 定義
- `docker-compose.dev.yml`: `realestate-viewer-dev` コンテナ定義（ワークスペース `/workspace` マウント・ポート 3000）
- `scripts/dev-exec.mjs`: Windows ExecutionPolicy に影響されない Node.js ランチャー（Docker 未起動時はヘッドレスバックエンド `com.docker.backend.exe -with-frontend=false` のみを起動し、GUI は起動しない。`GH_TOKEN` は平文保存せずランタイム環境変数として注入）

## 使い方
### 1. VS Code / Antigravity Dev Containers から開く
コマンドパレットから **Dev Containers: Reopen in Container** を実行。`postCreateCommand` で `core.hooksPath .githooks` と `worktree.useRelativePaths true` が自動適用される。

### 2. CLI / エージェントからコンテナ内コマンドを実行する
Docker が停止している場合も、`scripts/dev-exec.mjs` が自動的にヘッドレスバックエンド（`com.docker.backend.exe -with-frontend=false -WindowStyle Hidden`）のみを起動する（GUI は起動しない）。`GH_TOKEN` はホストの `gh auth token` からメモリ上でのみ注入される。

```powershell
# Stitch マニフェスト検証 & Python テスト実行
node scripts/dev-exec.mjs -- python3 scripts/stitch_guard.py --verify-manifest .
node scripts/dev-exec.mjs -- python3 -m unittest discover -s tests/ci
node scripts/dev-exec.mjs -- python3 -m unittest discover -s tests/unit

# worktree 内でのテスト・コミット・git push（.githooks/pre-push 正規通過）
node scripts/dev-exec.mjs --worktree <branch-name> -- python3 scripts/stitch_guard.py --verify-manifest .
node scripts/dev-exec.mjs --worktree <branch-name> -- git push -u origin <branch-name>
```

## Worktree 相対パス互換
Windows ホストと Linux コンテナ間で `.worktrees/<branch>` を相互利用するため、リポジトリ設定で `worktree.useRelativePaths = true` を有効にする。既存 worktree が絶対パスで作成されている場合はホスト側で `git worktree repair --relative-paths` を実行する。
