# Ephemeral credentials generated inside Terraform state and written to KMS-encrypted Secrets Manager.
resource "random_password" "postgres" {
  length           = 32
  special          = true
  override_special = "!#$%^&*()-_=+[]{}?"
}

resource "random_password" "redis" {
  length  = 40
  special = false
}

# ---------------------------------------------------------------------------
# RDS PostgreSQL 16 (Multi-AZ, pgvector-capable, PITR + KMS + Deletion Protection)
# ---------------------------------------------------------------------------
resource "aws_db_subnet_group" "postgres" {
  name       = "pillar-${var.environment}-postgres-subnet-group"
  subnet_ids = var.isolated_subnet_ids

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-postgres-subnet-group"
  })
}

resource "aws_db_parameter_group" "postgres" {
  name        = "pillar-${var.environment}-postgres16-pg"
  family      = "postgres16"
  description = "Pillar PostgreSQL 16 hardened parameters"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }

  parameter {
    name  = "log_min_duration_statement"
    value = "1000"
  }

  parameter {
    name         = "shared_preload_libraries"
    value        = "pg_stat_statements"
    apply_method = "pending-reboot"
  }

  tags = var.tags
}

resource "aws_db_instance" "postgres" {
  identifier     = "pillar-${var.environment}-postgres"
  engine         = "postgres"
  engine_version = "16.4"

  instance_class        = var.postgres_instance_class
  allocated_storage     = var.postgres_allocated_storage
  max_allocated_storage = var.postgres_max_allocated_storage
  storage_type          = "gp3"
  storage_encrypted     = true
  kms_key_id            = var.data_kms_key_arn

  db_name  = "pillar"
  username = "pillar"
  password = random_password.postgres.result
  port     = 5432

  # Multi-AZ synchronous standby + isolated networking
  multi_az               = true
  db_subnet_group_name   = aws_db_subnet_group.postgres.name
  vpc_security_group_ids = [var.rds_security_group_id]
  publicly_accessible    = false
  parameter_group_name   = aws_db_parameter_group.postgres.name

  # Backups, PITR & safety controls
  backup_retention_period      = var.postgres_backup_retention_days
  backup_window                = "03:00-04:00"
  maintenance_window           = "sun:04:30-sun:05:30"
  copy_tags_to_snapshot        = true
  deletion_protection          = var.deletion_protection
  skip_final_snapshot          = false
  final_snapshot_identifier    = "pillar-${var.environment}-postgres-final"
  auto_minor_version_upgrade   = true

  # Observability
  performance_insights_enabled          = true
  performance_insights_kms_key_id       = var.data_kms_key_arn
  performance_insights_retention_period = 7
  enabled_cloudwatch_logs_exports       = ["postgresql", "upgrade"]

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-postgres"
  })
}

resource "aws_secretsmanager_secret_version" "database" {
  secret_id = var.database_secret_arn
  secret_string = jsonencode({
    PGHOST              = aws_db_instance.postgres.address
    PGPORT              = tostring(aws_db_instance.postgres.port)
    PGDATABASE          = aws_db_instance.postgres.db_name
    PGUSER              = aws_db_instance.postgres.username
    PGPASSWORD          = random_password.postgres.result
    DIRECT_DATABASE_URL = "postgresql://${aws_db_instance.postgres.username}:${urlencode(random_password.postgres.result)}@${aws_db_instance.postgres.endpoint}/${aws_db_instance.postgres.db_name}?sslmode=require"
    # ECS tasks run a co-located PgBouncer sidecar on 127.0.0.1:6432 (eliminates single-PgBouncer SPOF)
    DATABASE_URL        = "postgresql://${aws_db_instance.postgres.username}:${urlencode(random_password.postgres.result)}@127.0.0.1:6432/${aws_db_instance.postgres.db_name}?pgbouncer=true&connection_limit=25"
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ---------------------------------------------------------------------------
# ElastiCache Redis 7 Replication Group (Multi-AZ + Automatic Failover + TLS)
# ---------------------------------------------------------------------------
resource "aws_elasticache_subnet_group" "redis" {
  name       = "pillar-${var.environment}-redis-subnet-group"
  subnet_ids = var.isolated_subnet_ids
}

resource "aws_elasticache_parameter_group" "redis" {
  name   = "pillar-${var.environment}-redis7-pg"
  family = "redis7"

  # BullMQ requires noeviction so queued job metadata/locks are never evicted under memory pressure
  parameter {
    name  = "maxmemory-policy"
    value = "noeviction"
  }

  tags = var.tags
}

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id = "pillar-${var.environment}-redis"
  description          = "Pillar ${var.environment} Multi-AZ Redis replication group"

  engine               = "redis"
  engine_version       = "7.1"
  node_type            = var.redis_node_type
  num_cache_clusters   = var.redis_num_cache_clusters
  port                 = 6379
  parameter_group_name = aws_elasticache_parameter_group.redis.name
  subnet_group_name    = aws_elasticache_subnet_group.redis.name
  security_group_ids   = [var.redis_security_group_id]

  multi_az_enabled           = true
  automatic_failover_enabled = true
  transit_encryption_enabled = true
  at_rest_encryption_enabled = true
  kms_key_id                 = var.data_kms_key_arn
  auth_token                 = random_password.redis.result

  snapshot_retention_limit = 7
  snapshot_window          = "02:00-03:00"
  maintenance_window       = "sun:05:30-sun:06:30"

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-redis"
  })
}

resource "aws_secretsmanager_secret_version" "redis" {
  secret_id = var.redis_secret_arn
  secret_string = jsonencode({
    REDIS_HOST       = aws_elasticache_replication_group.redis.primary_endpoint_address
    REDIS_PORT       = "6379"
    REDIS_AUTH_TOKEN = random_password.redis.result
    REDIS_URL        = "rediss://:${urlencode(random_password.redis.result)}@${aws_elasticache_replication_group.redis.primary_endpoint_address}:6379"
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ---------------------------------------------------------------------------
# Durable S3 Object Storage (Replaces container-local MinIO) & Backups Bucket
# ---------------------------------------------------------------------------
resource "aws_s3_bucket" "uploads" {
  bucket = var.uploads_bucket_name

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-uploads"
  })
}

resource "aws_s3_bucket_versioning" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = var.data_kms_key_arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_public_access_block" "uploads" {
  bucket                  = aws_s3_bucket.uploads.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket" "backups" {
  bucket              = var.backups_bucket_name
  object_lock_enabled = true

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-backups"
  })
}

resource "aws_s3_bucket_versioning" "backups" {
  bucket = aws_s3_bucket.backups.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "backups" {
  bucket = aws_s3_bucket.backups.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = var.data_kms_key_arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_public_access_block" "backups" {
  bucket                  = aws_s3_bucket.backups.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "backups" {
  bucket = aws_s3_bucket.backups.id

  rule {
    id     = "archive-and-expire-backups"
    status = "Enabled"

    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }

    transition {
      days          = 90
      storage_class = "GLACIER"
    }

    expiration {
      days = 365
    }
  }
}

