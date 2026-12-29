"""Unit tests for Issue #63: no silent mock fallback on live API failure & explicit banners."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_client_live_mode_does_not_fallback_to_mock_properties() -> None:
    src = (ROOT / "src" / "lib" / "api" / "client.ts").read_text(encoding="utf-8")
    start = src.index("async fetchPropertyFeed(")
    end = src.index("async countPropertiesForProfile(", start)
    body = src[start:end]

    # Only the explicit `this.mode === 'mock'` branch may reference MOCK_VIEWER_PROPERTIES
    assert body.count("MOCK_VIEWER_PROPERTIES") == 1
    assert "if (this.mode === 'mock')" in body
    assert "applyProfileAndTriage([], profile, triageMap)" in body


def test_investor_shell_renders_alert_and_mock_banners() -> None:
    src = (ROOT / "src" / "components" / "investor" / "InvestorShell.tsx").read_text(
        encoding="utf-8"
    )
    assert "feedNotice" in src
    assert 'role="alert"' in src
    assert "本番 API から物件データを取得できませんでした" in src
    assert "モックデータ表示中" in src


def test_triage_page_checks_used_fallback_mock_for_dcf_datasource() -> None:
    src = (ROOT / "src" / "app" / "(investor)" / "triage" / "page.tsx").read_text(
        encoding="utf-8"
    )
    assert "dataSource={apiMode === 'live' && !usedFallbackMock ? 'live' : 'mock'}" in src
