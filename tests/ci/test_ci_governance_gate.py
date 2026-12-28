"""Unit tests for scripts/ci/ci_governance_gate.py."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts" / "ci"))
import ci_governance_gate as gate  # noqa: E402


def _base_payload(**overrides: object) -> dict:
    payload = {
        "repo_owner": "AnaharaYasuo",
        "repo_name": "realestate_viewer",
        "pr": {
            "number": 10,
            "title": "[#1] Add CI governance",
            "body": "Closes #1\n\n- [x] Verified locally",
            "head_ref": "ci/1-setup-ci",
            "user_login": "AnaharaYasuo",
            "created_at": "2026-12-28T05:10:00Z",
        },
        "issue": {
            "exists": True,
            "number": 1,
            "state": "open",
            "is_pull_request": False,
            "created_at": "2026-12-28T05:00:00Z",
            "body": "## Acceptance Criteria\n- [x] Gate implemented\n- [x] Tests added",
        },
        "files": [
            "docs/operations/ci_governance_design.md",
            "scripts/ci/ci_governance_gate.py",
            "tests/ci/test_ci_governance_gate.py",
        ],
    }
    payload.update(overrides)
    return payload


class TestCiGovernanceGate(unittest.TestCase):
    def test_valid_pr_passes_all_four_gates(self) -> None:
        result = gate.evaluate_pr_governance(_base_payload())
        self.assertTrue(result["passed"])
        self.assertEqual(result["issue_number"], 1)
        self.assertFalse(result["auto_close"])

    def test_dependabot_is_exempt(self) -> None:
        payload = _base_payload()
        payload["pr"]["user_login"] = "dependabot[bot]"
        payload["pr"]["body"] = "Bumps action"
        result = gate.evaluate_pr_governance(payload)
        self.assertTrue(result["passed"])

    def test_design_md_and_docs_only_pass_without_tests(self) -> None:
        payload = _base_payload(files=["DESIGN.md", "README.md", "docs/external_design/spec.md"])
        result = gate.evaluate_pr_governance(payload)
        self.assertTrue(result["passed"])

    def test_missing_closing_issue_auto_closes(self) -> None:
        payload = _base_payload()
        payload["pr"]["body"] = "No issue link here"
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])
        self.assertTrue(result["auto_close"])

    def test_title_prefix_mismatch_fails(self) -> None:
        payload = _base_payload()
        payload["pr"]["title"] = "Add CI without prefix"
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])
        self.assertFalse(result["auto_close"])

    def test_branch_without_issue_number_fails(self) -> None:
        payload = _base_payload()
        payload["pr"]["head_ref"] = "feat/no-issue-token"
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])

    def test_closed_issue_auto_closes(self) -> None:
        payload = _base_payload()
        payload["issue"]["state"] = "closed"
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])
        self.assertTrue(result["auto_close"])

    def test_issue_created_after_pr_fails(self) -> None:
        payload = _base_payload()
        payload["issue"]["created_at"] = "2026-12-28T06:00:00Z"
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])

    def test_unchecked_issue_criteria_fails(self) -> None:
        payload = _base_payload()
        payload["issue"]["body"] = "- [x] Done\n- [ ] Not done"
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])

    def test_unchecked_pr_checklist_fails(self) -> None:
        payload = _base_payload()
        payload["pr"]["body"] = "Closes #1\n- [ ] Pending check"
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])

    def test_code_change_without_docs_fails_sdd(self) -> None:
        payload = _base_payload(files=["src/components/FeedCard.tsx", "src/components/FeedCard.test.tsx"])
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])
        self.assertIn("SDD Violation", result["fail_reason"])

    def test_code_change_without_tests_fails_tdd(self) -> None:
        payload = _base_payload(files=["src/components/FeedCard.tsx", "docs/external_design/ui.md"])
        result = gate.evaluate_pr_governance(payload)
        self.assertFalse(result["passed"])
        self.assertIn("TDD Violation", result["fail_reason"])

    def test_app_code_with_docs_and_co_located_test_passes(self) -> None:
        payload = _base_payload(
            files=[
                "src/components/FeedCard.tsx",
                "src/components/FeedCard.test.tsx",
                "docs/external_design/ui.md",
            ]
        )
        result = gate.evaluate_pr_governance(payload)
        self.assertTrue(result["passed"])

    def test_run_stdio_roundtrip(self) -> None:
        raw = json.dumps(_base_payload())
        verdict = json.loads(gate.run_stdio(raw))
        self.assertTrue(verdict["passed"])
        self.assertEqual(verdict["issue_number"], 1)


if __name__ == "__main__":
    unittest.main()
