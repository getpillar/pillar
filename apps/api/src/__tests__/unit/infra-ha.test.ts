import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "../../../../..");
const tfDir = path.join(rootDir, "infra/terraform");

function readTf(relativePath: string): string {
  const fullPath = path.join(tfDir, relativePath);
  expect(fs.existsSync(fullPath)).toBe(true);
  return fs.readFileSync(fullPath, "utf-8");
}

describe("Multi-AZ AWS Infrastructure & Zero-SPOF Architecture (INFRA-01)", () => {
  it("configures encrypted remote S3 backend with DynamoDB state locking", () => {
    const backend = readTf("backend.tf");
    expect(backend).toMatch(/backend\s+"s3"/);
    expect(backend).toMatch(/dynamodb_table\s*=\s*"pillar-terraform-locks"/);
    expect(backend).toMatch(/encrypt\s*=\s*true/);
  });

  it("provisions Multi-AZ VPC across >= 2 AZs with isolated data tier and per-AZ NAT gateways", () => {
    const netMain = readTf("modules/networking/main.tf");
    const netVars = readTf("modules/networking/variables.tf");

    expect(netVars).toMatch(/var\.az_count\s*>=\s*2/);
    expect(netMain).toContain('data "aws_availability_zones" "available"');
    expect(netMain).toContain('resource "aws_subnet" "public"');
    expect(netMain).toContain('resource "aws_subnet" "private_app"');
    expect(netMain).toContain('resource "aws_subnet" "isolated_data"');
    expect(netMain).toContain('resource "aws_nat_gateway" "main"');
    expect(netMain).toContain('resource "aws_flow_log" "main"');
    expect(netMain).toMatch(/map_public_ip_on_launch\s*=\s*false/);
    // DB and Redis security groups allow traffic only from ECS tasks security group
    expect(netMain).toMatch(
      /resource\s+"aws_security_group"\s+"rds"[\s\S]*security_groups\s*=\s*\[aws_security_group\.ecs_tasks\.id\]/,
    );
    expect(netMain).toMatch(
      /resource\s+"aws_security_group"\s+"redis"[\s\S]*security_groups\s*=\s*\[aws_security_group\.ecs_tasks\.id\]/,
    );
  });

  it("configures KMS CMK rotation, Secrets Manager, and least-privilege ECS IAM roles", () => {
    const secMain = readTf("modules/security/main.tf");
    expect(secMain).toMatch(/enable_key_rotation\s*=\s*true/);
    expect(secMain).toContain(
      'resource "aws_secretsmanager_secret" "database"',
    );
    expect(secMain).toContain('resource "aws_secretsmanager_secret" "redis"');
    expect(secMain).toContain('resource "aws_secretsmanager_secret" "app"');
    expect(secMain).toContain('resource "aws_iam_role" "ecs_task_execution"');
    expect(secMain).toContain('resource "aws_iam_role" "ecs_task"');
    expect(secMain).toContain("secretsmanager:GetSecretValue");
  });

  it("enforces Multi-AZ RDS PostgreSQL 16 (PITR/KMS/DeletionProtection), Multi-AZ Redis 7 with noeviction, and S3 buckets", () => {
    const dataMain = readTf("modules/data/main.tf");
    const dataVars = readTf("modules/data/variables.tf");

    // RDS PostgreSQL 16 Multi-AZ
    expect(dataMain).toMatch(/engine\s*=\s*"postgres"/);
    expect(dataMain).toMatch(/multi_az\s*=\s*true/);
    expect(dataMain).toMatch(/storage_encrypted\s*=\s*true/);
    expect(dataMain).toMatch(/publicly_accessible\s*=\s*false/);
    expect(dataMain).toMatch(/skip_final_snapshot\s*=\s*false/);
    expect(dataMain).toMatch(/performance_insights_enabled\s*=\s*true/);
    expect(dataMain).toMatch(/rds\.force_ssl/);
    expect(dataVars).toMatch(/default\s*=\s*35/);

    // ElastiCache Redis 7 Multi-AZ with TLS, auth, and BullMQ-safe noeviction policy
    expect(dataMain).toMatch(/engine\s*=\s*"redis"/);
    expect(dataMain).toMatch(/multi_az_enabled\s*=\s*true/);
    expect(dataMain).toMatch(/automatic_failover_enabled\s*=\s*true/);
    expect(dataMain).toMatch(/transit_encryption_enabled\s*=\s*true/);
    expect(dataMain).toMatch(/at_rest_encryption_enabled\s*=\s*true/);
    expect(dataMain).toMatch(/value\s*=\s*"noeviction"/);
    expect(dataVars).toMatch(/var\.redis_num_cache_clusters\s*>=\s*2/);

    // Durable S3 storage & backups
    expect(dataMain).toContain('resource "aws_s3_bucket" "uploads"');
    expect(dataMain).toContain('resource "aws_s3_bucket" "backups"');
    expect(dataMain).toMatch(/block_public_acls\s*=\s*true/);
    expect(dataMain).toMatch(/object_lock_enabled\s*=\s*true/);
  });

  it("provisions Multi-AZ ECS Fargate services with ALB+WAF, immutable ECR tags, PgBouncer sidecars, and autoscaling >= 2", () => {
    const ecsMain = readTf("modules/ecs_cluster/main.tf");
    const ecsVars = readTf("modules/ecs_cluster/variables.tf");

    // Immutable ECR & scan on push
    expect(ecsMain).toMatch(/image_tag_mutability\s*=\s*"IMMUTABLE"/);
    expect(ecsMain).toMatch(/scan_on_push\s*=\s*true/);

    // WAF + ALB + health checks
    expect(ecsMain).toContain('resource "aws_wafv2_web_acl" "alb"');
    expect(ecsMain).toContain('resource "aws_wafv2_web_acl_association" "alb"');
    expect(ecsMain).toMatch(/drop_invalid_header_fields\s*=\s*true/);
    expect(ecsMain).toMatch(/path\s*=\s*"\/health\/ready"/);

    // Co-located PgBouncer sidecar eliminates single-PgBouncer SPOF
    expect(ecsMain).toContain("pgbouncer_container");
    expect(ecsMain).toContain("pg_isready -h 127.0.0.1 -p 6432");

    // Worker and API HTTP healthchecks + circuit breaker rollback + private subnets (no public IP)
    expect(ecsMain).toContain("http://127.0.0.1:4000/health/ready");
    expect(ecsMain).toContain("http://127.0.0.1:4001/health");
    expect(ecsMain).toContain("http://127.0.0.1:4100/health/ready");
    expect(ecsMain).toContain("http://127.0.0.1:4101/health");
    expect(ecsMain).toContain("http://127.0.0.1:3001/");
    expect(ecsMain).toMatch(/assign_public_ip\s*=\s*false/);
    expect(ecsMain).toMatch(
      /deployment_circuit_breaker\s*\{[^}]*enable\s*=\s*true[^}]*rollback\s*=\s*true/s,
    );

    // Multi-AZ minimum capacity enforcement
    expect(ecsVars).toMatch(/var\.api_min_capacity\s*>=\s*2/);
    expect(ecsVars).toMatch(/var\.worker_min_capacity\s*>=\s*2/);
    expect(ecsVars).toMatch(/var\.docs_min_capacity\s*>=\s*2/);

    // Direct schema migration task definition uses multi-file schema folder
    expect(ecsMain).toContain("--schema=./packages/database/prisma/schema");
  });

  it("provisions CloudWatch alarms and SNS topic for ALB, RDS, Redis, ECS HA floor, DLQ, and SLO dashboard", () => {
    const obsMain = readTf("modules/observability/main.tf");
    expect(obsMain).toContain('resource "aws_sns_topic" "alerts"');
    expect(obsMain).toMatch(/metric_name\s*=\s*"HTTPCode_Target_5XX_Count"/);
    expect(obsMain).toContain('metric_name         = "UnHealthyHostCount"');
    expect(obsMain).toContain('metric_name         = "Evictions"');
    expect(obsMain).toContain('metric_name         = "RunningTaskCount"');
    expect(obsMain).toContain("alb_5xx_error_rate");
    expect(obsMain).toContain("alb_latency_p95");
    expect(obsMain).toContain("dlq_growth");
    expect(obsMain).toContain("health_probe_failure");
    expect(obsMain).toContain(
      'resource "aws_cloudwatch_dashboard" "slo_overview"',
    );
  });

  it("wires all infrastructure modules in root main.tf and preserves CloudFront outputs", () => {
    const rootMain = readTf("main.tf");
    const rootOutputs = readTf("outputs.tf");

    for (const modName of [
      "networking",
      "security",
      "data",
      "ecs_cluster",
      "observability",
      "frontend_cdn",
    ]) {
      expect(rootMain).toContain(`module "${modName}"`);
    }

    for (const outName of [
      "cloudfront_distribution_id",
      "alb_dns_name",
      "postgres_endpoint",
      "redis_primary_endpoint",
      "uploads_bucket_name",
    ]) {
      expect(rootOutputs).toContain(`output "${outName}"`);
    }
  });

  it("containerizes apps/docs cleanly with non-root user and healthcheck", () => {
    const dockerfilePath = path.join(rootDir, "apps/docs/Dockerfile");
    expect(fs.existsSync(dockerfilePath)).toBe(true);
    const content = fs.readFileSync(dockerfilePath, "utf-8");

    expect(content).toContain("turbo prune docs --docker");
    expect(content).toContain("USER pillar");
    expect(content).toContain("EXPOSE 3001");
    expect(content).toContain("HEALTHCHECK");
  });

  it("provides ECS Fargate deployment workflow using immutable Git SHA tags and direct DB migration", () => {
    const workflowPath = path.join(rootDir, ".github/workflows/deploy-ecs.yml");
    expect(fs.existsSync(workflowPath)).toBe(true);
    const content = fs.readFileSync(workflowPath, "utf-8");

    expect(content).toContain("IMAGE_TAG: sha-${{ github.sha }}");
    expect(content).not.toMatch(/:\s*latest/);
    expect(content).toContain("--schema=./packages/database/prisma/schema");
    expect(content).toContain("aws ecs wait services-stable");
    expect(content).toContain("apps/docs/Dockerfile");
    expect(content).toContain("scripts/deploy-frontend-s3.sh");
  });
});
