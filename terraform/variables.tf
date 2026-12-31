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

variable "iap_enabled" {
  type        = bool
  description = "Infrastructure-level Cloud Run Native IAP gate (true = legacy IAP gate, false = app-level Firebase Auth gate with ACCESS_CONTROL_MODE)"
  default     = false
}

variable "allowed_google_emails" {
  type        = list(string)
  description = "Google account emails allowed via Cloud Run Native IAP while iap_enabled=true"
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

variable "app_origin" {
  type        = string
  description = "Canonical public origin URL of EstateScope Viewer (used for CSRF Origin validation)"
  default     = "https://realestate-web-prod-62ys4zbasq-an.a.run.app"
}

variable "firebase_authorized_domains" {
  type        = list(string)
  description = "Authorized domains allowed to initiate Firebase Authentication sign-in flows"
  default = [
    "sumifu.firebaseapp.com",
    "sumifu.web.app",
    "realestate-web-prod-62ys4zbasq-an.a.run.app",
    "localhost",
  ]
}

variable "firebase_google_oauth_client_id" {
  type        = string
  description = "Optional Google OAuth 2.0 Web Client ID for Firebase Auth google.com provider"
  default     = ""
  sensitive   = true
}

variable "firebase_google_oauth_client_secret" {
  type        = string
  description = "Optional Google OAuth 2.0 Web Client Secret for Firebase Auth google.com provider"
  default     = ""
  sensitive   = true
}

variable "line_channel_id" {
  type        = string
  description = "Optional LINE Login Channel ID (Phase 2; when non-empty, mounts LINE_CHANNEL_ID and LINE_CHANNEL_SECRET on Cloud Run)"
  default     = ""
}

variable "access_control_mode" {
  type        = string
  description = "Application-level access gate mode (owner_only = closed owner-only mode with Firebase Auth UI, public = public guest browse + login)"
  default     = "owner_only"

  validation {
    condition     = contains(["owner_only", "public"], var.access_control_mode)
    error_message = "access_control_mode must be either \"owner_only\" or \"public\"."
  }
}
