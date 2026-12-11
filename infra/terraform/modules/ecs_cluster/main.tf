locals {
  services = ["api", "worker", "ai", "ai-worker", "docs", "db-migrate"]
  ecr_apps = ["api", "web", "ai", "docs"]

  pgbouncer_container = {
    name      = "pgbouncer"
    image     = var.pgbouncer_image
    essential = true
    cpu       = 128
    memory    = 256
    portMappings = [
      {
        containerPort = 6432
        protocol      = "tcp"
      }
    ]
    environment = [
      { name = "LISTEN_ADDR", value = "127.0.0.1" },
      { name = "LISTEN_PORT", value = "6432" },
      { name = "POOL_MODE", value = "transaction" },
      { name = "MAX_CLIENT_CONN", value = "100" },
      { name = "DEFAULT_POOL_SIZE", value = "20" },
      { name = "AUTH_TYPE", value = "scram-sha-256" },
      { name = "SERVER_TLS_SSLMODE", value = "require" },
      { name = "IGNORE_STARTUP_PARAMETERS", value = "extra_float_digits,options" },
      { name = "SERVER_RESET_QUERY", value = "DISCARD ALL" }
    ]
    secrets = [
      { name = "DB_HOST", valueFrom = "${var.database_secret_arn}:PGHOST::" },
      { name = "DB_PORT", valueFrom = "${var.database_secret_arn}:PGPORT::" },
      { name = "DB_NAME", valueFrom = "${var.database_secret_arn}:PGDATABASE::" },
      { name = "DB_USER", valueFrom = "${var.database_secret_arn}:PGUSER::" },
      { name = "DB_PASSWORD", valueFrom = "${var.database_secret_arn}:PGPASSWORD::" }
    ]
    healthCheck = {
      command     = ["CMD-SHELL", "pg_isready -h 127.0.0.1 -p 6432 || exit 1"]
      interval    = 10
      timeout     = 5
      retries     = 3
      startPeriod = 15
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.services["api"].name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "pgbouncer"
      }
    }
  }

  cors_origins = join(",", distinct(concat(
    ["https://${var.domain_name}"],
    [for d in var.domain_aliases : "https://${d}"]
  )))
  pillar_ai_internal_url = "http://pillar-ai.pillar-${var.environment}.local:4100"
}

# ---------------------------------------------------------------------------
# ECR Repositories (Immutable image tags + vulnerability scanning on push)
# ---------------------------------------------------------------------------
resource "aws_ecr_repository" "apps" {
  for_each = toset(local.ecr_apps)

  name                 = "pillar/${each.key}"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "KMS"
    kms_key         = var.data_kms_key_arn
  }

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-ecr-${each.key}"
  })
}

resource "aws_ecr_lifecycle_policy" "apps" {
  for_each   = aws_ecr_repository.apps
  repository = each.value.name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Expire untagged images after 7 days"
        selection = {
          tagStatus   = "untagged"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 7
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Keep last 25 immutable tagged releases"
        selection = {
          tagStatus     = "tagged"
          tagPrefixList = ["sha-", "v"]
          countType     = "imageCountMoreThan"
          countNumber   = 25
        }
        action = { type = "expire" }
      }
    ]
  })
}

# ---------------------------------------------------------------------------
# CloudWatch Log Groups
# ---------------------------------------------------------------------------
resource "aws_cloudwatch_log_group" "services" {
  for_each = toset(local.services)

  name              = "/ecs/pillar-${var.environment}/${each.key}"
  retention_in_days = 30
  kms_key_id        = var.data_kms_key_arn

  tags = var.tags
}

# ---------------------------------------------------------------------------
# Application Load Balancer + AWS WAFv2 WebACL
# ---------------------------------------------------------------------------
resource "aws_lb" "main" {
  name                       = "pillar-${var.environment}-alb"
  internal                   = false
  load_balancer_type         = "application"
  security_groups            = [var.alb_security_group_id]
  subnets                    = var.public_subnet_ids
  enable_deletion_protection = var.alb_deletion_protection
  drop_invalid_header_fields = true
  idle_timeout               = var.alb_idle_timeout

  tags = merge(var.tags, {
    Name = "pillar-${var.environment}-alb"
  })
}

resource "aws_wafv2_web_acl" "alb" {
  name        = "pillar-${var.environment}-alb-waf"
  description = "Managed AWS WAFv2 protection for Pillar ALB"
  scope       = "REGIONAL"

  default_action {
    allow {}
  }

  rule {
    name     = "aws-common-rules"
    priority = 1
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "pillar-common-rules"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "aws-sqli-rules"
    priority = 2
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesSQLiRuleSet"
        vendor_name = "AWS"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "pillar-sqli-rules"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "rate-limit-per-ip"
    priority = 3
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = 2000
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "pillar-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "pillar-alb-waf"
    sampled_requests_enabled   = true
  }

  tags = var.tags
}

resource "aws_wafv2_web_acl_association" "alb" {
  resource_arn = aws_lb.main.arn
  web_acl_arn  = aws_wafv2_web_acl.alb.arn
}

resource "aws_lb_target_group" "api" {
  name                 = "pillar-${var.environment}-api-tg"
  port                 = 4000
  protocol             = "HTTP"
  vpc_id               = var.vpc_id
  target_type          = "ip"
  deregistration_delay = 30

  health_check {
    path                = "/health/ready"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  tags = var.tags
}

resource "aws_lb_target_group" "ai" {
  name                 = "pillar-${var.environment}-ai-tg"
  port                 = 4100
  protocol             = "HTTP"
  vpc_id               = var.vpc_id
  target_type          = "ip"
  deregistration_delay = 30

  health_check {
    path                = "/health/ready"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  tags = var.tags
}

resource "aws_lb_target_group" "docs" {
  name                 = "pillar-${var.environment}-docs-tg"
  port                 = 3001
  protocol             = "HTTP"
  vpc_id               = var.vpc_id
  target_type          = "ip"
  deregistration_delay = 30

  health_check {
    path                = "/"
    protocol            = "HTTP"
    matcher             = "200-399"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  tags = var.tags
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "redirect"
    redirect {
      port        = "443"
      protocol    = "HTTPS"
      status_code = "HTTP_301"
    }
  }
}

resource "aws_lb_listener" "https" {
  count = var.alb_certificate_arn != "" ? 1 : 0

  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.alb_certificate_arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

resource "aws_lb_listener_rule" "docs_host" {
  count = var.alb_certificate_arn != "" ? 1 : 0

  listener_arn = aws_lb_listener.https[0].arn
  priority     = 5

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.docs.arn
  }

  condition {
    host_header {
      values = ["docs.${var.domain_name}"]
    }
  }
}

resource "aws_lb_listener_rule" "ai_path" {
  count = var.alb_certificate_arn != "" ? 1 : 0

  listener_arn = aws_lb_listener.https[0].arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.ai.arn
  }

  condition {
    path_pattern {
      values = ["/api/ai/*"]
    }
  }
}

# ---------------------------------------------------------------------------
# Private VPC Service Discovery (AWS Cloud Map) for Internal AI Routing
# ---------------------------------------------------------------------------
resource "aws_service_discovery_private_dns_namespace" "internal" {
  name        = "pillar-${var.environment}.local"
  description = "Private VPC DNS namespace for Pillar internal service-to-service communication"
  vpc         = var.vpc_id

  tags = var.tags
}

resource "aws_service_discovery_service" "ai" {
  name = "pillar-ai"

  dns_config {
    namespace_id = aws_service_discovery_private_dns_namespace.internal.id

    dns_records {
      ttl  = 10
      type = "A"
    }

    routing_policy = "MULTIVALUE"
  }

  tags = var.tags
}

# ---------------------------------------------------------------------------
# ECS Fargate Cluster
# ---------------------------------------------------------------------------
resource "aws_ecs_cluster" "main" {
  name = "pillar-${var.environment}-cluster"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = var.tags
}

resource "aws_ecs_cluster_capacity_providers" "main" {
  cluster_name       = aws_ecs_cluster.main.name
  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
    base              = 2
  }
}

# ---------------------------------------------------------------------------
# Task Definitions (PgBouncer sidecar + Hardened App Containers)
# ---------------------------------------------------------------------------
resource "aws_ecs_task_definition" "api" {
  family                   = "pillar-${var.environment}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "1024"
  memory                   = "2048"
  execution_role_arn       = var.ecs_task_execution_role_arn
  task_role_arn            = var.ecs_task_role_arn

  container_definitions = jsonencode([
    local.pgbouncer_container,
    {
      name        = "api"
      image       = "${aws_ecr_repository.apps["api"].repository_url}:${var.image_tag}"
      essential   = true
      stopTimeout = 30
      dependsOn = [{
        containerName = "pgbouncer"
        condition     = "HEALTHY"
      }]
      portMappings = [{
        containerPort = 4000
        protocol      = "tcp"
      }]
      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "LOG_LEVEL", value = "info" },
        { name = "PORT", value = "4000" },
        { name = "API_PORT", value = "4000" },
        { name = "HOST", value = "0.0.0.0" },
        { name = "AWS_REGION", value = var.aws_region },
        { name = "STORAGE_DRIVER", value = "s3" },
        { name = "S3_BUCKET", value = var.uploads_bucket_name },
        { name = "S3_SSE_MODE", value = "aws:kms" },
        { name = "S3_KMS_KEY_ID", value = var.data_kms_key_arn },
        { name = "APP_URL", value = "https://${var.domain_name}" },
        { name = "FRONTEND_URL", value = "https://${var.domain_name}" },
        { name = "CORS_ORIGIN", value = local.cors_origins },
        { name = "PILLAR_AI_ENABLED", value = tostring(var.pillar_ai_enabled) },
        { name = "PILLAR_AI_URL", value = local.pillar_ai_internal_url }
      ]
      secrets = concat(
        [
          { name = "DATABASE_URL", valueFrom = "${var.database_secret_arn}:DATABASE_URL::" },
          { name = "DIRECT_DATABASE_URL", valueFrom = "${var.database_secret_arn}:DIRECT_DATABASE_URL::" },
          { name = "REDIS_URL", valueFrom = "${var.redis_secret_arn}:REDIS_URL::" },
          { name = "JWT_SECRET", valueFrom = "${var.app_secret_arn}:JWT_SECRET::" },
          { name = "COOKIE_SECRET", valueFrom = "${var.app_secret_arn}:COOKIE_SECRET::" },
          { name = "ENCRYPTION_KEY", valueFrom = "${var.app_secret_arn}:ENCRYPTION_KEY::" },
          { name = "RESEND_API_KEY", valueFrom = "${var.app_secret_arn}:RESEND_API_KEY::" }
        ],
        var.pillar_ai_enabled ? [
          { name = "PILLAR_AI_SERVICE_KEY", valueFrom = "${var.app_secret_arn}:PILLAR_AI_SERVICE_KEY::" }
        ] : []
      )
      healthCheck = {
        command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:4000/health/ready || exit 1"]
        interval    = 15
        timeout     = 5
        retries     = 3
        startPeriod = 30
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.services["api"].name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "api"
        }
      }
    }
  ])

  tags = var.tags
}

resource "aws_ecs_task_definition" "worker" {
  family                   = "pillar-${var.environment}-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "1024"
  memory                   = "2048"
  execution_role_arn       = var.ecs_task_execution_role_arn
  task_role_arn            = var.ecs_task_role_arn

  container_definitions = jsonencode([
    local.pgbouncer_container,
    {
      name        = "worker"
      image       = "${aws_ecr_repository.apps["api"].repository_url}:${var.image_tag}"
      command     = ["node", "apps/api/dist/worker.js"]
      essential   = true
      stopTimeout = 60
      dependsOn = [{
        containerName = "pgbouncer"
        condition     = "HEALTHY"
      }]
      portMappings = [{
        containerPort = 4001
        protocol      = "tcp"
      }]
      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "LOG_LEVEL", value = "info" },
        { name = "WORKER_HEALTH_PORT", value = "4001" },
        { name = "AWS_REGION", value = var.aws_region },
        { name = "STORAGE_DRIVER", value = "s3" },
        { name = "S3_BUCKET", value = var.uploads_bucket_name },
        { name = "S3_SSE_MODE", value = "aws:kms" },
        { name = "S3_KMS_KEY_ID", value = var.data_kms_key_arn },
        { name = "FRONTEND_URL", value = "https://${var.domain_name}" },
        { name = "PILLAR_AI_ENABLED", value = tostring(var.pillar_ai_enabled) },
        { name = "PILLAR_AI_URL", value = local.pillar_ai_internal_url }
      ]
      secrets = concat(
        [
          { name = "DATABASE_URL", valueFrom = "${var.database_secret_arn}:DATABASE_URL::" },
          { name = "DIRECT_DATABASE_URL", valueFrom = "${var.database_secret_arn}:DIRECT_DATABASE_URL::" },
          { name = "REDIS_URL", valueFrom = "${var.redis_secret_arn}:REDIS_URL::" },
          { name = "JWT_SECRET", valueFrom = "${var.app_secret_arn}:JWT_SECRET::" },
          { name = "COOKIE_SECRET", valueFrom = "${var.app_secret_arn}:COOKIE_SECRET::" },
          { name = "ENCRYPTION_KEY", valueFrom = "${var.app_secret_arn}:ENCRYPTION_KEY::" },
          { name = "RESEND_API_KEY", valueFrom = "${var.app_secret_arn}:RESEND_API_KEY::" }
        ],
        var.pillar_ai_enabled ? [
          { name = "PILLAR_AI_SERVICE_KEY", valueFrom = "${var.app_secret_arn}:PILLAR_AI_SERVICE_KEY::" }
        ] : []
      )
      healthCheck = {
        command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:4001/health || exit 1"]
        interval    = 15
        timeout     = 5
        retries     = 3
        startPeriod = 20
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.services["worker"].name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "worker"
        }
      }
    }
  ])

  tags = var.tags
}

resource "aws_ecs_task_definition" "ai" {
  family                   = "pillar-${var.environment}-ai"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "1024"
  memory                   = "2048"
  execution_role_arn       = var.ecs_task_execution_role_arn
  task_role_arn            = var.ecs_task_role_arn

  container_definitions = jsonencode([
    local.pgbouncer_container,
    {
      name        = "ai"
      image       = "${aws_ecr_repository.apps["ai"].repository_url}:${var.image_tag}"
      essential   = true
      stopTimeout = 30
      dependsOn = [{
        containerName = "pgbouncer"
        condition     = "HEALTHY"
      }]
      portMappings = [{
        containerPort = 4100
        protocol      = "tcp"
      }]
      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "LOG_LEVEL", value = "info" },
        { name = "PILLAR_AI_PORT", value = "4100" },
        { name = "AI_PORT", value = "4100" },
        { name = "HOST", value = "0.0.0.0" },
        { name = "AWS_REGION", value = var.aws_region },
        { name = "STORAGE_DRIVER", value = "s3" },
        { name = "S3_BUCKET", value = var.uploads_bucket_name },
        { name = "S3_SSE_MODE", value = "aws:kms" },
        { name = "S3_KMS_KEY_ID", value = var.data_kms_key_arn },
        { name = "CORS_ORIGIN", value = local.cors_origins },
        { name = "PILLAR_AI_ENABLED", value = tostring(var.pillar_ai_enabled) }
      ]
      secrets = concat(
        [
          { name = "DATABASE_URL", valueFrom = "${var.database_secret_arn}:DATABASE_URL::" },
          { name = "DIRECT_DATABASE_URL", valueFrom = "${var.database_secret_arn}:DIRECT_DATABASE_URL::" },
          { name = "REDIS_URL", valueFrom = "${var.redis_secret_arn}:REDIS_URL::" },
          { name = "JWT_SECRET", valueFrom = "${var.app_secret_arn}:JWT_SECRET::" },
          { name = "COOKIE_SECRET", valueFrom = "${var.app_secret_arn}:COOKIE_SECRET::" },
          { name = "ENCRYPTION_KEY", valueFrom = "${var.app_secret_arn}:ENCRYPTION_KEY::" },
          { name = "OPENAI_API_KEY", valueFrom = "${var.app_secret_arn}:OPENAI_API_KEY::" }
        ],
        var.pillar_ai_enabled ? [
          { name = "PILLAR_AI_SERVICE_KEY", valueFrom = "${var.app_secret_arn}:PILLAR_AI_SERVICE_KEY::" }
        ] : []
      )
      healthCheck = {
        command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:4100/health/ready || exit 1"]
        interval    = 15
        timeout     = 5
        retries     = 3
        startPeriod = 30
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.services["ai"].name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "ai"
        }
      }
    }
  ])

  tags = var.tags
}

resource "aws_ecs_task_definition" "ai_worker" {
  family                   = "pillar-${var.environment}-ai-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "1024"
  memory                   = "2048"
  execution_role_arn       = var.ecs_task_execution_role_arn
  task_role_arn            = var.ecs_task_role_arn

  container_definitions = jsonencode([
    local.pgbouncer_container,
    {
      name        = "ai-worker"
      image       = "${aws_ecr_repository.apps["ai"].repository_url}:${var.image_tag}"
      command     = ["node", "apps/ai/dist/worker.js"]
      essential   = true
      stopTimeout = 60
      dependsOn = [{
        containerName = "pgbouncer"
        condition     = "HEALTHY"
      }]
      portMappings = [{
        containerPort = 4101
        protocol      = "tcp"
      }]
      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "LOG_LEVEL", value = "info" },
        { name = "AI_WORKER_HEALTH_PORT", value = "4101" },
        { name = "AWS_REGION", value = var.aws_region },
        { name = "STORAGE_DRIVER", value = "s3" },
        { name = "S3_BUCKET", value = var.uploads_bucket_name },
        { name = "S3_SSE_MODE", value = "aws:kms" },
        { name = "S3_KMS_KEY_ID", value = var.data_kms_key_arn },
        { name = "PILLAR_AI_ENABLED", value = tostring(var.pillar_ai_enabled) }
      ]
      secrets = concat(
        [
          { name = "DATABASE_URL", valueFrom = "${var.database_secret_arn}:DATABASE_URL::" },
          { name = "DIRECT_DATABASE_URL", valueFrom = "${var.database_secret_arn}:DIRECT_DATABASE_URL::" },
          { name = "REDIS_URL", valueFrom = "${var.redis_secret_arn}:REDIS_URL::" },
          { name = "JWT_SECRET", valueFrom = "${var.app_secret_arn}:JWT_SECRET::" },
          { name = "COOKIE_SECRET", valueFrom = "${var.app_secret_arn}:COOKIE_SECRET::" },
          { name = "ENCRYPTION_KEY", valueFrom = "${var.app_secret_arn}:ENCRYPTION_KEY::" },
          { name = "OPENAI_API_KEY", valueFrom = "${var.app_secret_arn}:OPENAI_API_KEY::" }
        ],
        var.pillar_ai_enabled ? [
          { name = "PILLAR_AI_SERVICE_KEY", valueFrom = "${var.app_secret_arn}:PILLAR_AI_SERVICE_KEY::" }
        ] : []
      )
      healthCheck = {
        command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:4101/health || exit 1"]
        interval    = 15
        timeout     = 5
        retries     = 3
        startPeriod = 20
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.services["ai-worker"].name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "ai-worker"
        }
      }
    }
  ])

  tags = var.tags
}

resource "aws_ecs_task_definition" "docs" {
  family                   = "pillar-${var.environment}-docs"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = var.ecs_task_execution_role_arn
  task_role_arn            = var.ecs_task_role_arn

  container_definitions = jsonencode([
    {
      name      = "docs"
      image     = "${aws_ecr_repository.apps["docs"].repository_url}:${var.image_tag}"
      essential = true
      portMappings = [{
        containerPort = 3001
        protocol      = "tcp"
      }]
      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "PORT", value = "3001" }
      ]
      healthCheck = {
        command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:3001/ || exit 1"]
        interval    = 20
        timeout     = 5
        retries     = 3
        startPeriod = 30
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.services["docs"].name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "docs"
        }
      }
    }
  ])

  tags = var.tags
}

# One-off database migration task using DIRECT_DATABASE_URL (bypasses PgBouncer for DDL/advisory locks)
resource "aws_ecs_task_definition" "db_migrate" {
  family                   = "pillar-${var.environment}-db-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = var.ecs_task_execution_role_arn
  task_role_arn            = var.ecs_task_role_arn

  container_definitions = jsonencode([
    {
      name      = "db-migrate"
      image     = "${aws_ecr_repository.apps["api"].repository_url}:${var.image_tag}"
      command   = ["pnpm", "--filter", "@pillar/database", "exec", "prisma", "migrate", "deploy", "--schema=./packages/database/prisma/schema"]
      essential = true
      environment = [
        { name = "NODE_ENV", value = "production" }
      ]
      secrets = [
        { name = "DATABASE_URL", valueFrom = "${var.database_secret_arn}:DIRECT_DATABASE_URL::" },
        { name = "DIRECT_DATABASE_URL", valueFrom = "${var.database_secret_arn}:DIRECT_DATABASE_URL::" }
      ]
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.services["db-migrate"].name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "db-migrate"
        }
      }
    }
  ])

  tags = var.tags
}

# ---------------------------------------------------------------------------
# ECS Services (Private Subnets, Circuit Breaker Rollback, Multi-AZ Min >= 2)
# ---------------------------------------------------------------------------
resource "aws_ecs_service" "api" {
  name                               = "pillar-${var.environment}-api"
  cluster                            = aws_ecs_cluster.main.id
  task_definition                    = aws_ecs_task_definition.api.arn
  desired_count                      = var.api_min_capacity
  launch_type                        = "FARGATE"
  health_check_grace_period_seconds  = 60
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_app_subnet_ids
    security_groups  = [var.ecs_tasks_security_group_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = 4000
  }

  lifecycle {
    ignore_changes = [desired_count, task_definition]
  }

  tags = var.tags
}

resource "aws_ecs_service" "worker" {
  name                               = "pillar-${var.environment}-worker"
  cluster                            = aws_ecs_cluster.main.id
  task_definition                    = aws_ecs_task_definition.worker.arn
  desired_count                      = var.worker_min_capacity
  launch_type                        = "FARGATE"
  deployment_minimum_healthy_percent = 50
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_app_subnet_ids
    security_groups  = [var.ecs_tasks_security_group_id]
    assign_public_ip = false
  }

  lifecycle {
    ignore_changes = [desired_count, task_definition]
  }

  tags = var.tags
}

resource "aws_ecs_service" "docs" {
  name                               = "pillar-${var.environment}-docs"
  cluster                            = aws_ecs_cluster.main.id
  task_definition                    = aws_ecs_task_definition.docs.arn
  desired_count                      = var.docs_min_capacity
  launch_type                        = "FARGATE"
  health_check_grace_period_seconds  = 60
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_app_subnet_ids
    security_groups  = [var.ecs_tasks_security_group_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.docs.arn
    container_name   = "docs"
    container_port   = 3001
  }

  lifecycle {
    ignore_changes = [desired_count, task_definition]
  }

  tags = var.tags
}

resource "aws_ecs_service" "ai" {
  name                               = "pillar-${var.environment}-ai"
  cluster                            = aws_ecs_cluster.main.id
  task_definition                    = aws_ecs_task_definition.ai.arn
  desired_count                      = var.pillar_ai_enabled ? var.ai_min_capacity : 0
  launch_type                        = "FARGATE"
  health_check_grace_period_seconds  = 60
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_app_subnet_ids
    security_groups  = [var.ecs_tasks_security_group_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.ai.arn
    container_name   = "ai"
    container_port   = 4100
  }

  service_registries {
    registry_arn = aws_service_discovery_service.ai.arn
  }

  lifecycle {
    ignore_changes = [desired_count, task_definition]
  }

  tags = var.tags
}

resource "aws_ecs_service" "ai_worker" {
  name                               = "pillar-${var.environment}-ai-worker"
  cluster                            = aws_ecs_cluster.main.id
  task_definition                    = aws_ecs_task_definition.ai_worker.arn
  desired_count                      = var.pillar_ai_enabled ? var.ai_worker_min_capacity : 0
  launch_type                        = "FARGATE"
  deployment_minimum_healthy_percent = 50
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_app_subnet_ids
    security_groups  = [var.ecs_tasks_security_group_id]
    assign_public_ip = false
  }

  lifecycle {
    ignore_changes = [desired_count, task_definition]
  }

  tags = var.tags
}

# ---------------------------------------------------------------------------
# Application Auto Scaling (Multi-AZ Floor >= 2 Tasks)
# ---------------------------------------------------------------------------
resource "aws_appautoscaling_target" "api" {
  max_capacity       = var.api_max_capacity
  min_capacity       = var.api_min_capacity
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.api.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "api_cpu" {
  name               = "pillar-${var.environment}-api-cpu-scaling"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.api.resource_id
  scalable_dimension = aws_appautoscaling_target.api.scalable_dimension
  service_namespace  = aws_appautoscaling_target.api.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
    target_value       = 70.0
    scale_in_cooldown  = 180
    scale_out_cooldown = 60
  }
}

resource "aws_appautoscaling_target" "worker" {
  max_capacity       = var.worker_max_capacity
  min_capacity       = var.worker_min_capacity
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.worker.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "worker_cpu" {
  name               = "pillar-${var.environment}-worker-cpu-scaling"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.worker.resource_id
  scalable_dimension = aws_appautoscaling_target.worker.scalable_dimension
  service_namespace  = aws_appautoscaling_target.worker.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
    target_value       = 70.0
    scale_in_cooldown  = 180
    scale_out_cooldown = 60
  }
}

resource "aws_appautoscaling_target" "docs" {
  max_capacity       = var.docs_max_capacity
  min_capacity       = var.docs_min_capacity
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.docs.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "docs_cpu" {
  name               = "pillar-${var.environment}-docs-cpu-scaling"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.docs.resource_id
  scalable_dimension = aws_appautoscaling_target.docs.scalable_dimension
  service_namespace  = aws_appautoscaling_target.docs.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
    target_value       = 75.0
    scale_in_cooldown  = 180
    scale_out_cooldown = 60
  }
}

