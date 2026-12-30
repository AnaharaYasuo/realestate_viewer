import pathlib
import sys
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "scripts" / "ci"))


class TestLocalPrePushCheckAndCI(unittest.TestCase):
    def test_ci_workflows_have_pr_concurrency(self) -> None:
        workflows = [
            ".github/workflows/test.yml",
            ".github/workflows/sonar.yml",
            ".github/workflows/security-scan.yml",
            ".github/workflows/codeql.yml",
        ]
        for rel in workflows:
            text = (REPO_ROOT / rel).read_text(encoding="utf-8")
            self.assertIn("\nconcurrency:\n", text, f"{rel} missing concurrency")
            self.assertIn("cancel-in-progress:", text, f"{rel} missing cancel-in-progress")

    def test_test_yml_has_wait_for_ahead_pr_gate(self) -> None:
        text = (REPO_ROOT / ".github/workflows/test.yml").read_text(encoding="utf-8")
        self.assertIn("wait-for-ahead-pr:", text)
        self.assertIn("needs: [changes, wait-for-ahead-pr]", text)

    def test_pre_push_hook_invokes_local_pre_push_check(self) -> None:
        text = (REPO_ROOT / ".githooks/pre-push").read_text(encoding="utf-8")
        self.assertIn("scripts/ci/local_pre_push_check.py", text)

    def test_ts_cognitive_complexity_check(self) -> None:
        import local_pre_push_check as lpc

        simple_ts = """
        export function add(a: number, b: number): number {
          if (a < 0) return b;
          return a + b;
        }
        """
        self.assertEqual(lpc.check_ts_complexity_text(simple_ts, "simple.ts", max_complexity=15), [])

        complex_ts = """
        export function gnarly(a: number, b: number, c: number): number {
          if (a > 0) {
            for (let i = 0; i < a; i++) {
              if (b > 0) {
                while (c > 0) {
                  if (a > b && b > c || c === 1) {
                    if (i % 2 === 0) {
                      c--;
                    }
                  }
                }
              }
            }
          }
          return a + b + c;
        }
        """
        violations = lpc.check_ts_complexity_text(complex_ts, "gnarly.ts", max_complexity=15)
        self.assertGreaterEqual(len(violations), 1)
        self.assertIn("gnarly", violations[0])

    def test_sdd_tdd_diff_validation(self) -> None:
        import local_pre_push_check as lpc

        errs_missing = lpc.validate_diff_governance(["src/app/page.tsx"])
        self.assertTrue(any("SDD" in e for e in errs_missing))
        self.assertTrue(any("TDD" in e for e in errs_missing))

        errs_ok = lpc.validate_diff_governance([
            "src/app/page.tsx",
            "docs/operations/ci_governance_design.md",
            "tests/ci/test_local_pre_push_check.py",
        ])
        self.assertEqual(errs_ok, [])


if __name__ == "__main__":
    unittest.main()
