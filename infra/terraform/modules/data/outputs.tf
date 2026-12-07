output "postgres_endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "postgres_address" {
  value = aws_db_instance.postgres.address
}

output "postgres_arn" {
  value = aws_db_instance.postgres.arn
}

output "postgres_id" {
  value = aws_db_instance.postgres.identifier
}

output "redis_primary_endpoint" {
  value = aws_elasticache_replication_group.redis.primary_endpoint_address
}

output "redis_replication_group_id" {
  value = aws_elasticache_replication_group.redis.replication_group_id
}

output "uploads_bucket_name" {
  value = aws_s3_bucket.uploads.id
}

output "uploads_bucket_arn" {
  value = aws_s3_bucket.uploads.arn
}

output "backups_bucket_name" {
  value = aws_s3_bucket.backups.id
}

output "backups_bucket_arn" {
  value = aws_s3_bucket.backups.arn
}

