variable "environment" {
  description = "Deployment environment name (e.g., staging, prod)"
  type        = string
}

variable "aws_region" {
  description = "AWS region"
  type        = string
}

variable "vpc_id" {
  description = "VPC ID"
  type        = string
}

variable "public_subnet_ids" {
  description = "Public subnet IDs across 2+ AZs for ALB"
  type        = list(string)
}

variable "private_app_subnet_ids" {
  description = "Private subnet IDs across 2+ AZs for ECS Fargate tasks"
  type        = list(string)
}

variable "alb_security_group_id" {
  description = "Security group ID for the ALB"
  type        = string
}

variable "ecs_tasks_security_group_id" {
  description = "Security group ID for ECS Fargate tasks"
  type        = string
}

variable "data_kms_key_arn" {
  description = "KMS CMK ARN for CloudWatch Logs and ECR encryption"
  type        = string
}

variable "ecs_task_execution_role_arn" {
  description = "IAM role ARN for ECS task execution"
  type        = string
}

variable "ecs_task_role_arn" {
  description = "IAM role ARN assumed by ECS task containers"
  type        = string
}

variable "database_secret_arn" {
  description = "Secrets Manager ARN for database credentials"
  type        = string
}

variable "redis_secret_arn" {
  description = "Secrets Manager ARN for Redis credentials"
  type        = string
}

variable "app_secret_arn" {
  description = "Secrets Manager ARN for app runtime secrets"
  type        = string
}

variable "uploads_bucket_name" {
  description = "S3 uploads bucket name passed to API and AI containers"
  type        = string
}

variable "domain_name" {
  description = "Primary production domain name"
  type        = string
}

variable "domain_aliases" {
  description = "Additional domain aliases allowed for CORS"
  type        = list(string)
  default     = []
}

variable "api_domain_name" {
  description = "Optional dedicated API domain (e.g., api.pillar.divyanshusoni.com) for isolated API and SSE routing"
  type        = string
  default     = ""
}

variable "alb_idle_timeout" {
  description = "ALB idle timeout in seconds (must accommodate SSE keepalives/long-running requests)"
  type        = number
  default     = 120

  validation {
    condition     = var.alb_idle_timeout >= 60 && var.alb_idle_timeout <= 4000
    error_message = "alb_idle_timeout must be between 60 and 4000 seconds."
  }
}

variable "alb_certificate_arn" {
  description = "Regional ACM certificate ARN for ALB HTTPS listener"
  type        = string
  default     = ""
}

variable "alb_deletion_protection" {
  description = "Enable ALB deletion protection"
  type        = bool
  default     = true
}

variable "image_tag" {
  description = "Immutable Git SHA container image tag deployed across ECS services"
  type        = string
  default     = "initial"
}

variable "api_min_capacity" {
  description = "Minimum ECS Fargate tasks for API service (must be >= 2 for HA)"
  type        = number
  default     = 2

  validation {
    condition     = var.api_min_capacity >= 2
    error_message = "api_min_capacity must be >= 2 to guarantee Multi-AZ high availability."
  }
}

variable "api_max_capacity" {
  type    = number
  default = 10
}

variable "worker_min_capacity" {
  description = "Minimum ECS Fargate tasks for BullMQ worker service (must be >= 2 for HA)"
  type        = number
  default     = 2

  validation {
    condition     = var.worker_min_capacity >= 2
    error_message = "worker_min_capacity must be >= 2 to guarantee Multi-AZ high availability."
  }
}

variable "worker_max_capacity" {
  type    = number
  default = 8
}

variable "docs_min_capacity" {
  description = "Minimum ECS Fargate tasks for Docs service (must be >= 2 for HA)"
  type        = number
  default     = 2

  validation {
    condition     = var.docs_min_capacity >= 2
    error_message = "docs_min_capacity must be >= 2 to guarantee Multi-AZ high availability."
  }
}

variable "docs_max_capacity" {
  type    = number
  default = 4
}

variable "pillar_ai_enabled" {
  description = "Whether PillarAI services run non-zero desired count"
  type        = bool
  default     = false
}

variable "ai_min_capacity" {
  type    = number
  default = 2
}

variable "ai_worker_min_capacity" {
  type    = number
  default = 2
}

variable "pgbouncer_image" {
  description = "Co-located PgBouncer sidecar image digest/tag"
  type        = string
  default     = "edoburu/pgbouncer:v1.23.1-p2"
}

variable "tags" {
  description = "Common resource tags"
  type        = map(string)
  default     = {}
}

