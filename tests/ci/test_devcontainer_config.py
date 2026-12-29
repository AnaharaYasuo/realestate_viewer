"""Unit tests for Issue #77 Docker Dev Container configuration."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class TestDevcontainerConfig(unittest.TestCase):
    def test_devcontainer_json_references_compose_and_hooks(self) -> None:
        cfg = json.loads((ROOT / ".devcontainer" / "devcontainer.json").read_text(encoding="utf-8"))
        self.assertEqual(cfg["dockerComposeFile"], "../docker-compose.dev.yml")
        self.assertEqual(cfg["service"], "dev")
        self.assertEqual(cfg["workspaceFolder"], "/workspace")
        self.assertEqual(cfg["remoteUser"], "node")
        self.assertIn("core.hooksPath .githooks", cfg["postCreateCommand"])
        self.assertIn("worktree.useRelativePaths true", cfg["postCreateCommand"])

    def test_dockerfile_installs_node_python_git_gh_as_non_root(self) -> None:
        dockerfile = (ROOT / ".devcontainer" / "Dockerfile").read_text(encoding="utf-8")
        self.assertIn("FROM node:22-alpine", dockerfile)
        self.assertIn("python3", dockerfile)
        self.assertIn("github-cli", dockerfile)
        self.assertIn("USER node", dockerfile)
        self.assertIn("gh auth git-credential", dockerfile)
        self.assertIn("worktree.useRelativePaths true", dockerfile)

    def test_compose_dev_mounts_workspace_and_forwards_token(self) -> None:
        compose = (ROOT / "docker-compose.dev.yml").read_text(encoding="utf-8")
        self.assertIn("realestate-viewer-dev", compose)
        self.assertIn(".devcontainer/Dockerfile", compose)
        self.assertIn(":/workspace", compose)
        self.assertIn("GH_TOKEN", compose)

    def test_dev_exec_script_uses_headless_docker_backend_never_gui(self) -> None:
        script = (ROOT / "scripts" / "dev-exec.mjs").read_text(encoding="utf-8")
        self.assertIn("com.docker.backend.exe", script)
        self.assertIn("-with-frontend=false", script)
        self.assertNotIn("Docker Desktop.exe", script)


if __name__ == "__main__":
    unittest.main()
