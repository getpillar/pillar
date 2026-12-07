variable "environment" {
  description = "Deployment environment name (e.g., staging, prod)"
  type        = string
}

variable "aws_region" {
  description = "AWS region for KMS Logs service principal"
  type        = string
}

variable "uploads_bucket_name" {
  description = "Name of the durable S3 uploads bucket (for ECS task role least-privilege policy)"
  type        = string
}

variable "secret_recovery_window_days" {
  description = "Secrets Manager recovery window in days (7-30)"
  type        = number
  default     = 30
}

variable "tags" {
  description = "Common resource tags"
  type        = map(string)
  default     = {}
}
