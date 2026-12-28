"""Unit tests for Issue #34 category-specific extended numeric thresholds UI."""

from __future__ import annotations

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue34CategoryThresholdsUi(unittest.TestCase):
    def test_types_include_all_12_extended_fields(self) -> None:
        src = (ROOT / "src/types/estatescope.ts").read_text(encoding="utf-8")
        for key in (
            "max_units",
            "min_area_per_unit_m2",
            "max_area_per_unit_m2",
            "min_gross_yield_pct",
            "max_gross_yield_pct",
            "max_building_age_years",
            "min_area_m2",
            "max_area_m2",
            "min_land_area_m2",
            "max_land_area_m2",
            "max_monthly_fixed_cost_yen",
            "min_maguchi_m",
        ):
            self.assertIn(key, src)

    def test_filters_page_renders_extended_category_thresholds(self) -> None:
        src = (ROOT / "src/app/(investor)/settings/filters/page.tsx").read_text(encoding="utf-8")
        self.assertIn("種別ごとの詳細数値しきい値", src)
        self.assertIn("1戸あたり面積下限", src)
        self.assertIn("管理費＋修繕積立金上限", src)
        self.assertIn("間口下限 (min_maguchi_m)", src)


if __name__ == "__main__":
    unittest.main()
