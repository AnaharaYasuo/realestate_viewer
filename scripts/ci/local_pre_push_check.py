#!/usr/bin/env python3
"""Local Fail-Fast pre-push check for realestate_viewer (Issue #91).

Checks high-failure CI gates locally before pushing:
1. SDD / TDD diff governance compliance (docs/**/*.md and tests/** updates)
2. TypeScript / TSX / JS Cognitive Complexity (SonarCloud S3776 equivalent <= 15)
"""

from __future__ import annotations

import pathlib
import re
import subprocess
import sys

DEFAULT_MAX_COMPLEXITY = 15

SDD_TRIGGER_PREFIXES = (
    "src/",
    "app/",
    "components/",
    "lib/",
    "design_system/",
    "scripts/",
    ".github/workflows/",
)
TDD_CODE_EXTENSIONS = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py")
COMPLEXITY_EXTENSIONS = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")

FUNC_START_RE = re.compile(
    r"(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\("
    r"|(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]+)?=>"
)
NESTING_KEYWORDS_RE = re.compile(r"\b(if|for|while|switch|catch)\b")
LOGICAL_OPS_RE = re.compile(r"(&&|\|\||\?\?)")


def _is_test_file(path: str) -> bool:
    norm = path.replace("\\", "/")
    return (
        norm.startswith("tests/")
        or "/__tests__/" in norm
        or ".test." in norm
        or ".spec." in norm
    )


def validate_diff_governance(changed_files: list[str]) -> list[str]:
    """Validate SDD (docs/) and TDD (tests/) requirements for changed files."""
    if not changed_files:
        return []
    norm_files = [f.replace("\\", "/") for f in changed_files]
    needs_sdd = any(f.startswith(SDD_TRIGGER_PREFIXES) for f in norm_files)
    has_docs = any(f.startswith("docs/") and f.endswith(".md") for f in norm_files)

    needs_tdd = any(
        (f.startswith(("src/", "app/", "components/", "lib/", "scripts/")) and f.endswith(TDD_CODE_EXTENSIONS) and not _is_test_file(f))
        or (f.startswith(".github/workflows/") and f.endswith((".yml", ".yaml")))
        for f in norm_files
    )
    has_tests = any(_is_test_file(f) for f in norm_files)

    errors: list[str] = []
    if needs_sdd and not has_docs:
        errors.append("SDD違反: コード/設定を変更していますが docs/**/*.md の仕様書更新が含まれていません。")
    if needs_tdd and not has_tests:
        errors.append("TDD違反: 実行コード/ワークフローを変更していますが tests/** または *.test.* の更新が含まれていません。")
    return errors


def _strip_comments_and_strings(line: str) -> str:
    no_single = re.sub(r"'([^'\\]|\\.)*'", "''", line)
    no_double = re.sub(r'"([^"\\]|\\.)*"', '""', no_single)
    return re.sub(r"//.*$", "", no_double)


def _score_line_complexity(clean_line: str, nesting: int) -> int:
    score = 0
    for match in NESTING_KEYWORDS_RE.finditer(clean_line):
        kw = match.group(1)
        if kw == "if" and re.search(r"\belse\s+if\b", clean_line):
            score += 1
        else:
            score += 1 + nesting
    score += len(LOGICAL_OPS_RE.findall(clean_line))
    score += clean_line.count("?") - clean_line.count("?.") - clean_line.count("??") * 2
    return max(score, 0)


def check_ts_complexity_text(
    source: str,
    filepath: str,
    max_complexity: int = DEFAULT_MAX_COMPLEXITY,
) -> list[str]:
    """Estimate Sonar S3776-like cognitive complexity for functions in TS/JS source."""
    lines = source.splitlines()
    violations: list[str] = []
    idx = 0
    total = len(lines)

    while idx < total:
        match = FUNC_START_RE.search(lines[idx])
        if not match:
            idx += 1
            continue
        func_name = match.group(1) or match.group(2) or "<anonymous>"
        start_line = idx + 1
        score, end_idx = _measure_function_block(lines, idx)
        if score > max_complexity:
            violations.append(
                f"Sonar S3776 相当違反: {filepath}:{start_line} `{func_name}` "
                f"(推定認知複雑度 {score} > 上限 {max_complexity})"
            )
        idx = max(end_idx + 1, idx + 1)

    return violations


def _measure_function_block(lines: list[str], start_idx: int) -> tuple[int, int]:
    brace_depth = 0
    entered = False
    complexity = 0
    idx = start_idx

    while idx < len(lines):
        clean = _strip_comments_and_strings(lines[idx])
        opens = clean.count("{")
        closes = clean.count("}")
        if entered:
            nesting = max(brace_depth - 1, 0)
            complexity += _score_line_complexity(clean, nesting)
        brace_depth += opens - closes
        if opens > 0:
            entered = True
        if entered and brace_depth <= 0:
            return complexity, idx
        idx += 1

    return complexity, len(lines) - 1


def _get_changed_files(base_ref: str, head_sha: str, cwd: pathlib.Path | None = None) -> list[str]:
    cmd = ["git", "diff", "--name-only", "--diff-filter=ACMR", f"{base_ref}...{head_sha}"]
    proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return []
    return [line.strip() for line in proc.stdout.splitlines() if line.strip()]


def _get_staged_files(cwd: pathlib.Path | None = None) -> list[str]:
    cmd = ["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR"]
    proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return []
    return [line.strip() for line in proc.stdout.splitlines() if line.strip()]


def check_sonar_for_files(
    repo_root: pathlib.Path,
    changed_files: list[str],
    max_complexity: int = DEFAULT_MAX_COMPLEXITY,
) -> list[str]:
    """Run local SonarLint cognitive complexity checks on target TS/JS files."""
    errors: list[str] = []
    for rel in changed_files:
        if not rel.endswith(COMPLEXITY_EXTENSIONS) or _is_test_file(rel):
            continue
        full = repo_root / rel
        if full.is_file():
            text = full.read_text(encoding="utf-8", errors="ignore")
            errors.extend(check_ts_complexity_text(text, rel, max_complexity=max_complexity))
    return errors


def check_sonar_for_git(repo_dir: pathlib.Path, staged: bool = False) -> tuple[bool, str]:
    """Check staged or branch-diff files for local SonarLint violations (for hook_guard.py)."""
    files = _get_staged_files(cwd=repo_dir) if staged else _get_changed_files("origin/master", "HEAD", cwd=repo_dir)
    if not files:
        return True, ""
    errors = check_sonar_for_files(repo_dir, files)
    if errors:
        return False, "Local SonarLint guard (S3776 <= 15) blocked action:\n" + "\n".join(errors[:5])
    return True, ""


def main(argv: list[str]) -> int:
    repo_root = pathlib.Path.cwd()
    if len(argv) >= 2 and argv[1] == "--staged":
        staged_files = _get_staged_files(cwd=repo_root)
        if not staged_files:
            return 0
        errors = check_sonar_for_files(repo_root, staged_files)
        if errors:
            print("⛔ [PRE-COMMIT REJECTED] ローカル SonarLint 検査で問題を検出しました:", file=sys.stderr)
            for err in errors:
                print(f"  - {err}", file=sys.stderr)
            return 1
        print("✅ [pre-commit] ローカル SonarLint 検査に合格しました。")
        return 0

    if len(argv) < 3:
        print("Usage: local_pre_push_check.py [--staged | <base_ref> <head_sha>]", file=sys.stderr)
        return 2

    base_ref, head_sha = argv[1], argv[2]
    changed_files = _get_changed_files(base_ref, head_sha, cwd=repo_root)
    if not changed_files:
        return 0

    errors = validate_diff_governance(changed_files)
    errors.extend(check_sonar_for_files(repo_root, changed_files))

    if errors:
        print("⛔ [PRE-PUSH REJECTED] ローカル事前検証で問題を検出しました:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("✅ ローカル事前検証 (SDD/TDD & Sonar認知複雑度) に合格しました。")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
