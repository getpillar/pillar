output "data_kms_key_arn" {
  value = aws_kms_key.data.arn
}

output "secrets_kms_key_arn" {
  value = aws_kms_key.secrets.arn
}

output "database_secret_arn" {
  value = aws_secretsmanager_secret.database.arn
}

output "redis_secret_arn" {
  value = aws_secretsmanager_secret.redis.arn
}

output "app_secret_arn" {
  value = aws_secretsmanager_secret.app.arn
}

output "ecs_task_execution_role_arn" {
  value = aws_iam_role.ecs_task_execution.arn
}

output "ecs_task_role_arn" {
  value = aws_iam_role.ecs_task.arn
}

