"""Unit tests for Issue #76: /triage IA redesign, 47-prefecture filter, sidebar purification, and /settings/admin health dashboard."""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue76TriageIaRedesign(unittest.TestCase):
    def test_prefectures_module_covers_all_47_prefectures_including_aichi(self) -> None:
        src = (ROOT / "src/lib/domain/prefectures.ts").read_text(encoding="utf-8")
        prefs = re.findall(r"'([^']+(?:都|道|府|県))'", src)
        self.assertEqual(len(prefs), 47)
        self.assertEqual(len(set(prefs)), 47)
        self.assertIn("愛知県", prefs)
        self.assertEqual(prefs[0], "北海道")
        self.assertEqual(prefs[-1], "沖縄県")

    def test_triage_uses_two_tier_parent_tabs_and_unified_condition_lens(self) -> None:
        src = (ROOT / "src/app/(investor)/triage/page.tsx").read_text(encoding="utf-8")
        # Parent tabs & unified lens
        self.assertIn('role="tablist"', src)
        self.assertIn('aria-label="条件レンズ"', src)
        self.assertIn("OFFICIAL_LENS_CHANNELS", src)
        self.assertIn("PREFECTURE_REGION_GROUPS", src)
        self.assertIn("AI S/Aのみ", src)
        # Old clutter removed from /triage
        self.assertNotIn("本日のオーナー朝ブリーフィング", src)
        self.assertNotIn("MOBILE_CHANNELS", src)
        self.assertNotIn("ownerTab === 'quarantined'", src)
        self.assertNotIn("Split Inboxへ戻る", src)

    def test_investor_provider_syncs_preset_lens_with_active_profile_and_summary(self) -> None:
        src = (ROOT / "src/components/investor/InvestorProvider.tsx").read_text(encoding="utf-8")
        self.assertIn("if (ch.type === 'preset')", src)
        self.assertIn("setActiveProfileId(ch.id)", src)
        self.assertIn("dailyPicksCount: dailyPicks.length", src)
        self.assertIn("todayDailyPicksCount", src)
        self.assertIn("latestSlackNotifiedAt", src)

    def test_sidebar_purified_to_navigation_and_settings_with_quarantine_badge(self) -> None:
        src = (ROOT / "src/components/investor/InvestorShell.tsx").read_text(encoding="utf-8")
        self.assertNotIn("OFFICIAL_CHANNELS", src)
        self.assertNotIn("OWNER_TRIAGE_BOXES", src)
        self.assertNotIn("トリアージ箱（4状態）", src)
        self.assertIn("隔離 {summary.quarantinedAnomalyCount}", src)

    def test_admin_page_hosts_relocated_ops_health_dashboard(self) -> None:
        src = (ROOT / "src/app/(investor)/settings/admin/page.tsx").read_text(encoding="utf-8")
        for token in (
            "本日のクロール・配信ヘルス",
            "最終同期時刻",
            "本日配信（日次割安）",
            "AI評価 S / A 候補",
            "異常値隔離（Quarantine）",
            "運用ヘルス・異常値",
        ):
            self.assertIn(token, src)

    def test_stitch_sync_manifest_records_issue_76_tokens(self) -> None:
        manifest = json.loads((ROOT / "design_system/stitch_sync.json").read_text(encoding="utf-8"))
        self.assertIn("Issue #76", manifest.get("last_change_summary", ""))
        admin_screens = [s for s in manifest["screens"] if s.get("route") == "/settings/admin"]
        self.assertEqual(len(admin_screens), 2)
        for s in admin_screens:
            self.assertIn("本日のクロール・配信ヘルス", s.get("required_tokens", []))


if __name__ == "__main__":
    unittest.main()
