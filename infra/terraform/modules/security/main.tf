data "aws_caller_identity" "current" {}

# KMS CMK for data at rest (RDS, ElastiCache, S3, CloudWatch Logs)
resource "aws_kms_key" "data" {
  description             = "Pillar ${var.environment} CMK for RDS, ElastiCache, S3, and CloudWatch Logs"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "EnableRootAccountPermissions"
        Effect    = "Allow"
        Principal = { AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root" }
        Action    = "kms:*"
        Resource  = "*"
      },
      {
        Sid       = "AllowCloudWatchLogsEncryption"
        Effect    = "Allow"
        Principal = { Service = "logs.${var.aws_region}.amazonaws.com" }
        Action = [
          "kms:Encrypt*",
          "kms:Decrypt*",
          "kms:ReEncrypt*",
          "kms:GenerateDataKey*",
          "kms:Describe*"
        ]
        Resource = "*"
      }
    ]
  })

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-data-kms"
  })
}

resource "aws_kms_alias" "data" {
  name          = "alias/pillar-${var.environment}-data"
  target_key_id = aws_kms_key.data.key_id
}

# KMS CMK for Secrets Manager
resource "aws_kms_key" "secrets" {
  description             = "Pillar ${var.environment} CMK for AWS Secrets Manager"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-secrets-kms"
  })
}

resource "aws_kms_alias" "secrets" {
  name          = "alias/pillar-${var.environment}-secrets"
  target_key_id = aws_kms_key.secrets.key_id
}

# Secrets Manager containers (populated by data module & CI/operator)
resource "aws_secretsmanager_secret" "database" {
  name                    = "pillar/${var.environment}/database"
  description             = "PostgreSQL Multi-AZ credentials and connection strings (PgBouncer + Direct)"
  kms_key_id              = aws_kms_key.secrets.arn
  recovery_window_in_days = var.secret_recovery_window_days

  tags = var.tags
}

resource "aws_secretsmanager_secret" "redis" {
  name                    = "pillar/${var.environment}/redis"
  description             = "ElastiCache Redis Multi-AZ TLS endpoint and auth token"
  kms_key_id              = aws_kms_key.secrets.arn
  recovery_window_in_days = var.secret_recovery_window_days

  tags = var.tags
}

resource "aws_secretsmanager_secret" "app" {
  name                    = "pillar/${var.environment}/app"
  description             = "Application runtime secrets (JWT_SECRET, COOKIE_SECRET, ENCRYPTION_KEY, LLM/Email keys)"
  kms_key_id              = aws_kms_key.secrets.arn
  recovery_window_in_days = var.secret_recovery_window_days

  tags = var.tags
}

# IAM Role for ECS Task Execution (pull images from ECR, push logs, read Secrets Manager for env injection)
resource "aws_iam_role" "ecs_task_execution" {
  name = "pillar-${var.environment}-ecs-task-execution-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy_attachment" "ecs_task_execution_managed" {
  role       = aws_iam_role.ecs_task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "ecs_task_execution_secrets" {
  name = "pillar-${var.environment}-ecs-exec-secrets-policy"
  role = aws_iam_role.ecs_task_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue"
        ]
        Resource = [
          aws_secretsmanager_secret.database.arn,
          aws_secretsmanager_secret.redis.arn,
          aws_secretsmanager_secret.app.arn
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = [
          aws_kms_key.secrets.arn
        ]
      }
    ]
  })
}

# IAM Role assumed by running ECS containers (least-privilege S3 + KMS access, no static IAM keys needed)
resource "aws_iam_role" "ecs_task" {
  name = "pillar-${var.environment}-ecs-task-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy" "ecs_task_s3_kms" {
  name = "pillar-${var.environment}-ecs-task-s3-kms-policy"
  role = aws_iam_role.ecs_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:AbortMultipartUpload",
          "s3:ListBucket"
        ]
        Resource = [
          "arn:aws:s3:::${var.uploads_bucket_name}",
          "arn:aws:s3:::${var.uploads_bucket_name}/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = [
          aws_kms_key.data.arn
        ]
      }
    ]
  })
}
