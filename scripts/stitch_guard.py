#!/usr/bin/env python3
"""Stitch-First wireframe verification & pre-push/CI guard for realestate_viewer.

Mechanically enforces that:
1. UI/design changes update Google Stitch wireframes and `design_system/stitch_sync.json`.
2. Every screen in `design_system/stitch_sync.json` records live Stitch metadata
   (`id`, `route`, `source_uri`, `etag`, `code_paths`).
3. Every investor route page (`src/app/(investor)/**/page.tsx`) is mapped to at least
   one Stitch wireframe screen.
4. Wireframe-derived `required_tokens` (DADS colors, key labels, accessibility roles)
   remain present in the mapped implementation files.
5. Optional `--verify-remote` checks live `source_uri` and `etag` against Google Stitch
   MCP v2 (`https://stitch.googleapis.com/mcp/v2`) using `STITCH_API_KEY_RAW`.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any, Iterable

STITCH_MANIFEST = "design_system/stitch_sync.json"
STITCH_PROJECT_ID = "16852926640442223814"
STITCH_MCP_V2_URL = "https://stitch.googleapis.com/mcp/v2"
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
        if norm.startswith("src/app/api/"):
            return False
        return True
    return False


def _is_investor_page(path: str) -> bool:
    norm = path.replace("\\", "/").lstrip("./")
    return norm.startswith("src/app/(investor)/") and norm.endswith("/page.tsx")


def _path_matches_code_path(file_path: str, code_path: str) -> bool:
    norm_file = file_path.replace("\\", "/").lstrip("./")
    norm_cp = code_path.replace("\\", "/").lstrip("./")
    if norm_cp.endswith("/"):
        return norm_file.startswith(norm_cp)
    return norm_file == norm_cp


def load_manifest(manifest_path: Path) -> tuple[dict[str, Any] | None, str]:
    """Load and parse stitch_sync.json."""
    if not manifest_path.is_file():
        return None, f"Missing Stitch sync manifest: {STITCH_MANIFEST}"
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        return None, f"Invalid JSON in {STITCH_MANIFEST}: {exc}"
    if not isinstance(data, dict):
        return None, f"{STITCH_MANIFEST} must be a JSON object."
    return data, "ok"


def validate_manifest(manifest_path: Path) -> tuple[bool, str]:
    """Validate stitch_sync.json schema including source_uri, etag, and code_paths."""
    data, err = load_manifest(manifest_path)
    if data is None:
        return False, err
    if data.get("project_id") != STITCH_PROJECT_ID:
        return (
            False,
            f"{STITCH_MANIFEST} must reference project_id '{STITCH_PROJECT_ID}'.",
        )
    if not str(data.get("last_synced_at") or "").strip():
        return False, f"{STITCH_MANIFEST} must include a non-empty 'last_synced_at'."
    screens = data.get("screens")
    if not isinstance(screens, list) or not screens:
        return False, f"{STITCH_MANIFEST} must contain a non-empty 'screens' list."

    required_str_fields = ("id", "title", "route", "source_uri", "etag")
    for idx, screen in enumerate(screens):
        if not isinstance(screen, dict):
            return False, f"{STITCH_MANIFEST} screens[{idx}] must be an object."
        for field in required_str_fields:
            if not str(screen.get(field) or "").strip():
                return (
                    False,
                    f"{STITCH_MANIFEST} screens[{idx}] ({screen.get('id', 'unknown')}) "
                    f"is missing required field '{field}'.",
                )
        code_paths = screen.get("code_paths")
        if not isinstance(code_paths, list) or not code_paths:
            return (
                False,
                f"{STITCH_MANIFEST} screens[{idx}] ({screen.get('id')}) "
                "must define a non-empty 'code_paths' list.",
            )
    return True, "ok"


def verify_route_coverage(
    ui_files: Iterable[str],
    screens: list[dict[str, Any]],
) -> tuple[bool, str]:
    """Ensure every investor page file is mapped by at least one Stitch screen."""
    unmapped: list[str] = []
    for path in ui_files:
        if not _is_investor_page(path):
            continue
        matched = any(
            _path_matches_code_path(path, cp)
            for screen in screens
            for cp in screen.get("code_paths", [])
        )
        if not matched:
            unmapped.append(path)
    if unmapped:
        joined = ", ".join(sorted(unmapped))
        return (
            False,
            "Stitch wireframe mapping missing for investor page(s): "
            f"{joined}. Add matching Stitch screen entry and 'code_paths' in '{STITCH_MANIFEST}'.",
        )
    return True, "ok"


def _collect_files_for_code_paths(repo_dir: Path, code_paths: list[str]) -> list[Path]:
    found: list[Path] = []
    for cp in code_paths:
        target = repo_dir / cp.rstrip("/")
        if target.is_file():
            found.append(target)
        elif target.is_dir():
            for child in sorted(target.rglob("*")):
                if child.is_file() and child.suffix in (".ts", ".tsx", ".css", ".json", ".md"):
                    found.append(child)
    return found


def verify_wireframe_tokens(
    repo_dir: Path,
    screens: list[dict[str, Any]],
    changed_ui_files: Iterable[str] | None = None,
) -> tuple[bool, str]:
    """Verify wireframe-derived required_tokens exist in mapped implementation files."""
    target_set = (
        [f.replace("\\", "/").lstrip("./") for f in changed_ui_files]
        if changed_ui_files is not None
        else None
    )
    for screen in screens:
        tokens = screen.get("required_tokens") or []
        if not tokens:
            continue
        code_paths = screen.get("code_paths") or []
        if target_set is not None and not any(
            _path_matches_code_path(f, cp) for f in target_set for cp in code_paths
        ):
            continue
        impl_files = _collect_files_for_code_paths(repo_dir, code_paths)
        if not impl_files:
            return (
                False,
                f"Stitch screen '{screen.get('id')}' ({screen.get('route')}) maps to "
                f"non-existent code_paths: {code_paths}",
            )
        combined = "\n".join(
            f.read_text(encoding="utf-8", errors="ignore") for f in impl_files
        )
        missing_tokens = [tok for tok in tokens if tok not in combined]
        if missing_tokens:
            return (
                False,
                f"Stitch wireframe drift detected for screen '{screen.get('id')}' "
                f"({screen.get('source_uri')} -> {screen.get('route')}): "
                f"missing required token(s) {missing_tokens} in {code_paths}.",
            )
    return True, "ok"


def check_stitch_sync(
    changed_files: Iterable[str],
    commit_messages: str = "",
    manifest_path: Path | None = None,
    skip_env: str | None = None,
    repo_dir: Path | None = None,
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
        more = f" (+{len(ui_files) - 3} more)" if len(ui_files) - 3 > 0 else ""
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
        data, _ = load_manifest(manifest_path)
        screens = (data or {}).get("screens", [])
        ok, msg = verify_route_coverage(ui_files, screens)
        if not ok:
            return False, msg
        effective_repo = repo_dir or manifest_path.parent.parent
        ok, msg = verify_wireframe_tokens(effective_repo, screens, changed_ui_files=ui_files)
        if not ok:
            return False, msg

    return True, "Stitch-First sync and wireframe alignment verified."


def verify_full_repository(repo_dir: Path) -> tuple[bool, str]:
    """Validate manifest, all investor pages coverage, and all wireframe tokens."""
    manifest_path = repo_dir / STITCH_MANIFEST
    ok, msg = validate_manifest(manifest_path)
    if not ok:
        return False, msg
    data, _ = load_manifest(manifest_path)
    screens = (data or {}).get("screens", [])

    investor_root = repo_dir / "src" / "app" / "(investor)"
    page_files = (
        [str(p.relative_to(repo_dir)).replace("\\", "/") for p in sorted(investor_root.rglob("page.tsx"))]
        if investor_root.is_dir()
        else []
    )
    ok, msg = verify_route_coverage(page_files, screens)
    if not ok:
        return False, msg

    ok, msg = verify_wireframe_tokens(repo_dir, screens, changed_ui_files=None)
    if not ok:
        return False, msg

    return True, f"Verified {len(screens)} Stitch screens and {len(page_files)} investor routes."


def _fetch_live_stitch_nodes(api_key: str) -> dict[str, dict[str, str]]:
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {
            "name": "canvas_list",
            "arguments": {"projectId": STITCH_PROJECT_ID, "pageSize": 100},
        },
    }
    req = urllib.request.Request(
        STITCH_MCP_V2_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "X-Goog-Api-Key": api_key,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    nodes_text = res["result"]["content"][0]["text"]
    nodes = json.loads(nodes_text).get("canvasNodes", [])
    out: dict[str, dict[str, str]] = {}
    for node in nodes:
        nid = str(node.get("name", "")).split("/")[-1]
        if nid:
            out[nid] = {
                "source_uri": str(node.get("sourceUri") or ""),
                "etag": str(node.get("etag") or ""),
            }
    return out


def verify_remote_etags(manifest_path: Path, api_key: str | None = None) -> tuple[bool, str]:
    """Verify every screen's source_uri and etag matches live Google Stitch."""
    key = api_key if api_key is not None else os.environ.get("STITCH_API_KEY_RAW", "").strip()
    if not key:
        return False, "STITCH_API_KEY_RAW is not set; cannot run --verify-remote."
    data, err = load_manifest(manifest_path)
    if data is None:
        return False, err
    live_nodes = _fetch_live_stitch_nodes(key)
    mismatches: list[str] = []
    for screen in data.get("screens", []):
        sid = str(screen.get("id") or "")
        live = live_nodes.get(sid)
        if not live:
            mismatches.append(f"{sid}: not found in live Stitch project")
            continue
        if screen.get("source_uri") != live["source_uri"]:
            mismatches.append(
                f"{sid}: source_uri mismatch ({screen.get('source_uri')} != {live['source_uri']})"
            )
        if screen.get("etag") != live["etag"]:
            mismatches.append(f"{sid}: etag mismatch (run --refresh-etags after reviewing Stitch)")
    if mismatches:
        return False, "Stitch remote ETag verification failed:\n- " + "\n- ".join(mismatches)
    return True, f"Verified {len(data.get('screens', []))} live Stitch screen ETags."


def refresh_etags_from_stitch(manifest_path: Path, api_key: str | None = None) -> tuple[bool, str]:
    """Update source_uri and etag in stitch_sync.json from live Google Stitch."""
    key = api_key if api_key is not None else os.environ.get("STITCH_API_KEY_RAW", "").strip()
    if not key:
        return False, "STITCH_API_KEY_RAW is not set; cannot run --refresh-etags."
    data, err = load_manifest(manifest_path)
    if data is None:
        return False, err
    live_nodes = _fetch_live_stitch_nodes(key)
    updated = 0
    for screen in data.get("screens", []):
        live = live_nodes.get(str(screen.get("id") or ""))
        if live:
            screen["source_uri"] = live["source_uri"]
            screen["etag"] = live["etag"]
            updated += 1
    manifest_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return True, f"Refreshed {updated} screen ETags from Google Stitch."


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


def check_git_range(
    repo_dir: Path,
    base_ref: str = "origin/master",
    head_ref: str = "HEAD",
) -> tuple[bool, str]:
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
        repo_dir=repo_dir,
    )


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if args and args[0] == "--verify-manifest":
        repo_dir = Path(args[1]).resolve() if len(args) >= 2 else Path.cwd().resolve()
        ok, msg = verify_full_repository(repo_dir)
        print(msg if ok else f"ERROR: {msg}", file=sys.stdout if ok else sys.stderr)
        return 0 if ok else 1

    if args and args[0] == "--verify-remote":
        repo_dir = Path(args[1]).resolve() if len(args) >= 2 else Path.cwd().resolve()
        ok, msg = verify_remote_etags(repo_dir / STITCH_MANIFEST)
        print(msg if ok else f"ERROR: {msg}", file=sys.stdout if ok else sys.stderr)
        return 0 if ok else 1

    if args and args[0] == "--refresh-etags":
        repo_dir = Path(args[1]).resolve() if len(args) >= 2 else Path.cwd().resolve()
        ok, msg = refresh_etags_from_stitch(repo_dir / STITCH_MANIFEST)
        print(msg if ok else f"ERROR: {msg}", file=sys.stdout if ok else sys.stderr)
        return 0 if ok else 1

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
