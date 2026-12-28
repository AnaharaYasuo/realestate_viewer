"""Unit tests for Issue #31 UI redesign, settings separation, dual-range slider, and triage cleanup."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue31UiRedesign(unittest.TestCase):
    def test_stitch_sync_manifest_covers_all_25_screens(self) -> None:
        manifest = json.loads((ROOT / "design_system" / "stitch_sync.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["project_id"], "16852926640442223814")
        self.assertGreaterEqual(len(manifest["screens"]), 25)
        routes = {s["route"] for s in manifest["screens"]}
        for expected in ("/triage", "/market", "/decisions", "/second-opinion", "/settings", "/settings/financing", "/settings/filters", "/settings/valuation", "/settings/admin"):
            self.assertIn(expected, routes)

    def test_settings_page_focuses_on_presets_with_empty_state_and_separated_hit_card(self) -> None:
        src = (ROOT / "src/app/(investor)/settings/page.tsx").read_text(encoding="utf-8")
        self.assertIn("id=\"preset-selector\"", src)
        self.assertIn("マイ条件プリセットがまだありません", src)
        self.assertIn("テンプレートから作成", src)
        self.assertIn("aria-label=\"ヒット件数予測\"", src)
        # Financing & Admin must be removed from /settings
        self.assertNotIn("② 融資前提＆30:35:35税務", src)
        self.assertNotIn("③ 設定 &gt; システム・管理者", src)

    def test_separated_financing_and_valuation_pages_exist(self) -> None:
        fin = (ROOT / "src/app/(investor)/settings/financing/page.tsx").read_text(encoding="utf-8")
        self.assertIn("融資前提＆30:35:35税務プロファイル", fin)
        self.assertIn("OwnerOnlyGuard", fin)

        val = (ROOT / "src/app/(investor)/settings/valuation/page.tsx").read_text(encoding="utf-8")
        self.assertIn("査定・DCF・ML 計算モデル設定", val)
        self.assertIn("10年保有 DCF 理論価格モデル前提", val)
        self.assertIn("OwnerOnlyGuard", val)

    def test_filters_page_uses_dual_range_slider_for_discount_bounds(self) -> None:
        src = (ROOT / "src/app/(investor)/settings/filters/page.tsx").read_text(encoding="utf-8")
        self.assertIn("割安率の許容レンジ（下限 〜 上限・安全弁）", src)
        self.assertIn('type="range"', src)
        self.assertIn('aria-label="割安率下限 (%)"', src)
        self.assertIn('aria-label="割安率上限・安全弁 (%)"', src)

    def test_triage_page_removes_redundant_dense_row_toggle(self) -> None:
        src = (ROOT / "src/app/(investor)/triage/page.tsx").read_text(encoding="utf-8")
        self.assertNotIn("高密度行", src)

    def test_sidebar_links_all_separated_settings_routes(self) -> None:
        shell = (ROOT / "src/components/investor/InvestorShell.tsx").read_text(encoding="utf-8")
        for href in ('href="/settings"', 'href="/settings/financing"', 'href="/settings/filters"', 'href="/settings/valuation"', 'href="/settings/admin"'):
            self.assertIn(href, shell)


if __name__ == "__main__":
    unittest.main()
