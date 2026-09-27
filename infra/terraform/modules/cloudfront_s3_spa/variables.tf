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
  description = "Origin domain for the backend API (ALB DNS name or backend domain)"
  type        = string
}

variable "alb_origin_path" {
  description = "Optional origin path prefix for the backend API"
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
