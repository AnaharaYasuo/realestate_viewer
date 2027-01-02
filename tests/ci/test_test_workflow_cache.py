"""Unit tests ensuring test.yml enables npm caching in actions/setup-node (Issue #139)."""

from pathlib import Path
import unittest


REPO_ROOT = Path(__file__).resolve().parents[2]


class TestWorkflowCache(unittest.TestCase):
    def test_setup_node_enables_npm_cache(self) -> None:
        workflow_path = REPO_ROOT / ".github" / "workflows" / "test.yml"
        content = workflow_path.read_text(encoding="utf-8")
        self.assertIn("uses: actions/setup-node@v7", content)
        self.assertIn("cache: 'npm'", content)
        self.assertIn("cache-dependency-path: package-lock.json", content)


if __name__ == "__main__":
    unittest.main()
