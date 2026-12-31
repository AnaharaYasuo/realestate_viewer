#!/usr/bin/env python3
"""PreToolUse guard (viewer): Issue-first naming, PR/Issue match, no direct production push, no Docker Desktop GUI."""
import json
import re
import sys

import importlib.util
from pathlib import Path

BRANCH_OK = ("master", "production", "HEAD")


def _deny(reason: str) -> dict:
    return {"decision": "deny", "reason": reason}


def _resolve_repo_dir(cmd: str) -> Path:
    c_match = re.search(r"\bgit\s+-C\s+['\"]?([^'\"\s]+)['\"]?", cmd)
    return Path(c_match.group(1)).resolve() if c_match else Path.cwd().resolve()


def _check_local_sonar_for_git_cmd(cmd: str, staged: bool) -> dict | None:
    """Run local SonarLint guard (scripts/ci/local_pre_push_check.py) on git commit / push."""
    repo_dir = _resolve_repo_dir(cmd)
    check_path = repo_dir / "scripts" / "ci" / "local_pre_push_check.py"
    if not check_path.is_file():
        return None
    spec = importlib.util.spec_from_file_location("local_pre_push_check", check_path)
    if spec is None or spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    ok, msg = mod.check_sonar_for_git(repo_dir, staged=staged)
    if not ok:
        return _deny(msg)
    return None


def _check_stitch_sync_for_push(cmd: str) -> dict | None:
    """Run Stitch-First guard against the target repo/worktree on git push."""
    repo_dir = _resolve_repo_dir(cmd)
    guard_path = repo_dir / "scripts" / "stitch_guard.py"
    if not guard_path.is_file():
        return None
    spec = importlib.util.spec_from_file_location("stitch_guard", guard_path)
    if spec is None or spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    ok, msg = mod.check_git_range(repo_dir)
    if not ok:
        return _deny(msg)
    return None


def evaluate_command(cmd: str) -> dict:
    if re.search(r"Docker\s*Desktop\.exe", cmd, re.I) and not re.match(r"\s*(rg|grep|select-string)\b", cmd, re.I):
        return _deny("Launching GUI Docker Desktop.exe is forbidden. Use headless backend.")
    m = re.search(r"\bgit\s+(?:-C\s+\S+\s+)*(?:checkout\s+(?:\S+\s+)*-[bB]|switch\s+(?:\S+\s+)*-[cC]|worktree\s+add\s+(?:\S+\s+)*-[bB])\s+([\w./-]+)", cmd)
    if m and m.group(1) not in BRANCH_OK and not re.search(r"\d+", m.group(1)):
        return _deny(f"Branch '{m.group(1)}' needs an Issue number: <type>-<N>-<slug>.")
    if re.search(r"\bgh\s+pr\s+create\b", cmd) and not re.search(r"(?:--base|-B)\s+['\"]?production\b", cmd):
        t = re.search(r"(?:--title|-t)\s+['\"]\[#(\d+)\]\s", cmd)
        b = re.search(r"\b(?:close[sd]?|fixe?[sd]?|resolve[sd]?)\s+#(\d+)\b", cmd, re.I)
        if not (t and b and t.group(1) == b.group(1)):
            return _deny("PR title must start with '[#N] ' and body must contain matching 'Closes #N'.")
    if re.search(r"\bgit\s+(?:-C\s+\S+\s+)?commit\b", cmd):
        sonar_err = _check_local_sonar_for_git_cmd(cmd, staged=True)
        if sonar_err is not None:
            return sonar_err
    p = re.search(r"\bgit\s+(?:-C\s+\S+\s+)?push\s+(?:-[\w-]+\s+)*origin\s+(?!--delete\b|-d\b|:)([\w./-]+)", cmd)
    if p:
        if p.group(1) == "production":
            return _deny("Direct push to production is forbidden. Use master -> production release PR.")
        if p.group(1) not in BRANCH_OK and not re.search(r"\d+", p.group(1)):
            return _deny(f"Pushing '{p.group(1)}' without Issue number is forbidden.")
        sonar_err = _check_local_sonar_for_git_cmd(cmd, staged=False)
        if sonar_err is not None:
            return sonar_err
        stitch_err = _check_stitch_sync_for_push(cmd)
        if stitch_err is not None:
            return stitch_err
    return {"decision": "allow"}


def evaluate_tool_call(payload: dict) -> dict:
    call = payload.get("toolCall") or {}
    if (call.get("name") or "").lower() == "run_command":
        return evaluate_command(str((call.get("args") or {}).get("CommandLine") or ""))
    return {"decision": "allow"}


def main() -> None:
    try:
        raw = sys.stdin.read()
        result = evaluate_tool_call(json.loads(raw) if raw.strip() else {})
    except Exception:  # noqa: BLE001
        result = {"decision": "allow"}
    sys.stdout.write(json.dumps(result))


if __name__ == "__main__":
    main()
