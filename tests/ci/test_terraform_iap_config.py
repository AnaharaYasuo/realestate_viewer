"""Unit tests verifying Cloud Run Native IAP Terraform & workflow wiring."""

from __future__ import annotations

import pathlib
import unittest

import yaml

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]


class TestTerraformIapConfig(unittest.TestCase):
    def test_cloud_run_tf_defines_iap_invoker_and_custom_oauth_settings(self) -> None:
        tf_text = (REPO_ROOT / "terraform" / "cloud_run_web_service.tf").read_text(encoding="utf-8")
        self.assertIn('resource "google_project_service_identity" "iap_sa"', tf_text)
        self.assertIn('service = "iap.googleapis.com"', tf_text)
        self.assertIn('resource "google_cloud_run_v2_service_iam_member" "iap_invoker"', tf_text)
        self.assertIn('role     = "roles/run.invoker"', tf_text)
        self.assertIn('resource "google_iap_settings" "viewer_web_iap_settings"', tf_text)
        self.assertIn(
            'name = "projects/${data.google_project.current.number}/iap_web/cloud_run-${var.region}/services/${google_cloud_run_v2_service.viewer_web_service.name}"',
            tf_text,
        )
        self.assertIn("client_id     = var.iap_oauth_client_id", tf_text)
        self.assertIn("client_secret = var.iap_oauth_client_secret", tf_text)

    def test_variables_tf_marks_iap_oauth_vars_sensitive(self) -> None:
        vars_text = (REPO_ROOT / "terraform" / "variables.tf").read_text(encoding="utf-8")
        self.assertIn('variable "iap_oauth_client_id"', vars_text)
        self.assertIn('variable "iap_oauth_client_secret"', vars_text)
        self.assertGreaterEqual(vars_text.count("sensitive   = true"), 2)

    def test_workflows_wire_iap_oauth_secrets(self) -> None:
        for rel in (
            ".github/workflows/terraform-plan.yml",
            ".github/workflows/deploy-production.yml",
        ):
            data = yaml.safe_load((REPO_ROOT / rel).read_text(encoding="utf-8"))
            jobs = data["jobs"]
            target_job = jobs["terraform-plan"] if "terraform-plan" in jobs else jobs["terraform-apply"]
            env = target_job["env"]
            self.assertEqual(
                env.get("TF_VAR_iap_oauth_client_id"),
                "${{ secrets.TF_VAR_IAP_OAUTH_CLIENT_ID || '' }}",
            )
            self.assertEqual(
                env.get("TF_VAR_iap_oauth_client_secret"),
                "${{ secrets.TF_VAR_IAP_OAUTH_CLIENT_SECRET || '' }}",
            )
            self.assertEqual(
                env.get("TF_VAR_firebase_google_oauth_client_id"),
                "${{ secrets.TF_VAR_FIREBASE_GOOGLE_OAUTH_CLIENT_ID || '' }}",
            )
            self.assertEqual(
                env.get("TF_VAR_firebase_google_oauth_client_secret"),
                "${{ secrets.TF_VAR_FIREBASE_GOOGLE_OAUTH_CLIENT_SECRET || '' }}",
            )

    def test_firebase_auth_tf_defines_external_only_auth_and_keyless_adc_iam(self) -> None:
        fb_tf = (REPO_ROOT / "terraform" / "firebase_auth.tf").read_text(encoding="utf-8")
        self.assertIn('resource "google_firebase_project" "default"', fb_tf)
        self.assertIn('resource "google_firebase_web_app" "estatescope_web"', fb_tf)
        self.assertIn('resource "google_identity_platform_config" "default"', fb_tf)
        self.assertIn('resource "google_identity_platform_default_supported_idp_config" "google"', fb_tf)
        self.assertIn('idp_id        = "google.com"', fb_tf)
        self.assertIn('resource "google_secret_manager_secret" "firebase_api_key"', fb_tf)
        self.assertIn('role    = "roles/firebaseauth.editor"', fb_tf)
        self.assertIn('role               = "roles/iam.serviceAccountTokenCreator"', fb_tf)
        self.assertIn('role      = "roles/secretmanager.secretAccessor"', fb_tf)

        cloud_run_tf = (REPO_ROOT / "terraform" / "cloud_run_web_service.tf").read_text(encoding="utf-8")
        self.assertIn("iap_enabled", cloud_run_tf)
        self.assertIn("= var.iap_enabled", cloud_run_tf)
        self.assertIn("invoker_iam_disabled = !var.iap_enabled", cloud_run_tf)
        self.assertIn('name = "FIREBASE_API_KEY"', cloud_run_tf)
        self.assertIn('name  = "FIREBASE_AUTH_DOMAIN"', cloud_run_tf)
        self.assertNotIn('name  = "IAP_ENABLED"', cloud_run_tf)
        self.assertNotIn('name  = "IAP_AUDIENCE"', cloud_run_tf)

        vars_text = (REPO_ROOT / "terraform" / "variables.tf").read_text(encoding="utf-8")
        self.assertIn('variable "iap_enabled"', vars_text)
        self.assertIn('variable "firebase_google_oauth_client_id"', vars_text)
        self.assertIn('variable "firebase_google_oauth_client_secret"', vars_text)
        self.assertIn('variable "line_channel_id"', vars_text)
        self.assertGreaterEqual(vars_text.count("sensitive   = true"), 4)

        self.assertIn('resource "google_secret_manager_secret" "line_channel_secret"', fb_tf)
        self.assertIn('secret_id = "realestate-line-channel-secret-${var.environment}"', fb_tf)
        self.assertIn('name = "LINE_CHANNEL_SECRET"', cloud_run_tf)
        self.assertIn('name  = "LINE_CHANNEL_ID"', cloud_run_tf)
        self.assertIn('variable "access_control_mode"', vars_text)
        self.assertIn('name  = "ACCESS_CONTROL_MODE"', cloud_run_tf)
        self.assertIn("value = var.access_control_mode", cloud_run_tf)

        for rel in (
            ".github/workflows/terraform-plan.yml",
            ".github/workflows/deploy-production.yml",
        ):
            data = yaml.safe_load((REPO_ROOT / rel).read_text(encoding="utf-8"))
            jobs = data["jobs"]
            target_job = jobs["terraform-plan"] if "terraform-plan" in jobs else jobs["terraform-apply"]
            self.assertEqual(
                target_job["env"].get("TF_VAR_line_channel_id"),
                "${{ secrets.TF_VAR_LINE_CHANNEL_ID || '' }}",
            )


if __name__ == "__main__":
    unittest.main()
