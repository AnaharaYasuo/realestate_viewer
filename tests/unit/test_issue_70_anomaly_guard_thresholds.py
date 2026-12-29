"""Unit tests for Issue #70 anomalyGuard.ts detection thresholds UI."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue70AnomalyGuardThresholds(unittest.TestCase):
    def test_anomaly_guard_exports_thresholds_and_five_rules(self) -> None:
        guard_src = (ROOT / "src/lib/domain/anomalyGuard.ts").read_text(encoding="utf-8")
        for token in (
            "export const ANOMALY_GUARD_THRESHOLDS",
            "export const ANOMALY_GUARD_RULES",
            "priceManMinExclusive: 50",
            "priceManMaxExclusive: 500_000",
            "predictedPriceRatioMax: 3.0",
            "predictedPriceRatioMin: 0.33",
            "dcfPriceRatioMax: 4.0",
            "sekisanRatioPctMax: 500",
            "investGrossYieldPctMax: 35",
            "investGrossYieldPctMin: 1.0",
            "id: 'price_range'",
            "id: 'predicted_price_ratio'",
            "id: 'dcf_price_ratio'",
            "id: 'sekisan_ratio'",
            "id: 'invest_gross_yield'",
        ):
            self.assertIn(token, guard_src)

    def test_admin_page_renders_detection_thresholds_for_desktop_and_mobile(self) -> None:
        page_src = (ROOT / "src/app/(investor)/settings/admin/page.tsx").read_text(encoding="utf-8")
        for token in (
            "ANOMALY_GUARD_RULES",
            "異常値の検出閾値",
            "判定項目",
            "適用対象",
            "検出閾値（隔離条件）",
            "目的・検知対象",
            "rule.thresholdLabel",
            "es-numeric",
        ):
            self.assertIn(token, page_src)

    def test_stitch_sync_manifest_records_admin_threshold_tokens(self) -> None:
        manifest = json.loads((ROOT / "design_system/stitch_sync.json").read_text(encoding="utf-8"))
        admin_screens = [
            s for s in manifest.get("screens", []) if s.get("route") == "/settings/admin"
        ]
        self.assertEqual(len(admin_screens), 2)
        for screen in admin_screens:
            tokens = screen.get("required_tokens", [])
            self.assertIn("異常値の検出閾値", tokens)
            self.assertIn("ANOMALY_GUARD_RULES", tokens)


if __name__ == "__main__":
    unittest.main()
