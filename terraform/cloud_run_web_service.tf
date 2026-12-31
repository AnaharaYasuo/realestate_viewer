# Cloud Run v2 + Native IAP (infrastructure gate) + Firebase Authentication for EstateScope Viewer
# Shared backend resources from realestate_crawler are referenced read-only via data sources.

data "google_project" "current" {
  project_id = var.project_id
}

data "google_artifact_registry_repository" "crawler_repo" {
  location      = var.region
  repository_id = "realestate-crawler-${var.environment}"
}

data "google_cloud_run_v2_service" "estimation_api_service" {
  name     = "realestate-api-${var.environment}"
  location = var.region
}

data "google_service_account" "viewer_invoker" {
  account_id = "viewer-api-invoker-${var.environment}"
}

data "google_secret_manager_secret" "estimation_api_key_secret" {
  secret_id = "realestate-estimation-api-key-${var.environment}"
}

resource "google_project_service" "iap_api" {
  service                    = "iap.googleapis.com"
  disable_dependent_services = false
  disable_on_destroy         = false
}

resource "google_secret_manager_secret_iam_member" "viewer_invoker_estimation_api_key" {
  project   = var.project_id
  secret_id = data.google_secret_manager_secret.estimation_api_key_secret.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${data.google_service_account.viewer_invoker.email}"
}

resource "google_cloud_run_v2_service" "viewer_web_service" {
  provider = google-beta

  name                 = "realestate-web-${var.environment}"
  location             = var.region
  ingress              = "INGRESS_TRAFFIC_ALL"
  iap_enabled          = var.iap_enabled
  invoker_iam_disabled = !var.iap_enabled

  depends_on = [
    google_project_service.iap_api,
    google_secret_manager_secret_iam_member.viewer_invoker_estimation_api_key,
    google_secret_manager_secret_iam_member.viewer_invoker_firebase_api_key,
    google_secret_manager_secret_iam_member.viewer_invoker_line_channel_secret,
    google_project_iam_member.viewer_invoker_firebase_auth_editor,
  ]

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
    ]
  }

  template {
    service_account = data.google_service_account.viewer_invoker.email

    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    containers {
      image = "${var.region}-docker.pkg.dev/${var.project_id}/${data.google_artifact_registry_repository.crawler_repo.name}/web:latest"

      ports {
        container_port = 3000
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = true
      }

      env {
        name  = "REALESTATE_API_BASE_URL"
        value = data.google_cloud_run_v2_service.estimation_api_service.uri
      }

      env {
        name = "REALESTATE_API_KEY"
        value_source {
          secret_key_ref {
            secret  = data.google_secret_manager_secret.estimation_api_key_secret.secret_id
            version = "latest"
          }
        }
      }

      env {
        name = "FIREBASE_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.firebase_api_key.secret_id
            version = "latest"
          }
        }
      }

      env {
        name  = "FIREBASE_AUTH_DOMAIN"
        value = data.google_firebase_web_app_config.estatescope_web.auth_domain
      }

      env {
        name  = "FIREBASE_PROJECT_ID"
        value = var.project_id
      }

      env {
        name  = "FIREBASE_APP_ID"
        value = google_firebase_web_app.estatescope_web.app_id
      }

      env {
        name  = "FIREBASE_SESSION_MAX_AGE_DAYS"
        value = "5"
      }

      env {
        name  = "APP_ORIGIN"
        value = var.app_origin
      }

      env {
        name  = "ACCESS_CONTROL_MODE"
        value = var.access_control_mode
      }

      dynamic "env" {
        for_each = var.line_channel_id != "" ? [1] : []
        content {
          name  = "LINE_CHANNEL_ID"
          value = var.line_channel_id
        }
      }

      dynamic "env" {
        for_each = var.line_channel_id != "" ? [1] : []
        content {
          name = "LINE_CHANNEL_SECRET"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.line_channel_secret.secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }
}

resource "google_project_service_identity" "iap_sa" {
  provider = google-beta

  project = var.project_id
  service = "iap.googleapis.com"

  depends_on = [
    google_project_service.iap_api,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "iap_invoker" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.viewer_web_service.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_project_service_identity.iap_sa.email}"
}

resource "google_iap_settings" "viewer_web_iap_settings" {
  count = var.iap_oauth_client_id != "" && var.iap_oauth_client_secret != "" ? 1 : 0

  name = "projects/${data.google_project.current.number}/iap_web/cloud_run-${var.region}/services/${google_cloud_run_v2_service.viewer_web_service.name}"

  access_settings {
    oauth_settings {
      client_id     = var.iap_oauth_client_id
      client_secret = var.iap_oauth_client_secret
    }
  }

  depends_on = [
    google_cloud_run_v2_service.viewer_web_service,
  ]
}

resource "google_iap_web_cloud_run_service_iam_member" "allowed_viewers" {
  provider = google-beta
  for_each = toset(var.allowed_google_emails)

  project                = var.project_id
  location               = var.region
  cloud_run_service_name = google_cloud_run_v2_service.viewer_web_service.name
  role                   = "roles/iap.httpsResourceAccessor"
  member                 = "user:${each.value}"
}
