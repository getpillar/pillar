variable "environment" {
  description = "Deployment environment name (e.g., staging, prod)"
  type        = string
}

variable "vpc_cidr" {
  description = "CIDR block for the Pillar VPC"
  type        = string
  default     = "10.20.0.0/16"
}

variable "az_count" {
  description = "Number of Availability Zones to span (minimum 2 for HA)"
  type        = number
  default     = 2

  validation {
    condition     = var.az_count >= 2
    error_message = "az_count must be at least 2 to avoid a single-AZ SPOF."
  }
}

variable "flow_logs_retention_days" {
  description = "CloudWatch Log retention for VPC Flow Logs"
  type        = number
  default     = 30
}

variable "tags" {
  description = "Common resource tags"
  type        = map(string)
  default     = {}
}

