"""Unit tests for Issue #58 reference master detail drawer and BFF proxy whitelisting."""

from __future__ import annotations

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue58ReferenceMasterDetail(unittest.TestCase):
    def test_reference_masters_detail_route_is_whitelisted_in_bff_proxy(self) -> None:
        route_src = (ROOT / "src/app/api/backend/[...path]/route.ts").read_text(encoding="utf-8")
        self.assertIn(r"pattern: /^viewer\/reference-masters\/[a-z0-9_]{1,64}$/", route_src)
        self.assertRegex(
            route_src,
            r"methods:\s*new Set\(\['GET'\]\),\s*pattern:\s*/\^viewer\\/reference-masters\\/\[a-z0-9_\]\{1,64\}\$/,\s*timeoutMs:\s*20_000,\s*minRole:\s*'owner'",
        )

    def test_detail_drawer_supports_dialog_a11y_search_and_pagination(self) -> None:
        drawer_src = (ROOT / "src/components/investor/ReferenceMasterDetailDrawer.tsx").read_text(encoding="utf-8")
        for token in (
            'role="dialog"',
            'aria-modal="true"',
            "Escape",
            "/api/backend/viewer/reference-masters/",
            "前へ",
            "次へ",
            "表示件数",
        ):
            self.assertIn(token, drawer_src)

    def test_valuation_page_wires_detail_button_and_drawer(self) -> None:
        page_src = (ROOT / "src/app/(investor)/settings/valuation/page.tsx").read_text(encoding="utf-8")
        self.assertIn("ReferenceMasterDetailDrawer", page_src)
        self.assertIn("詳細データを見る", page_src)
        self.assertIn("setSelectedMaster", page_src)


if __name__ == "__main__":
    unittest.main()
