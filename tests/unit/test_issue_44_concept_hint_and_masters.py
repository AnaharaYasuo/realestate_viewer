"""Unit tests for Issue #44 ConceptHint explainers and reference masters visualization."""

from __future__ import annotations

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue44ConceptHintAndMasters(unittest.TestCase):
    def test_concept_hint_component_supports_keyboard_and_aria(self) -> None:
        src = (ROOT / "src/components/investor/ConceptHint.tsx").read_text(encoding="utf-8")
        self.assertIn("aria-expanded={open}", src)
        self.assertIn("Escape", src)
        self.assertIn("解説", src)

    def test_valuation_page_includes_concept_hints_and_reference_masters(self) -> None:
        src = (ROOT / "src/app/(investor)/settings/valuation/page.tsx").read_text(encoding="utf-8")
        for term in (
            "非流動性スプレッド",
            "開発レンタブル比",
            "P10（下限予測値）",
            "GroupKFold（リーク防止）",
            "2段階スタッキング",
            "保有参照マスタ・外部基礎データ（周辺賃料・地価・ハザード等）",
            "周辺賃料相場マスタ",
            "洪水・土砂災害ハザードマップ",
            "全国標準地 地価ポイント（座標）",
        ):
            self.assertIn(term, src)


if __name__ == "__main__":
    unittest.main()
