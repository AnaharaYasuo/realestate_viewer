"""Unit tests for Issue #136: /triage featured picks carousel, mobile filter bottom sheet, deduplicated mobile favorites tab, and cognitive complexity refactor."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import local_pre_push_check  # noqa: E402


class TestIssue136TriageCarouselAndSheet(unittest.TestCase):
    def test_triage_renders_featured_carousel_and_mobile_filter_bottom_sheet(self) -> None:
        src = (ROOT / "src/app/(investor)/triage/page.tsx").read_text(encoding="utf-8")
        self.assertIn('aria-label="本日の注目お宝"', src)
        self.assertIn('aria-label="絞り込み・並び替えシート"', src)
        self.assertIn("hideOnMobileDuplicate", src)

    def test_triage_functions_all_respect_sonar_cognitive_complexity_limit(self) -> None:
        path = ROOT / "src/app/(investor)/triage/page.tsx"
        violations = local_pre_push_check.check_ts_complexity_text(
            path.read_text(encoding="utf-8"),
            "src/app/(investor)/triage/page.tsx",
        )
        self.assertEqual(violations, [], f"Complexity violations found: {violations}")

    def test_stitch_sync_and_external_design_record_issue_136(self) -> None:
        manifest = json.loads((ROOT / "design_system/stitch_sync.json").read_text(encoding="utf-8"))
        self.assertIn("Issue #136", manifest.get("last_change_summary", ""))
        doc = (
            ROOT / "docs/external_design/estatescope_v2_hybrid_ui_external_design.md"
        ).read_text(encoding="utf-8")
        self.assertIn("Issue #136", doc)


if __name__ == "__main__":
    unittest.main()
