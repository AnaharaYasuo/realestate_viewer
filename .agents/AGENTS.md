# Agent Principles (realestate_viewer)
Align with realestate_crawler. Mandatory order: Issue -> branch `<type>-<N>-<slug>` in `.worktrees/` -> PR `[#N]` + `Closes #N` -> master -> production.
- Policy: [.agents/policies/branch_and_release_policy.md](policies/branch_and_release_policy.md), [.agents/policies/stitch_first_design_policy.md](policies/stitch_first_design_policy.md)
- Stitch-First rule: UI/design changes (`src/app/**`, `src/components/**`, `design_system/**`, `DESIGN.md`) MUST update Google Stitch (`16852926640442223814`) wireframes first and record the sync in `design_system/stitch_sync.json` before push (enforced by `.githooks/pre-push` & `scripts/stitch_guard.py`).
- Mechanical guard: `.agents/hooks.json` -> `.agents/scripts/hook_guard.py` (branch naming, PR/Issue match, Stitch-First sync check, no direct push to production, no Docker Desktop GUI).
- Local git hooks: `git config core.hooksPath .githooks`.
- Headless Docker Dev Container (No host Python): Run `python3`, Stitch/CI/unit tests, and `git push` (with `.githooks/pre-push`) inside the devcontainer via `node scripts/dev-exec.mjs [--worktree <branch>] -- <cmd>` (auto-starts headless Docker backend `com.docker.backend.exe -with-frontend=false`, never launches GUI). Details: [docs/operations/devcontainer_workflow.md](../docs/operations/devcontainer_workflow.md).
- Default branch: `master`. Task done only after merge to `production`.
