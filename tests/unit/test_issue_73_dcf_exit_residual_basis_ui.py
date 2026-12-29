"""Unit tests for Issue #73: Display 10-year land & building exit price bases in DcfBreakdownCard."""

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_estatescope_types_define_land_and_building_residual_basis():
    types_src = (REPO_ROOT / "src" / "types" / "estatescope.ts").read_text(encoding="utf-8")
    assert "export interface DcfLandResidualBasis" in types_src
    assert "export interface DcfBuildingResidualBasis" in types_src
    assert "land_basis?: DcfLandResidualBasis | null;" in types_src
    assert "building_basis?: DcfBuildingResidualBasis | null;" in types_src


def test_dcf_fallback_builds_and_resolves_land_and_building_bases():
    fallback_src = (REPO_ROOT / "src" / "lib" / "domain" / "dcfFallback.ts").read_text(
        encoding="utf-8"
    )
    assert "export function resolveTerminalResidualBases" in fallback_src
    assert "mansion_land_share" in fallback_src
    assert "direct_land_appraisal" in fallback_src
    assert "depreciated_replacement" in fallback_src
    assert "demolition_cost" in fallback_src
    assert "mansion_zero_residual" in fallback_src
    assert "tochi_dev_new_build" in fallback_src


def test_dcf_breakdown_card_renders_10y_land_and_building_basis():
    card_src = (REPO_ROOT / "src" / "components" / "investor" / "DcfBreakdownCard.tsx").read_text(
        encoding="utf-8"
    )
    assert "resolveTerminalResidualBases" in card_src
    assert "10年後 土地売却価格の算出根拠" in card_src
    assert "10年後 建物売却価格" in card_src
    assert "基準地価" in card_src
    assert "敷地権持分" in card_src
    assert "再調達単価" in card_src
    assert "解体単価" in card_src
    assert "規模減価" in card_src
    assert "接道・間口" in card_src
    assert "再建築不可" in card_src
    assert "border-[#7f7f7f]" in card_src


def test_external_design_and_stitch_manifest_record_issue_73():
    doc = (
        REPO_ROOT / "docs" / "external_design" / "estatescope_v2_hybrid_ui_external_design.md"
    ).read_text(encoding="utf-8")
    assert "Issue #73" in doc
    assert "land_basis" in doc
    assert "building_basis" in doc

    manifest = (REPO_ROOT / "design_system" / "stitch_sync.json").read_text(encoding="utf-8")
    assert "Issue #73" in manifest
    assert "10年後 土地売却価格の算出根拠" in manifest
    assert "DcfBreakdownCard.tsx" in manifest
