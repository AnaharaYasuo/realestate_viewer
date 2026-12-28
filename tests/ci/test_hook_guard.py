"""Unit tests for .agents/scripts/hook_guard.py."""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

HOOK_PATH = Path(__file__).resolve().parents[2] / ".agents" / "scripts" / "hook_guard.py"
_spec = importlib.util.spec_from_file_location("hook_guard", HOOK_PATH)
assert _spec is not None and _spec.loader is not None
hook_guard = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hook_guard)


class TestHookGuard(unittest.TestCase):
    def test_denies_docker_desktop_gui(self) -> None:
        res = hook_guard.evaluate_command('Start-Process "Docker Desktop.exe"')
        self.assertEqual(res["decision"], "deny")

    def test_allows_searching_docker_desktop_string(self) -> None:
        res = hook_guard.evaluate_command('rg "Docker Desktop.exe" .agents/')
        self.assertEqual(res["decision"], "allow")

    def test_denies_branch_without_issue_number(self) -> None:
        res = hook_guard.evaluate_command("git worktree add .worktrees/foo -b feat-no-num")
        self.assertEqual(res["decision"], "deny")

    def test_allows_branch_with_issue_number(self) -> None:
        res = hook_guard.evaluate_command("git worktree add .worktrees/feat-11-ok -b feat-11-ok")
        self.assertEqual(res["decision"], "allow")

    def test_denies_direct_push_to_production(self) -> None:
        res = hook_guard.evaluate_command("git push origin production")
        self.assertEqual(res["decision"], "deny")

    def test_denies_push_without_issue_number(self) -> None:
        res = hook_guard.evaluate_command("git push origin feat/no-issue")
        self.assertEqual(res["decision"], "deny")

    def test_allows_push_with_issue_number(self) -> None:
        res = hook_guard.evaluate_command("git push -u origin chore-11-align")
        self.assertEqual(res["decision"], "allow")

    def test_pr_create_requires_matching_issue(self) -> None:
        ok = hook_guard.evaluate_command('gh pr create -t "[#11] chore: align" -b "Closes #11"')
        self.assertEqual(ok["decision"], "allow")
        bad = hook_guard.evaluate_command('gh pr create -t "chore: align" -b "no issue"')
        self.assertEqual(bad["decision"], "deny")
        rel = hook_guard.evaluate_command('gh pr create -B production -t "release: sync" -b "release"')
        self.assertEqual(rel["decision"], "allow")

    def test_terraform_workflows_wire_iap_allowed_emails(self) -> None:
        root = Path(__file__).resolve().parents[2]
        for wf in ("deploy-production.yml", "terraform-plan.yml"):
            text = (root / ".github" / "workflows" / wf).read_text(encoding="utf-8")
            self.assertIn("TF_VAR_allowed_google_emails", text)
            self.assertIn("secrets.TF_VAR_ALLOWED_GOOGLE_EMAILS", text)


if __name__ == "__main__":
    unittest.main()
