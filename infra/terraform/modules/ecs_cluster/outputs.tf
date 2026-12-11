output "ecs_cluster_name" {
  value = aws_ecs_cluster.main.name
}

output "ecs_cluster_arn" {
  value = aws_ecs_cluster.main.arn
}

output "alb_dns_name" {
  value = aws_lb.main.dns_name
}

output "alb_arn_suffix" {
  value = aws_lb.main.arn_suffix
}

output "api_target_group_arn_suffix" {
  value = aws_lb_target_group.api.arn_suffix
}

output "docs_target_group_arn_suffix" {
  value = aws_lb_target_group.docs.arn_suffix
}

output "ecr_repository_urls" {
  value = { for k, v in aws_ecr_repository.apps : k => v.repository_url }
}

output "ecs_service_names" {
  value = {
    api       = aws_ecs_service.api.name
    worker    = aws_ecs_service.worker.name
    docs      = aws_ecs_service.docs.name
    ai        = aws_ecs_service.ai.name
    ai_worker = aws_ecs_service.ai_worker.name
  }
}

output "db_migrate_task_definition_family" {
  value = aws_ecs_task_definition.db_migrate.family
}

output "log_group_names" {
  value = { for k, v in aws_cloudwatch_log_group.services : k => v.name }
}

