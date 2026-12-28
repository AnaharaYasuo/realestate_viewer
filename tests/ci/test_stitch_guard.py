"""Unit tests for scripts/stitch_guard.py and Stitch-First pre-push hook."""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GUARD_PATH = ROOT / "scripts" / "stitch_guard.py"
_spec = importlib.util.spec_from_file_location("stitch_guard", GUARD_PATH)
assert _spec is not None and _spec.loader is not None
stitch_guard = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(stitch_guard)


class TestStitchGuard(unittest.TestCase):
    def test_manifest_is_valid(self) -> None:
        ok, msg = stitch_guard.validate_manifest(ROOT / "design_system" / "stitch_sync.json")
        self.assertTrue(ok, msg)

    def test_blocks_ui_change_without_stitch_sync(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=["src/app/(investor)/settings/page.tsx"],
            commit_messages="[#30] feat: update preset switcher",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="",
        )
        self.assertFalse(ok)
        self.assertIn("Stitch-First policy violation", msg)

    def test_allows_ui_change_with_stitch_sync(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=[
                "src/app/(investor)/settings/page.tsx",
                "design_system/stitch_sync.json",
            ],
            commit_messages="[#30] feat: update preset switcher",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="",
        )
        self.assertTrue(ok, msg)

    def test_allows_non_ui_changes(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=[
                "src/app/api/health/route.ts",
                "scripts/stitch_guard.py",
                "tests/ci/test_stitch_guard.py",
            ],
            commit_messages="[#29] chore: add guard",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="",
        )
        self.assertTrue(ok, msg)

    def test_allows_explicit_no_ui_change_marker(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=["src/components/investor/InvestorProvider.tsx"],
            commit_messages="[#31] fix: state bug [no-ui-change]",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="",
        )
        self.assertTrue(ok, msg)

    def test_allows_skip_env(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=["src/components/investor/InvestorShell.tsx"],
            commit_messages="wip",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="1",
        )
        self.assertTrue(ok, msg)

    def test_pre_push_hook_invokes_stitch_guard(self) -> None:
        hook_text = (ROOT / ".githooks" / "pre-push").read_text(encoding="utf-8")
        self.assertIn("scripts/stitch_guard.py", hook_text)


if __name__ == "__main__":
    unittest.main()
