variable "project_id" {
  type        = string
  description = "GCP Project ID"
  default     = "sumifu"
}

variable "region" {
  type        = string
  description = "GCP Region"
  default     = "asia-northeast1"
}

variable "environment" {
  type        = string
  description = "Deployment environment (e.g. prod)"
  default     = "prod"
}

variable "allowed_google_emails" {
  type        = list(string)
  description = "Google account emails allowed via Cloud Run Native IAP"
  default     = []
}

variable "iap_oauth_client_id" {
  type        = string
  description = "Custom OAuth 2.0 client ID for Cloud Run Native IAP (required for no-organization projects)"
  default     = ""
  sensitive   = true
}

variable "iap_oauth_client_secret" {
  type        = string
  description = "Custom OAuth 2.0 client secret for Cloud Run Native IAP"
  default     = ""
  sensitive   = true
}
