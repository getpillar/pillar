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
        Sid    = "AllowCloudFrontServicePrincipalReadOnly"
        Effect = "Allow"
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
# CloudFront Function: SPA Client-Side Route Rewriting (Viewer Request)
# Scoped exclusively to default_cache_behavior so /api/* and /health 403/404
# JSON responses from the origin are NEVER rewritten to /index.html 200 OK.
# ==============================================================================

resource "aws_cloudfront_function" "spa_rewrite" {
  name    = "pillar-${var.environment}-spa-rewrite"
  runtime = "cloudfront-js-2.0"
  comment = "Rewrite extensionless SPA routes to /index.html without affecting /api/* or static assets"
  publish = true
  code    = <<-EOF
    function handler(event) {
      var request = event.request;
      var uri = request.uri || "/";

      // Defense-in-depth: never rewrite API, health, or Vite asset paths
      if (
        uri === "/api" ||
        uri.indexOf("/api/") === 0 ||
        uri === "/health" ||
        uri.indexOf("/health/") === 0 ||
        uri.indexOf("/assets/") === 0
      ) {
        return request;
      }

      // Rewrite root, trailing-slash, and extensionless SPA routes to /index.html
      // Static files (e.g., /sw.js, /manifest.webmanifest, /landing/hero.png) retain their path
      var lastSlash = uri.lastIndexOf("/");
      var lastSegment = lastSlash >= 0 ? uri.substring(lastSlash + 1) : uri;
      if (uri === "/" || lastSegment === "" || lastSegment.indexOf(".") === -1) {
        request.uri = "/index.html";
      }

      return request;
    }
  EOF
}

# ==============================================================================
# CloudFront Distribution
# Origins:
# 1. S3 Bucket (Private via OAC) -> React SPA (/*, /assets/*)
# 2. ALB / Backend API (optional) -> Dynamic Backend API (/api/*, /health)
#    Or isolated to dedicated api.<domain> ALB endpoint for >60s SSE streams.
# ==============================================================================

locals {
  s3_origin_id  = "S3-Pillar-SPA-${var.environment}"
  alb_origin_id = "ALB-Pillar-API-${var.environment}"

  # AWS Managed Policy IDs
  managed_caching_optimized_id                = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  managed_caching_disabled_id                 = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
  managed_use_origin_cache_control_headers_id = "83da9c7e-98b4-4e11-a168-04f0df8e2c65"
  managed_all_viewer_except_host_id           = "b689b0a8-53d0-40ab-baf2-68738e2966ac"

  include_api_proxy = var.enable_api_proxy_behaviors && var.alb_origin_domain != ""
  effective_aliases = var.acm_certificate_arn != "" ? (length(var.domain_aliases) > 0 ? var.domain_aliases : (var.domain_name != "" ? [var.domain_name] : [])) : []
}

resource "aws_cloudfront_distribution" "main" {
  enabled             = true
  is_ipv6_enabled     = true
  comment             = "Pillar SaaS Edge Distribution (${var.environment})"
  default_root_object = "index.html"
  price_class         = var.price_class
  aliases             = local.effective_aliases
  web_acl_id          = var.waf_web_acl_arn != "" ? var.waf_web_acl_arn : null

  # ----------------------------------------------------------------------------
  # Origin 1: S3 Bucket (React SPA)
  # ----------------------------------------------------------------------------
  origin {
    domain_name              = aws_s3_bucket.spa.bucket_regional_domain_name
    origin_id                = local.s3_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.spa_oac.id
  }

  # ----------------------------------------------------------------------------
  # Origin 2: ALB / Backend API (enabled when /api/* proxies through CloudFront)
  # ----------------------------------------------------------------------------
  dynamic "origin" {
    for_each = local.include_api_proxy ? [1] : []
    content {
      domain_name = var.alb_origin_domain
      origin_id   = local.alb_origin_id
      origin_path = var.alb_origin_path

      custom_origin_config {
        http_port                = 80
        https_port               = 443
        origin_protocol_policy   = var.alb_origin_protocol_policy
        origin_ssl_protocols     = ["TLSv1.2"]
        origin_keepalive_timeout = var.alb_origin_keepalive_timeout
        origin_read_timeout      = var.alb_origin_read_timeout
      }
    }
  }

  # ----------------------------------------------------------------------------
  # Default Cache Behavior: React SPA (S3 Origin + viewer-request rewrite)
  # Respects S3 Cache-Control headers so rewritten /index.html and /sw.js
  # revalidate immediately while static root media stays cached at the edge.
  # ----------------------------------------------------------------------------
  default_cache_behavior {
    target_origin_id       = local.s3_origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    cache_policy_id            = local.managed_use_origin_cache_control_headers_id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security_headers.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }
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
  # Passthrough to ALB Origin with ZERO edge caching and all headers forwarded.
  # Backend 403/404 JSON errors pass through unaltered (no custom_error_response).
  # ----------------------------------------------------------------------------
  dynamic "ordered_cache_behavior" {
    for_each = local.include_api_proxy ? [1] : []
    content {
      path_pattern           = "/api/*"
      target_origin_id       = local.alb_origin_id
      viewer_protocol_policy = "redirect-to-https"
      allowed_methods        = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
      cached_methods         = ["GET", "HEAD"]
      compress               = true

      cache_policy_id          = local.managed_caching_disabled_id
      origin_request_policy_id = local.managed_all_viewer_except_host_id
    }
  }

  # ----------------------------------------------------------------------------
  # Ordered Cache Behavior 4: Health Check Endpoint (/health)
  # ----------------------------------------------------------------------------
  dynamic "ordered_cache_behavior" {
    for_each = local.include_api_proxy ? [1] : []
    content {
      path_pattern           = "/health"
      target_origin_id       = local.alb_origin_id
      viewer_protocol_policy = "redirect-to-https"
      allowed_methods        = ["GET", "HEAD", "OPTIONS"]
      cached_methods         = ["GET", "HEAD"]
      compress               = false

      cache_policy_id          = local.managed_caching_disabled_id
      origin_request_policy_id = local.managed_all_viewer_except_host_id
    }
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
