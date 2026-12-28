"""Unit tests for scripts/stitch_guard.py and permanent Stitch wireframe verification."""

from __future__ import annotations

import importlib.util
import json
import tempfile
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

    def test_full_repository_wireframe_verification_passes(self) -> None:
        ok, msg = stitch_guard.verify_full_repository(ROOT)
        self.assertTrue(ok, msg)

    def test_blocks_ui_change_without_stitch_sync(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=["src/app/(investor)/settings/page.tsx"],
            commit_messages="[#30] feat: update preset switcher",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="",
            repo_dir=ROOT,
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
            repo_dir=ROOT,
        )
        self.assertTrue(ok, msg)

    def test_blocks_unmapped_investor_page(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=[
                "src/app/(investor)/brand-new-page/page.tsx",
                "design_system/stitch_sync.json",
            ],
            commit_messages="[#42] feat: add unmapped page",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="",
            repo_dir=ROOT,
        )
        self.assertFalse(ok)
        self.assertIn("Stitch wireframe mapping missing", msg)

    def test_blocks_wireframe_token_drift(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_root = Path(tmp)
            target = tmp_root / "src" / "app" / "(investor)" / "demo" / "page.tsx"
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("export default function Demo() { return <div />; }\n", encoding="utf-8")

            screens = [
                {
                    "id": "node_demo",
                    "title": "Demo",
                    "route": "/demo",
                    "source_uri": "screens/demo/Demo.html",
                    "etag": 'W/"123"',
                    "code_paths": ["src/app/(investor)/demo/"],
                    "required_tokens": ["#00428c", "必須ラベル"],
                }
            ]
            ok, msg = stitch_guard.verify_wireframe_tokens(tmp_root, screens)
            self.assertFalse(ok)
            self.assertIn("Stitch wireframe drift detected", msg)
            self.assertIn("#00428c", msg)

    def test_rejects_manifest_missing_etag_or_code_paths(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            manifest = Path(tmp) / "stitch_sync.json"
            manifest.write_text(
                json.dumps(
                    {
                        "project_id": stitch_guard.STITCH_PROJECT_ID,
                        "last_synced_at": "2026-12-28T15:28:00Z",
                        "screens": [
                            {
                                "id": "node_1",
                                "title": "Screen 1",
                                "route": "/triage",
                                "source_uri": "screens/a.html",
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            ok, msg = stitch_guard.validate_manifest(manifest)
            self.assertFalse(ok)
            self.assertIn("etag", msg)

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
            repo_dir=ROOT,
        )
        self.assertTrue(ok, msg)

    def test_allows_explicit_no_ui_change_marker(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=["src/components/investor/InvestorProvider.tsx"],
            commit_messages="[#31] fix: state bug [no-ui-change]",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="",
            repo_dir=ROOT,
        )
        self.assertTrue(ok, msg)

    def test_allows_skip_env(self) -> None:
        ok, msg = stitch_guard.check_stitch_sync(
            changed_files=["src/components/investor/InvestorShell.tsx"],
            commit_messages="wip",
            manifest_path=ROOT / "design_system" / "stitch_sync.json",
            skip_env="1",
            repo_dir=ROOT,
        )
        self.assertTrue(ok, msg)

    def test_pre_push_hook_and_ci_invoke_stitch_guard(self) -> None:
        hook_text = (ROOT / ".githooks" / "pre-push").read_text(encoding="utf-8")
        self.assertIn("scripts/stitch_guard.py", hook_text)
        ci_text = (ROOT / ".github" / "workflows" / "test.yml").read_text(encoding="utf-8")
        self.assertIn("scripts/stitch_guard.py --verify-manifest", ci_text)


if __name__ == "__main__":
    unittest.main()
