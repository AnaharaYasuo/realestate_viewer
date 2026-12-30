import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue94SitePickupPercentileUi(unittest.TestCase):
    def test_types_and_defaults_include_site_top_percentile_and_is_slack_notified(self) -> None:
        types_src = (ROOT / "src/types/estatescope.ts").read_text(encoding="utf-8")
        self.assertIn("isSlackNotified?: boolean;", types_src)
        self.assertIn("site_top_percentile?: number;", types_src)

        client_src = (ROOT / "src/lib/api/client.ts").read_text(encoding="utf-8")
        self.assertGreaterEqual(client_src.count("site_top_percentile: 5.0"), 4)

    def test_normalizer_maps_is_slack_notified_and_two_tier_daily_pick(self) -> None:
        src = (ROOT / "src/lib/api/normalizer.ts").read_text(encoding="utf-8")
        self.assertIn("isSlackNotified:", src)
        self.assertIn("raw.isSlackNotified", src)

    def test_triage_displays_slack_selected_badge_for_slack_notified_items(self) -> None:
        src = (ROOT / "src/app/(investor)/triage/page.tsx").read_text(encoding="utf-8")
        self.assertIn("item.isSlackNotified", src)
        self.assertIn("🔥 Slack厳選", src)

    def test_filters_page_exposes_site_top_percentile_and_slack_quota_labels(self) -> None:
        src = (ROOT / "src/app/(investor)/settings/filters/page.tsx").read_text(encoding="utf-8")
        self.assertIn("サイト掲載 上位%（件数上限なし", src)
        self.assertIn("site_top_percentile", src)
        self.assertIn("Slack 一次選抜上限 (件)", src)
        self.assertIn("Slack 日次枠 (件)", src)

    def test_stitch_sync_and_external_design_reflect_issue_94(self) -> None:
        manifest = json.loads((ROOT / "design_system/stitch_sync.json").read_text(encoding="utf-8"))
        self.assertIn("Issue #94", manifest.get("last_change_summary", ""))
        doc = (ROOT / "docs/external_design/estatescope_v2_hybrid_ui_external_design.md").read_text(
            encoding="utf-8"
        )
        self.assertIn("Issue #94", doc)
        self.assertIn("site_top_percentile", doc)


if __name__ == "__main__":
    unittest.main()
