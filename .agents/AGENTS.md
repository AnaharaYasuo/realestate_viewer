# Agent Principles (realestate_viewer)
Align with realestate_crawler. Mandatory order: Issue -> branch `<type>-<N>-<slug>` in `.worktrees/` -> PR `[#N]` + `Closes #N` -> master -> production.
- Policy: [.agents/policies/branch_and_release_policy.md](policies/branch_and_release_policy.md)
- Mechanical guard: `.agents/hooks.json` -> `.agents/scripts/hook_guard.py` (branch naming, PR/Issue match, no direct push to production, no Docker Desktop GUI).
- Local git hooks: `git config core.hooksPath .githooks`.
- Default branch: `master`. Task done only after merge to `production`.
