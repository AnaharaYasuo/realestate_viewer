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
