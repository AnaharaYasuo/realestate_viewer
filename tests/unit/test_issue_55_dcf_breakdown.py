"""Unit tests for Issue #55: DCF breakdown BFF proxy route, UI component, and valuation demolition table."""

from pathlib import Path
import re

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_bff_proxy_allows_dcf_breakdown_route():
    proxy_src = (REPO_ROOT / "src" / "app" / "api" / "backend" / "[...path]" / "route.ts").read_text(
        encoding="utf-8"
    )
    assert r"/^viewer\/properties\/[0-9]{1,20}\/dcf-breakdown$/" in proxy_src
    # Verify pattern matches valid evaluation IDs and rejects invalid ones
    pattern = re.compile(r"^viewer/properties/[0-9]{1,20}/dcf-breakdown$")
    assert pattern.match("viewer/properties/12345/dcf-breakdown")
    assert not pattern.match("viewer/properties/abc/dcf-breakdown")
    assert not pattern.match("viewer/properties/../dcf-breakdown")


def test_triage_page_uses_dcf_breakdown_card_and_removes_legacy_buggy_formula():
    triage_src = (REPO_ROOT / "src" / "app" / "(investor)" / "triage" / "page.tsx").read_text(
        encoding="utf-8"
    )
    assert "DcfBreakdownCard" in triage_src
    # Legacy buggy formula mixing grossYield with dcfMan must not remain
    assert "dcfMan * (grossYield / 100)" not in triage_src
    assert "dcfMan - pvNoiMan" not in triage_src


def test_dcf_breakdown_card_exposes_live_fetch_terminal_basis_and_yearly_table():
    card_src = (REPO_ROOT / "src" / "components" / "investor" / "DcfBreakdownCard.tsx").read_text(
        encoding="utf-8"
    )
    assert "/api/backend/viewer/properties/${item.id}/dcf-breakdown" in card_src
    assert "10年純収益PV" in card_src
    assert "10年後出口PV" in card_src
    assert "採用: 土地・建物残存フロア" in card_src
    assert "採用: 収益復帰価格" in card_src
    assert "年次キャッシュフロー推移テーブル" in card_src
    assert "解体費" in card_src


def test_dcf_fallback_does_not_leak_asking_gross_yield():
    fallback_src = (REPO_ROOT / "src" / "lib" / "domain" / "dcfFallback.ts").read_text(
        encoding="utf-8"
    )
    assert "item.grossYieldPct" not in fallback_src
    assert "adopted_basis" in fallback_src
    assert "SELLING_COST_RATIO = 0.035" in fallback_src


def test_valuation_settings_displays_demolition_unit_costs():
    val_src = (
        REPO_ROOT / "src" / "app" / "(investor)" / "settings" / "valuation" / "page.tsx"
    ).read_text(encoding="utf-8")
    assert "demolition_unit_cost_man" in val_src
    assert "解体単価 (万円/㎡)" in val_src
    assert "min_demolition_cost_man" in val_src
    assert "physical_floor_haircut" in val_src


def test_external_design_documents_issue_55():
    doc = (
        REPO_ROOT / "docs" / "external_design" / "estatescope_v2_hybrid_ui_external_design.md"
    ).read_text(encoding="utf-8")
    assert "Issue #55" in doc
    assert "dcf-breakdown" in doc
