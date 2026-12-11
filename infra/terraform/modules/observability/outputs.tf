output "alerts_sns_topic_arn" {
  value = aws_sns_topic.alerts.arn
}

output "slo_dashboard_name" {
  value = aws_cloudwatch_dashboard.slo_overview.dashboard_name
}

