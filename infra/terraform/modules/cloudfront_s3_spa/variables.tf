variable "environment" {
  description = "Deployment environment (e.g., prod, staging)"
  type        = string
  default     = "prod"
}

variable "domain_name" {
  description = "Custom domain name for the CloudFront distribution (e.g., pillar.divyanshusoni.com)"
  type        = string
  default     = "pillar.divyanshusoni.com"
}

variable "domain_aliases" {
  description = "List of domain aliases (CNAMEs) for the CloudFront distribution"
  type        = list(string)
  default     = []
}

variable "acm_certificate_arn" {
  description = "ARN of ACM SSL certificate in us-east-1 (required if domain_name or domain_aliases is used)"
  type        = string
  default     = ""
}

variable "alb_origin_domain" {
  description = "Origin domain for the backend API (ALB DNS name or api.<domain>)"
  type        = string
}

variable "alb_origin_path" {
  description = "Optional origin path prefix for the backend API"
  type        = string
  default     = ""
}

variable "alb_origin_protocol_policy" {
  description = "Origin protocol policy for CloudFront-to-ALB traffic"
  type        = string
  default     = "https-only"

  validation {
    condition     = contains(["https-only", "match-viewer", "http-only"], var.alb_origin_protocol_policy)
    error_message = "alb_origin_protocol_policy must be one of: https-only, match-viewer, http-only."
  }
}

variable "alb_origin_read_timeout" {
  description = "Origin read timeout in seconds for ALB behaviors (default AWS quota max is 60s; raise up to 180s after AWS quota increase or set enable_api_proxy_behaviors=false to isolate SSE to api.<domain>)"
  type        = number
  default     = 60

  validation {
    condition     = var.alb_origin_read_timeout >= 1 && var.alb_origin_read_timeout <= 180
    error_message = "alb_origin_read_timeout must be between 1 and 180 seconds."
  }
}

variable "alb_origin_keepalive_timeout" {
  description = "Origin keepalive timeout in seconds for ALB origin"
  type        = number
  default     = 60

  validation {
    condition     = var.alb_origin_keepalive_timeout >= 1 && var.alb_origin_keepalive_timeout <= 180
    error_message = "alb_origin_keepalive_timeout must be between 1 and 180 seconds."
  }
}

variable "enable_api_proxy_behaviors" {
  description = "Route /api/* and /health through CloudFront to ALB; set false when isolating API and long-lived SSE traffic directly to api.<domain>"
  type        = bool
  default     = true
}

variable "api_domain_name" {
  description = "Optional dedicated API origin domain (e.g., api.pillar.divyanshusoni.com) for isolated API and SSE routing"
  type        = string
  default     = ""
}

variable "waf_web_acl_arn" {
  description = "Optional CLOUDFRONT-scoped AWS WAFv2 WebACL ARN (must be in us-east-1)"
  type        = string
  default     = ""
}

variable "s3_bucket_name" {
  description = "Globally unique name for the S3 bucket hosting the React SPA"
  type        = string
}

variable "price_class" {
  description = "CloudFront distribution price class (PriceClass_100, PriceClass_200, PriceClass_All)"
  type        = string
  default     = "PriceClass_100"
}

variable "tags" {
  description = "Tags to apply to all AWS resources"
  type        = map(string)
  default = {
    Project   = "Pillar"
    ManagedBy = "Terraform"
  }
}
