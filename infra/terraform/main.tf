terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = ">= 3.5"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# Provider for CloudFront ACM certificate (CloudFront requires ACM certs in us-east-1)
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
}

locals {
  common_tags = {
    Project     = "Pillar"
    Environment = var.environment
    ManagedBy   = "Terraform"
  }

  uploads_bucket_name = var.uploads_bucket_name != "" ? var.uploads_bucket_name : "pillar-${var.environment}-uploads"
  backups_bucket_name = var.backups_bucket_name != "" ? var.backups_bucket_name : "pillar-${var.environment}-backups"
}

module "networking" {
  source = "./modules/networking"

  environment = var.environment
  vpc_cidr    = var.vpc_cidr
  az_count    = var.az_count
  tags        = local.common_tags
}

module "security" {
  source = "./modules/security"

  environment         = var.environment
  aws_region          = var.aws_region
  uploads_bucket_name = local.uploads_bucket_name
  tags                = local.common_tags
}

module "data" {
  source = "./modules/data"

  environment                    = var.environment
  isolated_subnet_ids            = module.networking.isolated_data_subnet_ids
  rds_security_group_id          = module.networking.rds_security_group_id
  redis_security_group_id        = module.networking.redis_security_group_id
  data_kms_key_arn               = module.security.data_kms_key_arn
  database_secret_arn            = module.security.database_secret_arn
  redis_secret_arn               = module.security.redis_secret_arn
  postgres_instance_class        = var.postgres_instance_class
  postgres_backup_retention_days = var.postgres_backup_retention_days
  deletion_protection            = var.deletion_protection
  redis_node_type                = var.redis_node_type
  redis_num_cache_clusters       = var.redis_num_cache_clusters
  uploads_bucket_name            = local.uploads_bucket_name
  backups_bucket_name            = local.backups_bucket_name
  tags                           = local.common_tags
}

module "ecs_cluster" {
  source = "./modules/ecs_cluster"

  environment                 = var.environment
  aws_region                  = var.aws_region
  vpc_id                      = module.networking.vpc_id
  public_subnet_ids           = module.networking.public_subnet_ids
  private_app_subnet_ids      = module.networking.private_app_subnet_ids
  alb_security_group_id       = module.networking.alb_security_group_id
  ecs_tasks_security_group_id = module.networking.ecs_tasks_security_group_id
  data_kms_key_arn            = module.security.data_kms_key_arn
  ecs_task_execution_role_arn = module.security.ecs_task_execution_role_arn
  ecs_task_role_arn           = module.security.ecs_task_role_arn
  database_secret_arn         = module.security.database_secret_arn
  redis_secret_arn            = module.security.redis_secret_arn
  app_secret_arn              = module.security.app_secret_arn
  uploads_bucket_name         = module.data.uploads_bucket_name
  domain_name                 = var.domain_name
  domain_aliases              = var.domain_aliases
  api_domain_name             = var.api_domain_name
  alb_certificate_arn         = var.alb_certificate_arn
  alb_deletion_protection     = var.deletion_protection
  alb_idle_timeout            = var.alb_idle_timeout
  image_tag                   = var.image_tag
  api_min_capacity            = var.api_min_capacity
  worker_min_capacity         = var.worker_min_capacity
  docs_min_capacity           = var.docs_min_capacity
  pillar_ai_enabled           = var.pillar_ai_enabled
  tags                        = local.common_tags

  depends_on = [module.data]
}

module "observability" {
  source = "./modules/observability"

  environment                 = var.environment
  aws_region                  = var.aws_region
  ecs_cluster_name            = module.ecs_cluster.ecs_cluster_name
  api_service_name            = module.ecs_cluster.ecs_service_names.api
  worker_service_name         = module.ecs_cluster.ecs_service_names.worker
  ai_service_name             = module.ecs_cluster.ecs_service_names.ai
  ai_worker_service_name      = module.ecs_cluster.ecs_service_names.ai_worker
  api_log_group_name          = module.ecs_cluster.log_group_names["api"]
  worker_log_group_name       = module.ecs_cluster.log_group_names["worker"]
  ai_worker_log_group_name    = module.ecs_cluster.log_group_names["ai-worker"]
  alb_arn_suffix              = module.ecs_cluster.alb_arn_suffix
  api_target_group_arn_suffix = module.ecs_cluster.api_target_group_arn_suffix
  rds_instance_id             = module.data.postgres_id
  redis_replication_group_id  = module.data.redis_replication_group_id
  alert_email                 = var.alert_email
  tags                        = local.common_tags
}

module "frontend_cdn" {
  source = "./modules/cloudfront_s3_spa"

  environment                  = var.environment
  domain_name                  = var.domain_name
  domain_aliases               = var.domain_aliases
  acm_certificate_arn          = var.acm_certificate_arn
  alb_origin_domain            = var.alb_origin_domain != "" ? var.alb_origin_domain : (var.api_domain_name != "" ? var.api_domain_name : module.ecs_cluster.alb_dns_name)
  alb_origin_protocol_policy   = var.alb_origin_protocol_policy
  alb_origin_read_timeout      = var.alb_origin_read_timeout
  alb_origin_keepalive_timeout = var.alb_origin_keepalive_timeout
  enable_api_proxy_behaviors   = var.enable_api_proxy_behaviors
  api_domain_name              = var.api_domain_name
  waf_web_acl_arn              = var.cloudfront_waf_web_acl_arn
  s3_bucket_name               = var.s3_bucket_name
  price_class                  = var.price_class
  tags                         = local.common_tags
}
