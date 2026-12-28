output "viewer_web_service_url" {
  description = "Cloud Run Viewer Console URL (Native IAP protected)"
  value       = google_cloud_run_v2_service.viewer_web_service.uri
}

output "viewer_web_service_name" {
  description = "Cloud Run Viewer Console Service Name"
  value       = google_cloud_run_v2_service.viewer_web_service.name
}

output "artifact_registry_image_base" {
  description = "Artifact Registry image base path for viewer container"
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${data.google_artifact_registry_repository.crawler_repo.name}/web"
}
