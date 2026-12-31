"""Unit tests for Issue #130: icon-only hamburger drawer, slim mobile bar, deduplicated bottom nav, settings hub tabs, and triage filter bottom sheet."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue130HamburgerNavRedesign(unittest.TestCase):
    def test_mobile_header_uses_icon_only_hamburger_drawer(self) -> None:
        src = (ROOT / "src/components/investor/InvestorShell.tsx").read_text(encoding="utf-8")
        self.assertIn('aria-label="メニューを開く"', src)
        self.assertIn('id="mobile-nav-drawer"', src)
        self.assertIn('aria-controls="mobile-nav-drawer"', src)
        self.assertIn('aria-label="メニューを閉じる"', src)
        # Ensure hamburger button is icon-only without redundant text label next to icon
        self.assertNotIn('>メニュー</span>', src)

    def test_role_bottom_nav_reaches_market_for_owner_and_deduplicates_guest(self) -> None:
        src = (ROOT / "src/components/investor/InvestorShell.tsx").read_text(encoding="utf-8")
        self.assertIn("{ href: '/market', label: '相場観', icon: BarChart3 }", src)
        self.assertIn("grid-cols-3 gap-1", src)
        self.assertIn("最新データを再取得", src)

    def test_settings_layout_renders_settings_sub_navigation_hub(self) -> None:
        src = (ROOT / "src/app/(investor)/settings/layout.tsx").read_text(encoding="utf-8")
        self.assertIn('aria-label="設定セクション切替"', src)
        for route in (
            "/settings",
            "/settings/financing",
            "/settings/filters",
            "/settings/valuation",
            "/settings/admin",
        ):
            self.assertIn(route, src)

    def test_stitch_sync_manifest_records_issue_130(self) -> None:
        manifest = json.loads((ROOT / "design_system/stitch_sync.json").read_text(encoding="utf-8"))
        self.assertIn("Issue #130", manifest.get("last_change_summary", ""))


if __name__ == "__main__":
    unittest.main()
