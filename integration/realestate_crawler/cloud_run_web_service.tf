# Cloud Run Service + Native IAP for Next.js Viewer Console (EstateScope)
# AnaharaYasuo/realestate_crawler の terraform/cloud_run_web_service.tf としてそのまま配置可能
#
# 手動入力が必要なのは terraform.tfvars の allowed_google_emails のみ:
#   allowed_google_emails = ["owner@example.com"]
#
# API URL / API Key / IAP 認証 / 許可アカウント IAM はすべて Terraform が自動配線します。

variable "allowed_google_emails" {
  type        = list(string)
  description = "閲覧を許可する Google アカウントのメールアドレス一覧（terraform.tfvars で指定）"
  default     = []
}

data "google_project" "current" {
  project_id = var.project_id
}

resource "google_project_service" "iap_api" {
  service                    = "iap.googleapis.com"
  disable_dependent_services = false
  disable_on_destroy         = false
}

# 物件ビューワー専用 SA (PR #2190: viewer_invoker) に estimation_api_key シークレットのみの最小権限読取を付与
resource "google_secret_manager_secret_iam_member" "viewer_invoker_estimation_api_key" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.estimation_api_key_secret.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.viewer_invoker.email}"
}

resource "google_cloud_run_v2_service" "viewer_web_service" {
  provider = google-beta

  name        = "realestate-web-${var.environment}"
  location    = var.region
  ingress     = "INGRESS_TRAFFIC_ALL"
  iap_enabled = true # Cloud Run ネイティブ IAP（OAuth Client ID 作成・LB 不要）

  depends_on = [
    google_project_service.iap_api,
    google_cloud_run_v2_service.estimation_api_service,
    google_cloud_run_v2_service_iam_member.estimation_api_viewer_invoker,
    google_secret_manager_secret_version.estimation_api_key_version,
    google_secret_manager_secret_iam_member.viewer_invoker_estimation_api_key,
  ]

  template {
    # PR #2190 で作成された最小権限サービスアカウント（roles/run.invoker のみ付与済）を使用
    service_account = google_service_account.viewer_invoker.email

    scaling {
      min_instance_count = 0 # アイドル時0台 (待機コスト¥0)
      max_instance_count = 2
    }

    containers {
      image = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.crawler_repo.name}/web:latest"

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

      # 既存 realestate-api の URL を Terraform が自動注入（手入力不要）
      env {
        name  = "REALESTATE_API_BASE_URL"
        value = google_cloud_run_v2_service.estimation_api_service.uri
      }

      # 既存 Secret Manager の API Key を自動参照（手入力不要）
      env {
        name = "REALESTATE_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.estimation_api_key_secret.secret_id
            version = "latest"
          }
        }
      }

      # IAP ヘッダー暗号検証を自動有効化（X-Goog-IAP-JWT-Assertion + IAP_AUDIENCE 検証必須）
      env {
        name  = "IAP_ENABLED"
        value = "true"
      }

      env {
        name  = "IAP_AUDIENCE"
        value = "/projects/${data.google_project.current.number}/locations/${var.region}/services/realestate-web-${var.environment}"
      }

      # 許可メールアドレス一覧をアプリ側の二重チェックにも自動同期
      env {
        name  = "ALLOWED_GOOGLE_EMAILS"
        value = join(",", var.allowed_google_emails)
      }
    }
  }
}

# 許可した Google アカウントにのみ IAP 経由アクセスを付与
resource "google_iap_web_cloud_run_service_iam_member" "allowed_viewers" {
  provider = google-beta
  for_each = toset(var.allowed_google_emails)

  project                = var.project_id
  location               = var.region
  cloud_run_service_name = google_cloud_run_v2_service.viewer_web_service.name
  role                   = "roles/iap.httpsResourceAccessor"
  member                 = "user:${each.value}"
}

output "viewer_web_service_url" {
  description = "Cloud Run Viewer Console URL (IAP Protected)"
  value       = google_cloud_run_v2_service.viewer_web_service.uri
}
