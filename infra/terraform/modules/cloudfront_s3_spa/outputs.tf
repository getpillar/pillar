output "cloudfront_distribution_id" {
  description = "The ID of the CloudFront distribution"
  value       = aws_cloudfront_distribution.main.id
}

output "cloudfront_distribution_arn" {
  description = "The ARN of the CloudFront distribution"
  value       = aws_cloudfront_distribution.main.arn
}

output "cloudfront_domain_name" {
  description = "The domain name of the CloudFront distribution (e.g. d111111abcdef8.cloudfront.net)"
  value       = aws_cloudfront_distribution.main.domain_name
}

output "cloudfront_hosted_zone_id" {
  description = "The CloudFront Route 53 zone ID (always Z2FDTNDATAQYW2)"
  value       = aws_cloudfront_distribution.main.hosted_zone_id
}

output "s3_bucket_name" {
  description = "The name of the S3 bucket hosting the React SPA"
  value       = aws_s3_bucket.spa.id
}

output "s3_bucket_arn" {
  description = "The ARN of the S3 bucket hosting the React SPA"
  value       = aws_s3_bucket.spa.arn
}

output "s3_bucket_regional_domain_name" {
  description = "The regional domain name of the S3 bucket"
  value       = aws_s3_bucket.spa.bucket_regional_domain_name
}

output "spa_rewrite_function_arn" {
  description = "ARN of the CloudFront Function handling SPA client-side route rewrites"
  value       = aws_cloudfront_function.spa_rewrite.arn
}

output "api_domain_name" {
  description = "Dedicated API origin domain when API/SSE traffic is isolated from CloudFront"
  value       = var.api_domain_name
}
