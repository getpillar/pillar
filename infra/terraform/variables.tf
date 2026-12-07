variable "aws_region" {
  description = "AWS region for primary resources"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment (e.g., prod, staging)"
  type        = string
  default     = "prod"
}

variable "domain_name" {
  description = "Custom domain name (e.g., pillar.divyanshusoni.com)"
  type        = string
  default     = "pillar.divyanshusoni.com"
}

variable "domain_aliases" {
  description = "List of domain aliases (CNAMEs)"
  type        = list(string)
  default     = []
}

variable "acm_certificate_arn" {
  description = "ARN of ACM SSL certificate in us-east-1"
  type        = string
  default     = ""
}

variable "alb_origin_domain" {
  description = "Optional custom origin domain for backend API (defaults to ALB DNS from ecs_cluster)"
  type        = string
  default     = ""
}

variable "alb_certificate_arn" {
  description = "Regional ACM certificate ARN attached to the ALB HTTPS listener"
  type        = string
  default     = ""
}

variable "vpc_cidr" {
  description = "VPC CIDR block"
  type        = string
  default     = "10.20.0.0/16"
}

variable "az_count" {
  description = "Number of Availability Zones for Multi-AZ deployment (minimum 2)"
  type        = number
  default     = 2
}

variable "postgres_instance_class" {
  description = "RDS PostgreSQL Multi-AZ instance class"
  type        = string
  default     = "db.t4g.medium"
}

variable "postgres_backup_retention_days" {
  description = "Automated RDS backup retention in days for PITR"
  type        = number
  default     = 35
}

variable "deletion_protection" {
  description = "Protect stateful RDS and ALB resources from accidental deletion"
  type        = bool
  default     = true
}

variable "redis_node_type" {
  description = "ElastiCache Redis node type"
  type        = string
  default     = "cache.t4g.small"
}

variable "redis_num_cache_clusters" {
  description = "Number of Redis cache nodes across AZs (minimum 2)"
  type        = number
  default     = 2
}

variable "uploads_bucket_name" {
  description = "Optional override for durable S3 uploads bucket name"
  type        = string
  default     = ""
}

variable "backups_bucket_name" {
  description = "Optional override for S3 backups bucket name"
  type        = string
  default     = ""
}

variable "image_tag" {
  description = "Immutable Git SHA container image tag for ECS task definitions"
  type        = string
  default     = "initial"
}

variable "api_min_capacity" {
  description = "Minimum running API Fargate tasks (Multi-AZ HA requires >= 2)"
  type        = number
  default     = 2
}

variable "worker_min_capacity" {
  description = "Minimum running worker Fargate tasks (Multi-AZ HA requires >= 2)"
  type        = number
  default     = 2
}

variable "docs_min_capacity" {
  description = "Minimum running docs Fargate tasks (Multi-AZ HA requires >= 2)"
  type        = number
  default     = 2
}

variable "pillar_ai_enabled" {
  description = "Enable PillarAI ECS Fargate services"
  type        = bool
  default     = false
}

variable "alert_email" {
  description = "Operational email address for CloudWatch/SNS alarms"
  type        = string
  default     = ""
}

variable "s3_bucket_name" {
  description = "Globally unique name for the S3 bucket hosting the React SPA"
  type        = string
  default     = "pillar-web-spa-prod"
}

variable "price_class" {
  description = "CloudFront distribution price class"
  type        = string
  default     = "PriceClass_100"
}
