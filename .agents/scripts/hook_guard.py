#!/usr/bin/env python3
"""PreToolUse guard (viewer): Issue-first naming, PR/Issue match, no direct production push, no Docker Desktop GUI."""
import json
import re
import sys

BRANCH_OK = ("master", "production", "HEAD")


def _deny(reason: str) -> dict:
    return {"decision": "deny", "reason": reason}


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
    p = re.search(r"\bgit\s+(?:-C\s+\S+\s+)?push\s+(?:-[\w-]+\s+)*origin\s+(?!--delete\b|-d\b|:)([\w./-]+)", cmd)
    if p:
        if p.group(1) == "production":
            return _deny("Direct push to production is forbidden. Use master -> production release PR.")
        if p.group(1) not in BRANCH_OK and not re.search(r"\d+", p.group(1)):
            return _deny(f"Pushing '{p.group(1)}' without Issue number is forbidden.")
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
