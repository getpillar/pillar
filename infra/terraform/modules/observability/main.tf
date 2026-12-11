resource "aws_sns_topic" "alerts" {
  name = "pillar-${var.environment}-ops-alerts"
  tags = var.tags
}

resource "aws_sns_topic_subscription" "email" {
  count = var.alert_email != "" ? 1 : 0

  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_cloudwatch_metric_alarm" "alb_5xx_error_rate" {
  alarm_name          = "pillar-${var.environment}-alb-5xx-rate-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  threshold           = 1
  alarm_description   = "ALB target 5xx error rate exceeded 1% over 2 minutes"
  treat_missing_data  = "notBreaching"

  metric_query {
    id          = "e1"
    expression  = "IF(m_req > 0, (m_5xx / m_req) * 100, 0)"
    label       = "5xx Error Rate (%)"
    return_data = true
  }

  metric_query {
    id = "m_5xx"
    metric {
      metric_name = "HTTPCode_Target_5XX_Count"
      namespace   = "AWS/ApplicationELB"
      period      = 60
      stat        = "Sum"
      dimensions = {
        LoadBalancer = var.alb_arn_suffix
      }
    }
  }

  metric_query {
    id = "m_req"
    metric {
      metric_name = "RequestCount"
      namespace   = "AWS/ApplicationELB"
      period      = 60
      stat        = "Sum"
      dimensions = {
        LoadBalancer = var.alb_arn_suffix
      }
    }
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "alb_latency_p95" {
  alarm_name          = "pillar-${var.environment}-alb-p95-latency-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "TargetResponseTime"
  namespace           = "AWS/ApplicationELB"
  period              = 60
  extended_statistic  = "p95"
  threshold           = 2.0
  alarm_description   = "ALB p95 target response time exceeded 2.0s over 2 minutes"
  treat_missing_data  = "notBreaching"

  dimensions = {
    LoadBalancer = var.alb_arn_suffix
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "api_unhealthy_hosts" {
  alarm_name          = "pillar-${var.environment}-api-unhealthy-hosts"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "UnHealthyHostCount"
  namespace           = "AWS/ApplicationELB"
  period              = 60
  statistic           = "Maximum"
  threshold           = 0
  alarm_description   = "One or more Pillar API ECS tasks failed ALB health checks"
  treat_missing_data  = "notBreaching"

  dimensions = {
    TargetGroup  = var.api_target_group_arn_suffix
    LoadBalancer = var.alb_arn_suffix
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "rds_cpu_high" {
  alarm_name          = "pillar-${var.environment}-rds-cpu-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "CPUUtilization"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = 80
  alarm_description   = "RDS PostgreSQL CPU sustained > 80%"

  dimensions = {
    DBInstanceIdentifier = var.rds_instance_id
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "rds_free_storage_low" {
  alarm_name          = "pillar-${var.environment}-rds-free-storage-low"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  metric_name         = "FreeStorageSpace"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = 10737418240 # 10 GiB
  alarm_description   = "RDS PostgreSQL free storage dropped below 10 GiB"

  dimensions = {
    DBInstanceIdentifier = var.rds_instance_id
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_evictions" {
  alarm_name          = "pillar-${var.environment}-redis-evictions"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "Evictions"
  namespace           = "AWS/ElastiCache"
  period              = 60
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "ElastiCache Redis reported key evictions (BullMQ safety breach)"

  dimensions = {
    ReplicationGroupId = var.redis_replication_group_id
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "ecs_api_tasks_below_ha" {
  alarm_name          = "pillar-${var.environment}-ecs-api-below-ha"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  metric_name         = "RunningTaskCount"
  namespace           = "ECS/ContainerInsights"
  period              = 60
  statistic           = "Minimum"
  threshold           = 2
  alarm_description   = "Running Pillar API ECS tasks dropped below Multi-AZ floor of 2"

  dimensions = {
    ClusterName = var.ecs_cluster_name
    ServiceName = var.api_service_name
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "ecs_worker_tasks_below_ha" {
  alarm_name          = "pillar-${var.environment}-ecs-worker-below-ha"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  metric_name         = "RunningTaskCount"
  namespace           = "ECS/ContainerInsights"
  period              = 60
  statistic           = "Minimum"
  threshold           = 2
  alarm_description   = "Running Pillar worker ECS tasks dropped below Multi-AZ floor of 2"

  dimensions = {
    ClusterName = var.ecs_cluster_name
    ServiceName = var.worker_service_name
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "ecs_ai_tasks_below_ha" {
  count               = var.ai_service_name != "" ? 1 : 0
  alarm_name          = "pillar-${var.environment}-ecs-ai-below-ha"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  metric_name         = "RunningTaskCount"
  namespace           = "ECS/ContainerInsights"
  period              = 60
  statistic           = "Minimum"
  threshold           = 1
  alarm_description   = "Running PillarAI ECS tasks dropped below 1"

  dimensions = {
    ClusterName = var.ecs_cluster_name
    ServiceName = var.ai_service_name
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "ecs_ai_worker_tasks_below_ha" {
  count               = var.ai_worker_service_name != "" ? 1 : 0
  alarm_name          = "pillar-${var.environment}-ecs-ai-worker-below-ha"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  metric_name         = "RunningTaskCount"
  namespace           = "ECS/ContainerInsights"
  period              = 60
  statistic           = "Minimum"
  threshold           = 1
  alarm_description   = "Running PillarAI worker ECS tasks dropped below 1"

  dimensions = {
    ClusterName = var.ecs_cluster_name
    ServiceName = var.ai_worker_service_name
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

# ---------------------------------------------------------------------------
# Log Metric Filters & Alarms: DLQ Exhaustion Growth & Health Probe Failures
# ---------------------------------------------------------------------------
resource "aws_cloudwatch_log_metric_filter" "worker_dlq_exhausted" {
  count          = var.worker_log_group_name != "" ? 1 : 0
  name           = "pillar-${var.environment}-worker-dlq-exhausted"
  pattern        = "\"[DLQ Alert]\""
  log_group_name = var.worker_log_group_name

  metric_transformation {
    name      = "DlqExhaustedCount"
    namespace = "Pillar/${var.environment}/Ops"
    value     = "1"
  }
}

resource "aws_cloudwatch_log_metric_filter" "ai_worker_dlq_exhausted" {
  count          = var.ai_worker_log_group_name != "" ? 1 : 0
  name           = "pillar-${var.environment}-ai-worker-dlq-exhausted"
  pattern        = "\"[DLQ Alert]\""
  log_group_name = var.ai_worker_log_group_name

  metric_transformation {
    name      = "DlqExhaustedCount"
    namespace = "Pillar/${var.environment}/Ops"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "dlq_growth" {
  alarm_name          = "pillar-${var.environment}-dlq-growth"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "DlqExhaustedCount"
  namespace           = "Pillar/${var.environment}/Ops"
  period              = 60
  statistic           = "Sum"
  threshold           = 1
  alarm_description   = "BullMQ job exhausted retries and entered DLQ within 1 minute"
  treat_missing_data  = "notBreaching"

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_log_metric_filter" "api_health_probe_failure" {
  count          = var.api_log_group_name != "" ? 1 : 0
  name           = "pillar-${var.environment}-api-health-probe-failure"
  pattern        = "\"[HealthCheck]\""
  log_group_name = var.api_log_group_name

  metric_transformation {
    name      = "HealthProbeFailureCount"
    namespace = "Pillar/${var.environment}/Ops"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "health_probe_failure" {
  alarm_name          = "pillar-${var.environment}-health-probe-failures"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 2
  metric_name         = "HealthProbeFailureCount"
  namespace           = "Pillar/${var.environment}/Ops"
  period              = 60
  statistic           = "Sum"
  threshold           = 2
  alarm_description   = "API/Worker readiness probes reported non-healthy state for 2 minutes"
  treat_missing_data  = "notBreaching"

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]
  tags          = var.tags
}

# ---------------------------------------------------------------------------
# CloudWatch SLO & Operations Dashboard
# ---------------------------------------------------------------------------
resource "aws_cloudwatch_dashboard" "slo_overview" {
  dashboard_name = "pillar-${var.environment}-slo-overview"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "ALB 5xx Count & Request Volume"
          region  = var.aws_region
          stat    = "Sum"
          period  = 60
          metrics = [
            ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", var.alb_arn_suffix],
            ["AWS/ApplicationELB", "HTTPCode_Target_5XX_Count", "LoadBalancer", var.alb_arn_suffix]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "ALB TargetResponseTime (p50 / p95 / p99)"
          region  = var.aws_region
          period  = 60
          metrics = [
            ["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", var.alb_arn_suffix, { stat = "p50" }],
            ["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", var.alb_arn_suffix, { stat = "p95" }],
            ["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", var.alb_arn_suffix, { stat = "p99" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 12
        height = 6
        properties = {
          title   = "ECS Running Tasks (API & Worker)"
          region  = var.aws_region
          stat    = "Minimum"
          period  = 60
          metrics = [
            ["ECS/ContainerInsights", "RunningTaskCount", "ClusterName", var.ecs_cluster_name, "ServiceName", var.api_service_name],
            ["ECS/ContainerInsights", "RunningTaskCount", "ClusterName", var.ecs_cluster_name, "ServiceName", var.worker_service_name]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 6
        width  = 12
        height = 6
        properties = {
          title   = "DLQ Exhausted Jobs & Health Probe Failures"
          region  = var.aws_region
          stat    = "Sum"
          period  = 60
          metrics = [
            ["Pillar/${var.environment}/Ops", "DlqExhaustedCount"],
            ["Pillar/${var.environment}/Ops", "HealthProbeFailureCount"]
          ]
        }
      }
    ]
  })
}

