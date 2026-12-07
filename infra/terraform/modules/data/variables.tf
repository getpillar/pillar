variable "environment" {
  description = "Deployment environment name (e.g., staging, prod)"
  type        = string
}

variable "isolated_subnet_ids" {
  description = "Isolated multi-AZ subnets for RDS and ElastiCache"
  type        = list(string)
}

variable "rds_security_group_id" {
  description = "Security group ID for RDS PostgreSQL"
  type        = string
}

variable "redis_security_group_id" {
  description = "Security group ID for ElastiCache Redis"
  type        = string
}

variable "data_kms_key_arn" {
  description = "KMS CMK ARN for data encryption at rest"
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

variable "postgres_instance_class" {
  description = "RDS PostgreSQL instance class"
  type        = string
  default     = "db.t4g.medium"
}

variable "postgres_allocated_storage" {
  description = "Initial allocated storage in GB"
  type        = number
  default     = 50
}

variable "postgres_max_allocated_storage" {
  description = "Maximum autoscaled storage in GB"
  type        = number
  default     = 500
}

variable "postgres_backup_retention_days" {
  description = "Automated RDS backup retention in days (PITR)"
  type        = number
  default     = 35

  validation {
    condition     = var.postgres_backup_retention_days >= 7
    error_message = "postgres_backup_retention_days must be at least 7 for production PITR."
  }
}

variable "deletion_protection" {
  description = "Prevent accidental deletion of production RDS instance"
  type        = bool
  default     = true
}

variable "redis_node_type" {
  description = "ElastiCache Redis node type"
  type        = string
  default     = "cache.t4g.small"
}

variable "redis_num_cache_clusters" {
  description = "Number of Redis nodes (minimum 2 across AZs for automatic failover)"
  type        = number
  default     = 2

  validation {
    condition     = var.redis_num_cache_clusters >= 2
    error_message = "redis_num_cache_clusters must be >= 2 for Multi-AZ automatic failover."
  }
}

variable "uploads_bucket_name" {
  description = "Durable S3 bucket name for tenant document & construction media uploads"
  type        = string
}

variable "backups_bucket_name" {
  description = "Durable S3 bucket name for database exports and audit archives"
  type        = string
}

variable "tags" {
  description = "Common resource tags"
  type        = map(string)
  default     = {}
}

