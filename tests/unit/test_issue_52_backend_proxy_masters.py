"""Unit tests for Issue #52 BFF proxy whitelisting of /api/backend/viewer/valuation-model-config."""

from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestIssue52BackendProxyMasters(unittest.TestCase):
    def test_valuation_model_config_route_is_whitelisted_in_bff_proxy(self) -> None:
        route_src = (ROOT / "src/app/api/backend/[...path]/route.ts").read_text(encoding="utf-8")
        self.assertIn(r"pattern: /^viewer\/valuation-model-config$/", route_src)
        self.assertRegex(
            route_src,
            r"methods:\s*new Set\(\['GET'\]\),\s*pattern:\s*/\^viewer\\/valuation-model-config\$/,\s*timeoutMs:\s*15_000,\s*minRole:\s*'owner'",
        )

    def test_all_static_frontend_backend_calls_are_covered_by_allowed_routes(self) -> None:
        route_src = (ROOT / "src/app/api/backend/[...path]/route.ts").read_text(encoding="utf-8")
        patterns = [
            re.compile(m.group(1).replace(r"\/", "/"))
            for m in re.finditer(r"pattern:\s*/(.+?)/,", route_src)
        ]
        self.assertGreater(len(patterns), 0)

        static_calls: set[str] = set()
        for ts_file in (ROOT / "src").rglob("*.ts*"):
            text = ts_file.read_text(encoding="utf-8")
            for match in re.finditer(r"['\"]/api/backend/([a-zA-Z0-9/_-]+)", text):
                static_calls.add(match.group(1).split("?")[0])

        self.assertIn("viewer/valuation-model-config", static_calls)
        for call_path in sorted(static_calls):
            matched = any(p.search(call_path) for p in patterns)
            self.assertTrue(
                matched,
                f"Frontend calls /api/backend/{call_path} but it is not matched by ALLOWED_ROUTES",
            )

    def test_valuation_page_uses_actual_municipal_future_potential_table_name(self) -> None:
        page_src = (ROOT / "src/app/(investor)/settings/valuation/page.tsx").read_text(encoding="utf-8")
        self.assertIn("table: 'municipal_future_potential'", page_src)
        self.assertNotIn("table: 'future_population_potential'", page_src)


if __name__ == "__main__":
    unittest.main()
