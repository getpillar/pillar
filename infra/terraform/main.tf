terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# Provider for CloudFront ACM certificate (CloudFront requires ACM certs in us-east-1)
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
}

module "frontend_cdn" {
  source = "./modules/cloudfront_s3_spa"

  environment         = var.environment
  domain_name         = var.domain_name
  domain_aliases      = var.domain_aliases
  acm_certificate_arn = var.acm_certificate_arn
  alb_origin_domain   = var.alb_origin_domain
  s3_bucket_name      = var.s3_bucket_name
  price_class         = var.price_class

  tags = {
    Project     = "Pillar"
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}
