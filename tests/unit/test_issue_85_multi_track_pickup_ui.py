import json
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


class TestIssue85MultiTrackPickupUi(unittest.TestCase):
    def test_types_define_four_volume_zone_tracks_and_metadata(self):
        src = (REPO_ROOT / "src/types/estatescope.ts").read_text(encoding="utf-8")
        for tok in (
            "PickupTrackId",
            "PICKUP_TRACK_ORDER",
            "PICKUP_TRACK_META",
            "'asset_bargain'",
            "'high_cf'",
            "'sekisan_over'",
            "'price_drop'",
            "pickupTracks?: PickupTrackId[]",
            "primaryPickupTrack?: PickupTrackId | null",
            "pickupTrackCounts?: Partial<Record<PickupTrackId, number>>",
            "TrackFilterSettings",
        ):
            self.assertIn(tok, src)

    def test_normalizer_preserves_pickup_tracks_and_legacy_fallback(self):
        src = (REPO_ROOT / "src/lib/api/normalizer.ts").read_text(encoding="utf-8")
        self.assertIn("normalizePickupTracks", src)
        self.assertIn("out.push('asset_bargain')", src)
        self.assertIn("pickupTracks:", src)
        self.assertIn("primaryPickupTrack:", src)

    def test_triage_renders_track_selector_bar_and_multi_track_badges(self):
        src = (REPO_ROOT / "src/app/(investor)/triage/page.tsx").read_text(encoding="utf-8")
        for tok in (
            "pickupTrackFilter",
            "dailyPickTrackCounts",
            "PICKUP_TRACK_ORDER",
            "PICKUP_TRACK_META",
            "戦略トラック別日次ピックアップ切替",
            "日次目玉ピックアップ詳細鑑定",
            "min-h-[44px]",
        ):
            self.assertIn(tok, src)

    def test_filters_page_includes_strategy_tracks_section_and_patch(self):
        src = (REPO_ROOT / "src/app/(investor)/settings/filters/page.tsx").read_text(encoding="utf-8")
        for tok in (
            "戦略トラック別ピックアップ設定（4大ボリュームゾーン）",
            "DEFAULT_TRACK_SETTINGS",
            "updateTrackField",
            "tracksPatch",
            "min_net_yield_apartment_pct",
            "min_sekisan_ratio_pct",
            "min_price_drop_count",
            "hypothetical_bid_discount_pct",
        ):
            self.assertIn(tok, src)

    def test_docs_and_stitch_manifest_reflect_multi_track_expansion(self):
        doc = (REPO_ROOT / "docs/external_design/estatescope_v2_hybrid_ui_external_design.md").read_text(encoding="utf-8")
        self.assertIn("4大投資家ペルソナ・マルチトラック日次目玉ピックアップ", doc)
        manifest = json.loads((REPO_ROOT / "design_system/stitch_sync.json").read_text(encoding="utf-8"))
        self.assertIn("Issue #85", manifest.get("last_change_summary", ""))


if __name__ == "__main__":
    unittest.main()
