"""Unit tests for Issue #36: Global blocking loading overlay during API requests."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestBlockingLoadingOverlay(unittest.TestCase):
    def test_loading_tracker_exists_with_refcount_helpers(self) -> None:
        src = (ROOT / "src" / "lib" / "api" / "loadingTracker.ts").read_text(encoding="utf-8")
        self.assertIn("beginBlockingLoad", src)
        self.assertIn("withBlockingLoad", src)
        self.assertIn("useBlockingLoadingState", src)
        self.assertIn("useSyncExternalStore", src)
        self.assertIn("finally", src)

    def test_overlay_component_has_spinner_label_and_accessibility(self) -> None:
        src = (ROOT / "src" / "components" / "GlobalLoadingOverlay.tsx").read_text(encoding="utf-8")
        self.assertIn('role="status"', src)
        self.assertIn('aria-live="polite"', src)
        self.assertIn('aria-busy="true"', src)
        self.assertIn("Loader2", src)
        self.assertIn("処理が完了するまで操作できません", src)
        self.assertIn("Readonly<GlobalLoadingOverlayProps>", src)
        self.assertIn("export const LOADING_SHOW_DELAY_MS = 500;", src)
        self.assertIn("export const LOADING_MIN_VISIBLE_MS = 350;", src)
        self.assertIn('data-testid="global-loading-lock"', src)

    def test_root_layout_and_shell_wire_overlay_and_inert(self) -> None:
        layout_src = (ROOT / "src" / "app" / "layout.tsx").read_text(encoding="utf-8")
        self.assertIn("<GlobalLoadingOverlay />", layout_src)

        shell_src = (
            ROOT / "src" / "components" / "investor" / "InvestorShell.tsx"
        ).read_text(encoding="utf-8")
        self.assertIn("useBlockingLoadingState", shell_src)
        self.assertIn("inert={isBusy || undefined}", shell_src)
        self.assertIn("aria-busy={isBusy || undefined}", shell_src)

    def test_api_client_wraps_network_calls(self) -> None:
        client_src = (ROOT / "src" / "lib" / "api" / "client.ts").read_text(encoding="utf-8")
        self.assertIn("withBlockingLoad", client_src)
        self.assertGreaterEqual(client_src.count("withBlockingLoad("), 8)

    def test_stitch_manifest_includes_loading_overlay_screens(self) -> None:
        data = json.loads((ROOT / "design_system" / "stitch_sync.json").read_text(encoding="utf-8"))
        ids = {screen["id"] for screen in data.get("screens", [])}
        self.assertIn("node_16202363198124470731", ids)
        self.assertIn("node_11080516165174999518", ids)


if __name__ == "__main__":
    unittest.main()
