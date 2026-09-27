output "cloudfront_distribution_id" {
  description = "The ID of the CloudFront distribution"
  value       = module.frontend_cdn.cloudfront_distribution_id
}

output "cloudfront_domain_name" {
  description = "The domain name of the CloudFront distribution"
  value       = module.frontend_cdn.cloudfront_domain_name
}

output "s3_bucket_name" {
  description = "The name of the S3 bucket hosting the React SPA"
  value       = module.frontend_cdn.s3_bucket_name
}

output "s3_bucket_arn" {
  description = "The ARN of the S3 bucket"
  value       = module.frontend_cdn.s3_bucket_arn
}
