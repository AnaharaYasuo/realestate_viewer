# Firebase Authentication & Identity Toolkit Infrastructure (Issue #101)
# External-account-only authentication (Google / Phase 2 LINE Custom Token / Future Apple).
# Email/password, SMS phone auth, and anonymous auth are explicitly disabled to stay in free tier (50k MAU).

resource "google_project_service" "firebase_api" {
  project                    = var.project_id
  service                    = "firebase.googleapis.com"
  disable_dependent_services = false
  disable_on_destroy         = false
}

resource "google_project_service" "identitytoolkit_api" {
  project                    = var.project_id
  service                    = "identitytoolkit.googleapis.com"
  disable_dependent_services = false
  disable_on_destroy         = false
}

resource "google_project_service" "iamcredentials_api" {
  project                    = var.project_id
  service                    = "iamcredentials.googleapis.com"
  disable_dependent_services = false
  disable_on_destroy         = false
}

resource "google_firebase_project" "default" {
  provider = google-beta
  project  = var.project_id

  depends_on = [
    google_project_service.firebase_api,
  ]
}

resource "google_firebase_web_app" "estatescope_web" {
  provider        = google-beta
  project         = var.project_id
  display_name    = "estatescope-web"
  deletion_policy = "ABANDON"

  depends_on = [
    google_firebase_project.default,
  ]
}

data "google_firebase_web_app_config" "estatescope_web" {
  provider   = google-beta
  project    = var.project_id
  web_app_id = google_firebase_web_app.estatescope_web.app_id
}

resource "google_identity_platform_config" "default" {
  project                    = var.project_id
  authorized_domains         = var.firebase_authorized_domains
  autodelete_anonymous_users = true

  sign_in {
    allow_duplicate_emails = false

    anonymous {
      enabled = false
    }

    email {
      enabled           = false
      password_required = true
    }

    phone_number {
      enabled = false
    }
  }

  depends_on = [
    google_project_service.identitytoolkit_api,
    google_firebase_project.default,
  ]
}

import {
  to = google_identity_platform_default_supported_idp_config.google[0]
  id = "projects/sumifu/defaultSupportedIdpConfigs/google.com"
}

resource "google_identity_platform_default_supported_idp_config" "google" {
  count = var.firebase_google_oauth_client_id != "" && var.firebase_google_oauth_client_secret != "" ? 1 : 0

  project       = var.project_id
  enabled       = true
  idp_id        = "google.com"
  client_id     = var.firebase_google_oauth_client_id
  client_secret = var.firebase_google_oauth_client_secret

  depends_on = [
    google_identity_platform_config.default,
  ]
}

resource "google_secret_manager_secret" "firebase_api_key" {
  project   = var.project_id
  secret_id = "realestate-firebase-api-key-${var.environment}"

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_iam_member" "viewer_invoker_firebase_api_key" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.firebase_api_key.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${data.google_service_account.viewer_invoker.email}"
}

# Keyless ADC permissions for Firebase Admin SDK on Cloud Run
# - roles/firebaseauth.editor: createSessionCookie, verifySessionCookie(checkRevoked=true), revokeRefreshTokens
# - roles/iam.serviceAccountTokenCreator (self): signBlob for Phase 2 LINE createCustomToken()
resource "google_project_iam_member" "viewer_invoker_firebase_auth_editor" {
  project = var.project_id
  role    = "roles/firebaseauth.editor"
  member  = "serviceAccount:${data.google_service_account.viewer_invoker.email}"
}

resource "google_service_account_iam_member" "viewer_invoker_self_token_creator" {
  service_account_id = data.google_service_account.viewer_invoker.name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${data.google_service_account.viewer_invoker.email}"
}

# Phase 2 LINE Login Channel Secret (Secret Manager container + Cloud Run SA accessor)
resource "google_secret_manager_secret" "line_channel_secret" {
  project   = var.project_id
  secret_id = "realestate-line-channel-secret-${var.environment}"

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_iam_member" "viewer_invoker_line_channel_secret" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.line_channel_secret.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${data.google_service_account.viewer_invoker.email}"
}
