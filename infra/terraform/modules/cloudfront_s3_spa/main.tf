terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
  }
}

# ==============================================================================
# S3 Bucket for React SPA Static Build Assets
# ==============================================================================

resource "aws_s3_bucket" "spa" {
  bucket        = var.s3_bucket_name
  force_destroy = false

  tags = merge(var.tags, {
    Name        = var.s3_bucket_name
    Environment = var.environment
    Component   = "Frontend-SPA"
  })
}

resource "aws_s3_bucket_versioning" "spa" {
  bucket = aws_s3_bucket.spa.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "spa" {
  bucket = aws_s3_bucket.spa.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "spa" {
  bucket = aws_s3_bucket.spa.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ==============================================================================
# CloudFront Origin Access Control (OAC) for Private S3 Access
# ==============================================================================

resource "aws_cloudfront_origin_access_control" "spa_oac" {
  name                              = "${var.s3_bucket_name}-oac"
  description                       = "OAC for Pillar React SPA S3 Bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# S3 Bucket Policy allowing ONLY the CloudFront distribution via OAC
resource "aws_s3_bucket_policy" "spa_policy" {
  bucket = aws_s3_bucket.spa.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AllowCloudFrontServicePrincipalReadOnly"
        Effect    = "Allow"
        Principal = {
          Service = "cloudfront.amazonaws.com"
        }
        Action   = "s3:GetObject"
        Resource = "${aws_s3_bucket.spa.arn}/*"
        Condition = {
          StringEquals = {
            "AWS:SourceArn" = aws_cloudfront_distribution.main.arn
          }
        }
      }
    ]
  })
}

# ==============================================================================
# Security Response Headers Policy
# ==============================================================================

resource "aws_cloudfront_response_headers_policy" "security_headers" {
  name    = "pillar-${var.environment}-security-headers"
  comment = "Enterprise security headers for Pillar CloudFront distribution"

  security_headers_config {
    content_type_options {
      override = true
    }
    frame_options {
      frame_option = "SAMEORIGIN"
      override     = true
    }
    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }
    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      preload                    = true
      override                   = true
    }
    xss_protection {
      mode_block = true
      protection = true
      override   = true
    }
  }

  custom_headers_config {
    items {
      header   = "Permissions-Policy"
      value    = "camera=(), microphone=(), geolocation=()"
      override = true
    }
  }
}

# ==============================================================================
# CloudFront Distribution
# Dual Origins:
# 1. S3 Bucket (Private via OAC) -> React SPA (/*, /assets/*)
# 2. ALB / API Gateway -> Dynamic Backend API (/api/*, /health)
# ==============================================================================

locals {
  s3_origin_id  = "S3-Pillar-SPA-${var.environment}"
  alb_origin_id = "ALB-Pillar-API-${var.environment}"

  # AWS Managed Policy IDs
  managed_caching_optimized_id        = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  managed_caching_disabled_id         = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
  managed_all_viewer_except_host_id   = "b689b0a8-53d0-40ab-baf2-68738e2966ac"
}

resource "aws_cloudfront_distribution" "main" {
  enabled             = true
  is_ipv6_enabled     = true
  comment             = "Pillar SaaS Edge Distribution (${var.environment})"
  default_root_object = "index.html"
  price_class         = var.price_class
  aliases             = length(var.domain_aliases) > 0 ? var.domain_aliases : (var.domain_name != "" ? [var.domain_name] : [])

  # ----------------------------------------------------------------------------
  # Origin 1: S3 Bucket (React SPA)
  # ----------------------------------------------------------------------------
  origin {
    domain_name              = aws_s3_bucket.spa.bucket_regional_domain_name
    origin_id                = local.s3_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.spa_oac.id
  }

  # ----------------------------------------------------------------------------
  # Origin 2: ALB / Backend API (Fastify API & AI Gateway)
  # ----------------------------------------------------------------------------
  origin {
    domain_name = var.alb_origin_domain
    origin_id   = local.alb_origin_id
    origin_path = var.alb_origin_path

    custom_origin_config {
      http_port                = 80
      https_port               = 443
      origin_protocol_policy   = "https-only"
      origin_ssl_protocols     = ["TLSv1.2"]
      origin_keepalive_timeout = 60
      origin_read_timeout      = 60
    }
  }

  # ----------------------------------------------------------------------------
  # Default Cache Behavior: React SPA fallback (S3 Origin)
  # ----------------------------------------------------------------------------
  default_cache_behavior {
    target_origin_id       = local.s3_origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    cache_policy_id            = local.managed_caching_optimized_id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security_headers.id
  }

  # ----------------------------------------------------------------------------
  # Ordered Cache Behavior 1: Long-lived immutable static assets (/assets/*)
  # Vite outputs content-hashed bundles into /assets/
  # ----------------------------------------------------------------------------
  ordered_cache_behavior {
    path_pattern           = "/assets/*"
    target_origin_id       = local.s3_origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    cache_policy_id            = local.managed_caching_optimized_id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security_headers.id
  }

  # ----------------------------------------------------------------------------
  # Ordered Cache Behavior 2: HTML entrypoints (always revalidate / no stale cache)
  # ----------------------------------------------------------------------------
  ordered_cache_behavior {
    path_pattern           = "/index.html"
    target_origin_id       = local.s3_origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    cache_policy_id            = local.managed_caching_disabled_id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security_headers.id
  }

  # ----------------------------------------------------------------------------
  # Ordered Cache Behavior 3: Dynamic API Routes (/api/*)
  # Passthrough to ALB Origin with ZERO edge caching and all headers forwarded
  # ----------------------------------------------------------------------------
  ordered_cache_behavior {
    path_pattern           = "/api/*"
    target_origin_id       = local.alb_origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    cache_policy_id          = local.managed_caching_disabled_id
    origin_request_policy_id = local.managed_all_viewer_except_host_id
  }

  # ----------------------------------------------------------------------------
  # Ordered Cache Behavior 4: Health Check Endpoint (/health)
  # ----------------------------------------------------------------------------
  ordered_cache_behavior {
    path_pattern           = "/health"
    target_origin_id       = local.alb_origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = false

    cache_policy_id          = local.managed_caching_disabled_id
    origin_request_policy_id = local.managed_all_viewer_except_host_id
  }

  # ----------------------------------------------------------------------------
  # Custom Error Responses for Single Page Application (SPA) Deep-Linking
  # Maps 403 / 404 from S3 back to /index.html with HTTP 200 OK
  # ----------------------------------------------------------------------------
  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  # ----------------------------------------------------------------------------
  # SSL / TLS Certificate Configuration
  # ----------------------------------------------------------------------------
  viewer_certificate {
    acm_certificate_arn            = var.acm_certificate_arn != "" ? var.acm_certificate_arn : null
    cloudfront_default_certificate = var.acm_certificate_arn == ""
    ssl_support_method             = var.acm_certificate_arn != "" ? "sni-only" : null
    minimum_protocol_version       = var.acm_certificate_arn != "" ? "TLSv1.2_2021" : null
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  tags = merge(var.tags, {
    Name        = "pillar-${var.environment}-cdn"
    Environment = var.environment
  })
}
