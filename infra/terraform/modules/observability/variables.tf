variable "environment" {
  type = string
}

variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "ecs_cluster_name" {
  type = string
}

variable "api_service_name" {
  type = string
}

variable "worker_service_name" {
  type = string
}

variable "ai_service_name" {
  type    = string
  default = ""
}

variable "ai_worker_service_name" {
  type    = string
  default = ""
}

variable "api_log_group_name" {
  type    = string
  default = ""
}

variable "worker_log_group_name" {
  type    = string
  default = ""
}

variable "ai_worker_log_group_name" {
  type    = string
  default = ""
}

variable "alb_arn_suffix" {
  type = string
}

variable "api_target_group_arn_suffix" {
  type = string
}

variable "rds_instance_id" {
  type = string
}

variable "redis_replication_group_id" {
  type = string
}

variable "alert_email" {
  description = "Optional email endpoint subscribed to operational CloudWatch alarms"
  type        = string
  default     = ""
}

variable "tags" {
  type    = map(string)
  default = {}
}

