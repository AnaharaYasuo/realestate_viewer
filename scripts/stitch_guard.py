#!/usr/bin/env python3
"""Stitch-First pre-push guard for realestate_viewer.

Ensures that when UI / design files are modified, Google Stitch wireframes
are updated first and recorded in `design_system/stitch_sync.json`.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Iterable

STITCH_MANIFEST = "design_system/stitch_sync.json"
STITCH_PROJECT_ID = "16852926640442223814"
NO_UI_CHANGE_MARKER = "[no-ui-change]"

UI_PATH_PREFIXES = (
    "src/app/",
    "src/components/",
    "design_system/",
)
UI_EXACT_PATHS = ("DESIGN.md",)


def is_ui_file(path: str) -> bool:
    """Return True if path is a UI or design file subject to Stitch-First."""
    norm = path.replace("\\", "/").lstrip("./")
    if norm == STITCH_MANIFEST:
        return False
    if norm in UI_EXACT_PATHS:
        return True
    if any(norm.startswith(prefix) for prefix in UI_PATH_PREFIXES):
        # Ignore backend API route handlers under src/app/api/
        if norm.startswith("src/app/api/"):
            return False
        return True
    return False


def validate_manifest(manifest_path: Path) -> tuple[bool, str]:
    """Validate that stitch_sync.json exists and has required Stitch metadata."""
    if not manifest_path.is_file():
        return False, f"Missing Stitch sync manifest: {STITCH_MANIFEST}"
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        return False, f"Invalid JSON in {STITCH_MANIFEST}: {exc}"
    if data.get("project_id") != STITCH_PROJECT_ID:
        return (
            False,
            f"{STITCH_MANIFEST} must reference project_id '{STITCH_PROJECT_ID}'.",
        )
    screens = data.get("screens")
    if not isinstance(screens, list) or not screens:
        return False, f"{STITCH_MANIFEST} must contain a non-empty 'screens' list."
    if not str(data.get("last_synced_at") or "").strip():
        return False, f"{STITCH_MANIFEST} must include a non-empty 'last_synced_at'."
    return True, "ok"


def check_stitch_sync(
    changed_files: Iterable[str],
    commit_messages: str = "",
    manifest_path: Path | None = None,
    skip_env: str | None = None,
) -> tuple[bool, str]:
    """Evaluate Stitch-First compliance for a set of changed files."""
    skip_val = skip_env if skip_env is not None else os.environ.get("SKIP_STITCH_CHECK", "")
    if str(skip_val).strip().lower() in ("1", "true", "yes"):
        return True, "Skipped via SKIP_STITCH_CHECK=1."

    normalized = [f.replace("\\", "/").lstrip("./") for f in changed_files if f.strip()]
    ui_files = [f for f in normalized if is_ui_file(f)]
    if not ui_files:
        return True, "No UI/design files changed."

    if NO_UI_CHANGE_MARKER.lower() in (commit_messages or "").lower():
        return True, f"Skipped via {NO_UI_CHANGE_MARKER} commit marker."

    if STITCH_MANIFEST not in normalized:
        sample = ", ".join(ui_files[:3])
        more = f" (+{len(ui_files) - 3} more)" if len(ui_files) > 3 else ""
        return (
            False,
            "Stitch-First policy violation: UI/design files changed "
            f"({sample}{more}) without updating '{STITCH_MANIFEST}'. "
            f"Update the Google Stitch wireframe (project {STITCH_PROJECT_ID}) first "
            f"and record the sync in '{STITCH_MANIFEST}', or add '{NO_UI_CHANGE_MARKER}' "
            "to the commit message for non-visual logic-only edits.",
        )

    if manifest_path is not None:
        ok, msg = validate_manifest(manifest_path)
        if not ok:
            return False, msg

    return True, "Stitch-First sync verified."


def _git(repo_dir: Path, *args: str) -> str:
    res = subprocess.run(
        ["git", "-C", str(repo_dir), *args],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0:
        return ""
    return res.stdout.strip()


def check_git_range(repo_dir: Path, base_ref: str = "origin/master", head_ref: str = "HEAD") -> tuple[bool, str]:
    """Run Stitch-First check against git diff base_ref...head_ref."""
    merge_base = _git(repo_dir, "merge-base", base_ref, head_ref)
    if not merge_base:
        return True, "Unable to determine merge-base; skipping Stitch check."

    diff_out = _git(repo_dir, "diff", "--name-only", f"{merge_base}..{head_ref}")
    changed_files = [line for line in diff_out.splitlines() if line.strip()]
    messages = _git(repo_dir, "log", "--format=%B", f"{merge_base}..{head_ref}")
    return check_stitch_sync(
        changed_files=changed_files,
        commit_messages=messages,
        manifest_path=repo_dir / STITCH_MANIFEST,
    )


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    base_ref = args[0] if len(args) >= 1 and args[0] else "origin/master"
    head_ref = args[1] if len(args) >= 2 and args[1] else "HEAD"
    repo_dir = Path(args[2]).resolve() if len(args) >= 3 else Path.cwd().resolve()

    ok, msg = check_git_range(repo_dir, base_ref=base_ref, head_ref=head_ref)
    if not ok:
        print(f"ERROR: {msg}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
