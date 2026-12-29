<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.
https://ai.studio/apps/05e58f0a-386f-4f7c-9939-95fed19f6548

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Dev Container (Host Python-Free / Headless Docker)

Python テスト・`scripts/stitch_guard.py`・`.githooks/pre-push` を伴う `git push` は、ホストに Python を入れずヘッドレス Docker コンテナ経由で実行できます（詳細: [docs/operations/devcontainer_workflow.md](docs/operations/devcontainer_workflow.md)）。

```powershell
# Stitch 検証・Python テスト
node scripts/dev-exec.mjs -- python3 scripts/stitch_guard.py --verify-manifest .
node scripts/dev-exec.mjs -- python3 -m unittest discover -s tests/ci
node scripts/dev-exec.mjs -- python3 -m unittest discover -s tests/unit

# worktree 内から git push（.githooks/pre-push 正規通過）
node scripts/dev-exec.mjs --worktree <branch-name> -- git push -u origin <branch-name>
```
