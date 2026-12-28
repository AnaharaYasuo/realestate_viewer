"""Issue #23: Verify /triage daily bargain picks spec and role boundary contract."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_triage_page_supports_daily_picks_and_owner_only_danchou():
    triage_src = (ROOT / "src/app/(investor)/triage/page.tsx").read_text(encoding="utf-8")
    assert "daily_picks" in triage_src
    assert "本日配信" in triage_src
    assert "プロフェッショナル多面鑑定レポート" in triage_src
    assert "isOwner && report?.danchouComment" in triage_src
    assert "isOwner && !item.isAnomaly && item.aiReport?.danchouComment" in triage_src


def test_client_fetches_recommended_only_daily_picks():
    client_src = (ROOT / "src/lib/api/client.ts").read_text(encoding="utf-8")
    assert "recommended_only=true" in client_src
    assert "todayDailyPicksCount" in client_src
