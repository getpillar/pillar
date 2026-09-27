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
  description = "Origin domain for the backend API (ALB DNS name or backend domain)"
  type        = string
  default     = "api.pillar.divyanshusoni.com"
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
