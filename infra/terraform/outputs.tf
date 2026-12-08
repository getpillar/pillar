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

output "vpc_id" {
  description = "The ID of the Multi-AZ Pillar VPC"
  value       = module.networking.vpc_id
}

output "ecs_cluster_name" {
  description = "The name of the ECS Fargate cluster"
  value       = module.ecs_cluster.ecs_cluster_name
}

output "alb_dns_name" {
  description = "The DNS name of the Multi-AZ Application Load Balancer"
  value       = module.ecs_cluster.alb_dns_name
}

output "ecr_repository_urls" {
  description = "ECR repository URLs for immutable container releases"
  value       = module.ecs_cluster.ecr_repository_urls
}

output "postgres_endpoint" {
  description = "RDS PostgreSQL Multi-AZ endpoint"
  value       = module.data.postgres_endpoint
}

output "redis_primary_endpoint" {
  description = "ElastiCache Redis Multi-AZ primary endpoint"
  value       = module.data.redis_primary_endpoint
}

output "uploads_bucket_name" {
  description = "Durable S3 bucket name for tenant document uploads"
  value       = module.data.uploads_bucket_name
}

output "backups_bucket_name" {
  description = "Durable S3 bucket name for database exports and audit backups"
  value       = module.data.backups_bucket_name
}

output "alerts_sns_topic_arn" {
  description = "SNS topic ARN for operational CloudWatch alarms"
  value       = module.observability.alerts_sns_topic_arn
}

output "spa_rewrite_function_arn" {
  description = "ARN of the CloudFront Function handling SPA route rewriting"
  value       = module.frontend_cdn.spa_rewrite_function_arn
}

output "api_endpoint" {
  description = "Configured API endpoint (dedicated api.<domain> when isolated, else CloudFront/ALB origin)"
  value       = var.api_domain_name != "" ? "https://${var.api_domain_name}" : (var.enable_api_proxy_behaviors ? "https://${module.frontend_cdn.cloudfront_domain_name}" : "https://${module.ecs_cluster.alb_dns_name}")
}
