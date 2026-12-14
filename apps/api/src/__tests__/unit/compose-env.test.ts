import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  envSchema,
  resolvePillarAIUrl,
  resolveDatabaseUrl,
  isPgBouncerDatabaseUrl,
  DEFAULT_DB_POOL_SIZE,
  DEFAULT_PGBOUNCER_POOL_SIZE,
  DEFAULT_DB_POOL_TIMEOUT_SECONDS,
} from "@pillar/config";

describe("Production Docker Compose Environment Configuration", () => {
  const rootDir = path.resolve(__dirname, "../../../../../");
  const composeProdPath = path.join(rootDir, "docker-compose.prod.yml");
  const envExamplePath = path.join(rootDir, ".env.production.example");

  it("ensures docker-compose.prod.yml injects all required observability, webhook, and email env vars into api service", () => {
    expect(fs.existsSync(composeProdPath)).toBe(true);
    const content = fs.readFileSync(composeProdPath, "utf-8");

    const apiBlock = content.slice(
      content.indexOf("container_name: pillar-api-prod"),
      content.indexOf("container_name: pillar-worker-prod"),
    );

    // Observability & Sentry
    expect(apiBlock).toMatch(/SENTRY_DSN:\s*\$\{SENTRY_DSN:-\}/);

    // ERP Webhook secret
    expect(apiBlock).toMatch(
      /ERP_WEBHOOK_SECRET:\s*\$\{ERP_WEBHOOK_SECRET:-\}/,
    );

    // SMTP / Email settings
    expect(apiBlock).toMatch(/SMTP_HOST:\s*\$\{SMTP_HOST:-\}/);
    expect(apiBlock).toMatch(/SMTP_PORT:\s*\$\{SMTP_PORT:-587\}/);
    expect(apiBlock).toMatch(/SMTP_USER:\s*\$\{SMTP_USER:-\}/);
    expect(apiBlock).toMatch(/SMTP_PASS:\s*\$\{SMTP_PASS:-\}/);
    expect(apiBlock).toMatch(/SMTP_SECURE:\s*\$\{SMTP_SECURE:-false\}/);
    expect(apiBlock).toMatch(
      /EMAIL_FROM:\s*\$\{EMAIL_FROM:-notifications@pillar\.build\}/,
    );
  });

  it("ensures docker-compose.prod.yml injects observability and email env vars into worker service", () => {
    const content = fs.readFileSync(composeProdPath, "utf-8");

    const workerBlock = content.slice(
      content.indexOf("container_name: pillar-worker-prod"),
      content.indexOf("container_name: pillar-web-prod"),
    );

    expect(workerBlock).toMatch(/SENTRY_DSN:\s*\$\{SENTRY_DSN:-\}/);
    expect(workerBlock).toMatch(/SMTP_HOST:\s*\$\{SMTP_HOST:-\}/);
    expect(workerBlock).toMatch(/SMTP_PORT:\s*\$\{SMTP_PORT:-587\}/);
    expect(workerBlock).toMatch(/SMTP_USER:\s*\$\{SMTP_USER:-\}/);
    expect(workerBlock).toMatch(/SMTP_PASS:\s*\$\{SMTP_PASS:-\}/);
    expect(workerBlock).toMatch(/SMTP_SECURE:\s*\$\{SMTP_SECURE:-false\}/);
    expect(workerBlock).toMatch(
      /EMAIL_FROM:\s*\$\{EMAIL_FROM:-notifications@pillar\.build\}/,
    );
  });

  it("ensures .env.production.example documents SENTRY_DSN, ERP_WEBHOOK_SECRET, and SMTP variables", () => {
    expect(fs.existsSync(envExamplePath)).toBe(true);
    const content = fs.readFileSync(envExamplePath, "utf-8");

    expect(content).toMatch(/SENTRY_DSN=/);
    expect(content).toMatch(/ERP_WEBHOOK_SECRET=/);
    expect(content).toMatch(/SMTP_HOST=/);
    expect(content).toMatch(/SMTP_PORT=587/);
    expect(content).toMatch(/SMTP_USER=/);
    expect(content).toMatch(/SMTP_PASS=/);
    expect(content).toMatch(/SMTP_SECURE=false/);
    expect(content).toMatch(/EMAIL_FROM=notifications@mail\.getpillar\.in/);
    expect(content).toMatch(/RESEND_API_KEY=/);
    expect(content).toMatch(/PILLAR_AI_URL=http:\/\/pillar-ai:4100/);
    expect(content).toMatch(/DOMAIN=getpillar\.in/);
    expect(content).toMatch(/CORS_ORIGIN=https:\/\/getpillar\.in/);
    expect(content).toMatch(/FRONTEND_URL=https:\/\/getpillar\.in/);
    expect(content).toMatch(/STORAGE_DRIVER=s3/);
    expect(content).toMatch(/S3_BUCKET=pillar-storage/);
    expect(content).toMatch(/S3_REGION=auto/);
    expect(content).toMatch(/S3_ENDPOINT=/);
    expect(content).toMatch(/S3_FORCE_PATH_STYLE=true/);
    expect(content).toMatch(/STORAGE_SIGNING_SECRET=/);
    expect(content).toMatch(/BACKUP_S3_BUCKET=pillar-backups/);
    expect(content).toMatch(/AWS_REGION=auto/);
    expect(content).toMatch(/AWS_S3_ENDPOINT=/);
    expect(content).toMatch(/WAL_LOCAL_RETENTION_MINUTES=360/);
    expect(content).toMatch(/BILLING_ENABLED=false/);
  });

  it("ensures docker-compose.prod.yml and docker-compose.yml configure PILLAR_AI_URL for containerized AI discovery (ARCH-02)", () => {
    const prodContent = fs.readFileSync(composeProdPath, "utf-8");
    const apiBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-api-prod"),
      prodContent.indexOf("container_name: pillar-worker-prod"),
    );
    expect(apiBlock).toMatch(
      /PILLAR_AI_URL:\s*\$\{PILLAR_AI_URL:-http:\/\/pillar-ai:4100\}/,
    );

    const devComposePath = path.join(rootDir, "docker-compose.yml");
    const devContent = fs.readFileSync(devComposePath, "utf-8");
    const devApiBlock = devContent.slice(
      devContent.indexOf("container_name: pillar-api"),
      devContent.indexOf("container_name: pillar-worker"),
    );
    expect(devApiBlock).toMatch(
      /PILLAR_AI_URL:\s*\$\{PILLAR_AI_URL:-http:\/\/pillar-ai:4100\}/,
    );
    expect(devContent).toMatch(/aliases:\s*\n\s*-\s*pillar-ai/);

    const devEnvExample = fs.readFileSync(
      path.join(rootDir, ".env.example"),
      "utf-8",
    );
    expect(devEnvExample).toMatch(/PILLAR_AI_URL=http:\/\/127\.0\.0\.1:4100/);
  });

  it("validates PILLAR_AI_URL and resolves environment-specific defaults in @pillar/config (ARCH-02)", () => {
    const baseProdEnv = {
      NODE_ENV: "production",
      JWT_SECRET: "super-secure-production-jwt-secret-key-12345",
      COOKIE_SECRET: "distinct-cookie-secret-for-production-min-32-chars",
      ENCRYPTION_KEY:
        "2fd1f1027d66eb81875521ded6a7d4334441d59e2d0108e32285941466282f34",
      DATABASE_URL: "postgresql://user:pass@postgres:5432/pillar",
      REDIS_URL: "redis://redis:6379",
      S3_BUCKET: "pillar-prod-storage",
    };

    // 1. Default in production/staging without explicit PILLAR_AI_URL -> pillar-ai DNS
    const prodParsed = envSchema.parse(baseProdEnv);
    expect(resolvePillarAIUrl(prodParsed)).toBe("http://pillar-ai:4100");
    expect(
      resolvePillarAIUrl({
        PILLAR_AI_URL: undefined,
        PILLAR_AI_PORT: 4100,
        NODE_ENV: "staging",
      }),
    ).toBe("http://pillar-ai:4100");

    // 2. Default in development/test without explicit PILLAR_AI_URL -> loopback
    const devParsed = envSchema.parse({
      NODE_ENV: "development",
      JWT_SECRET: "dev-jwt-secret",
    });
    expect(resolvePillarAIUrl(devParsed)).toBe("http://127.0.0.1:4100");

    // 3. Explicit PILLAR_AI_URL trims trailing slash and overrides default
    const customParsed = envSchema.parse({
      ...baseProdEnv,
      PILLAR_AI_URL: "https://ai.internal.pillar.local:8443/",
    });
    expect(customParsed.PILLAR_AI_URL).toBe(
      "https://ai.internal.pillar.local:8443",
    );
    expect(resolvePillarAIUrl(customParsed)).toBe(
      "https://ai.internal.pillar.local:8443",
    );

    // 4. Empty string is normalized to undefined so fallback applies
    const emptyParsed = envSchema.parse({
      ...baseProdEnv,
      PILLAR_AI_URL: "",
    });
    expect(emptyParsed.PILLAR_AI_URL).toBeUndefined();
    expect(resolvePillarAIUrl(emptyParsed)).toBe("http://pillar-ai:4100");

    // 5. Invalid URL or non-HTTP(S) scheme is rejected
    expect(
      envSchema.safeParse({ ...baseProdEnv, PILLAR_AI_URL: "not-a-url" })
        .success,
    ).toBe(false);
    expect(
      envSchema.safeParse({
        ...baseProdEnv,
        PILLAR_AI_URL: "ftp://pillar-ai:4100",
      }).success,
    ).toBe(false);
  });

  it("configures PgBouncer transaction pooling and bounded per-service pools in docker-compose.prod.yml and deploy-vps.yml (ARCH-03)", () => {
    const prodContent = fs.readFileSync(composeProdPath, "utf-8");

    const pgbouncerBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-pgbouncer-prod"),
      prodContent.indexOf("container_name: pillar-db-backup-prod"),
    );
    expect(pgbouncerBlock).toMatch(/POOL_MODE:\s*transaction/);
    expect(pgbouncerBlock).toMatch(/AUTH_TYPE:\s*scram-sha-256/);
    expect(pgbouncerBlock).toMatch(/LISTEN_PORT:\s*6432/);
    expect(pgbouncerBlock).toMatch(/MAX_DB_CONNECTIONS:/);
    expect(pgbouncerBlock).toMatch(
      /pg_isready\s+-h\s+127\.0\.0\.1\s+-p\s+6432/,
    );

    const apiBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-api-prod"),
      prodContent.indexOf("container_name: pillar-worker-prod"),
    );
    expect(apiBlock).toMatch(/@pgbouncer:6432\/.*pgbouncer=true/);
    expect(apiBlock).toMatch(/connection_limit=15/);
    expect(apiBlock).toMatch(/DIRECT_DATABASE_URL:/);
    expect(apiBlock).toMatch(/pgbouncer:\s*\n\s*condition:\s*service_healthy/);

    const workerBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-worker-prod"),
      prodContent.indexOf("container_name: pillar-web-prod"),
    );
    expect(workerBlock).toMatch(/@pgbouncer:6432\/.*pgbouncer=true/);
    expect(workerBlock).toMatch(/connection_limit=10/);
    expect(workerBlock).toMatch(
      /pgbouncer:\s*\n\s*condition:\s*service_healthy/,
    );

    const aiBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-ai-prod"),
      prodContent.indexOf("container_name: pillar-caddy-prod"),
    );
    expect(aiBlock).toMatch(/@pgbouncer:6432\/.*pgbouncer=true/);
    expect(aiBlock).toMatch(/connection_limit=10/);
    expect(aiBlock).toMatch(/pgbouncer:\s*\n\s*condition:\s*service_healthy/);

    const prodEnvExample = fs.readFileSync(envExamplePath, "utf-8");
    expect(prodEnvExample).toMatch(
      /@pgbouncer:6432\/pillar\?schema=public&pgbouncer=true/,
    );
    expect(prodEnvExample).toMatch(/DIRECT_DATABASE_URL=/);

    const deployWorkflow = fs.readFileSync(
      path.join(rootDir, ".github/workflows/deploy-vps.yml"),
      "utf-8",
    );
    expect(deployWorkflow).toContain("--env-file .env.production");
    expect(deployWorkflow).toContain('DATABASE_URL="${DIRECT_DATABASE_URL}"');
    expect(deployWorkflow).toMatch(/PGOPTIONS="-c statement_timeout=0"/);
    expect(prodContent).toMatch(/statement_timeout=30000/);
    expect(prodContent).toMatch(/idle_in_transaction_session_timeout=60000/);
  });

  it("normalizes DATABASE_URL with PgBouncer flags and bounded connection_limit in @pillar/config (ARCH-03)", () => {
    // 1. Direct URL gets default bounded connection_limit and pool_timeout without forcing pgbouncer=true
    const direct = resolveDatabaseUrl({
      DATABASE_URL: "postgresql://user:pass@postgres:5432/pillar?schema=public",
      NODE_ENV: "production",
    });
    const directUrl = new URL(direct!);
    expect(directUrl.searchParams.get("connection_limit")).toBe(
      String(DEFAULT_DB_POOL_SIZE),
    );
    expect(directUrl.searchParams.get("pool_timeout")).toBe(
      String(DEFAULT_DB_POOL_TIMEOUT_SECONDS),
    );
    expect(directUrl.searchParams.get("pgbouncer")).toBeNull();

    // 2. PgBouncer host/port auto-enables pgbouncer=true and defaults to smaller pool ceiling
    const pooled = resolveDatabaseUrl({
      DATABASE_URL:
        "postgresql://user:pass@pgbouncer:6432/pillar?schema=public",
      NODE_ENV: "production",
    });
    const pooledUrl = new URL(pooled!);
    expect(pooledUrl.searchParams.get("pgbouncer")).toBe("true");
    expect(pooledUrl.searchParams.get("connection_limit")).toBe(
      String(DEFAULT_PGBOUNCER_POOL_SIZE),
    );

    // 3. Explicit DB_POOL_SIZE and DB_POOL_TIMEOUT override defaults/existing params
    const overridden = resolveDatabaseUrl({
      DATABASE_URL:
        "postgresql://user:pass@pgbouncer:6432/pillar?connection_limit=5&pool_timeout=5",
      DB_POOL_SIZE: 15,
      DB_POOL_TIMEOUT: 20,
    });
    const overriddenUrl = new URL(overridden!);
    expect(overriddenUrl.searchParams.get("connection_limit")).toBe("15");
    expect(overriddenUrl.searchParams.get("pool_timeout")).toBe("20");
    expect(overriddenUrl.searchParams.get("pgbouncer")).toBe("true");

    // 4. Explicit DB_PGBOUNCER_MODE="false" string parses to false (not Boolean("false")=true)
    const parsedFalse = envSchema.parse({
      NODE_ENV: "development",
      JWT_SECRET: "dev-secret",
      DB_PGBOUNCER_MODE: "false",
    });
    expect(parsedFalse.DB_PGBOUNCER_MODE).toBe(false);
    expect(
      isPgBouncerDatabaseUrl(
        "postgresql://user:pass@pgbouncer:6432/pillar",
        parsedFalse.DB_PGBOUNCER_MODE,
      ),
    ).toBe(false);
  });

  it("enforces non-superuser runtime DB role (pillar_app, NOBYPASSRLS) across production compose, init script, and migrations (SEC-03)", () => {
    const prodContent = fs.readFileSync(composeProdPath, "utf-8");

    const pgbouncerBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-pgbouncer-prod"),
      prodContent.indexOf("container_name: pillar-db-backup-prod"),
    );
    expect(pgbouncerBlock).toMatch(
      /DB_USER:\s*\$\{POSTGRES_APP_USER:-pillar_app\}/,
    );

    const apiBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-api-prod"),
      prodContent.indexOf("container_name: pillar-worker-prod"),
    );
    expect(apiBlock).toMatch(
      /\$\{POSTGRES_APP_USER:-pillar_app\}:.*@pgbouncer:6432/,
    );

    const workerBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-worker-prod"),
      prodContent.indexOf("container_name: pillar-web-prod"),
    );
    expect(workerBlock).toMatch(
      /\$\{POSTGRES_APP_USER:-pillar_app\}:.*@pgbouncer:6432/,
    );

    const aiBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-ai-prod"),
      prodContent.indexOf("container_name: pillar-caddy-prod"),
    );
    expect(aiBlock).toMatch(
      /\$\{POSTGRES_APP_USER:-pillar_app\}:.*@pgbouncer:6432/,
    );

    const initScriptPath = path.join(
      rootDir,
      "docker/postgres/init-app-role.sh",
    );
    expect(fs.existsSync(initScriptPath)).toBe(true);
    const initScript = fs.readFileSync(initScriptPath, "utf-8");
    expect(initScript).toContain("NOSUPERUSER");
    expect(initScript).toContain("NOBYPASSRLS");

    const rlsRoleMigrationPath = path.join(
      rootDir,
      "packages/database/prisma/migrations/20261203000000_rls_app_role/migration.sql",
    );
    expect(fs.existsSync(rlsRoleMigrationPath)).toBe(true);
    const migrationSql = fs.readFileSync(rlsRoleMigrationPath, "utf-8");
    expect(migrationSql).toContain("CREATE ROLE pillar_app");
    expect(migrationSql).toContain("NOBYPASSRLS");

    const prodEnvExample = fs.readFileSync(envExamplePath, "utf-8");
    expect(prodEnvExample).toMatch(/POSTGRES_APP_USER=pillar_app/);
    expect(prodEnvExample).toMatch(/POSTGRES_APP_PASSWORD=/);
  });

  it("enforces worker HTTP healthchecks (<60s detection), readiness probes, and ai-worker service in docker-compose (REL-03)", () => {
    const prodContent = fs.readFileSync(composeProdPath, "utf-8");
    const devContent = fs.readFileSync(
      path.join(rootDir, "docker-compose.yml"),
      "utf-8",
    );

    // Neither compose file may disable worker healthchecks
    expect(prodContent).not.toMatch(/disable:\s*true/);
    expect(devContent).not.toMatch(/disable:\s*true/);

    // API healthcheck probes /health/ready
    const apiBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-api-prod"),
      prodContent.indexOf("container_name: pillar-worker-prod"),
    );
    expect(apiBlock).toMatch(/http:\/\/localhost:4000\/health\/ready/);

    // API worker probes http://localhost:4001/health with <= 45s failure threshold (< 60s)
    const workerBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-worker-prod"),
      prodContent.indexOf("container_name: pillar-web-prod"),
    );
    expect(workerBlock).toMatch(/http:\/\/localhost:4001\/health/);
    expect(workerBlock).toMatch(/interval:\s*15s/);
    expect(workerBlock).toMatch(/retries:\s*3/);

    // AI worker service is configured with scale-to-zero restart policy and :4101/health probe
    const aiWorkerBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-ai-worker-prod"),
    );
    expect(aiWorkerBlock).toMatch(/restart:\s*on-failure/);
    expect(aiWorkerBlock).toMatch(/http:\/\/localhost:4101\/health/);
    expect(aiWorkerBlock).toMatch(/interval:\s*15s/);
    expect(aiWorkerBlock).toMatch(/retries:\s*3/);
  });

  it("configures Nodemailer STARTTLS/pool and email webhook env vars in compose and env.production.example (REL-04)", () => {
    const prodContent = fs.readFileSync(composeProdPath, "utf-8");
    const prodEnvExample = fs.readFileSync(envExamplePath, "utf-8");

    expect(prodContent).toMatch(/EMAIL_PROVIDER:\s*\$\{EMAIL_PROVIDER:-smtp\}/);
    expect(prodContent).toMatch(
      /SMTP_REQUIRE_TLS:\s*\$\{SMTP_REQUIRE_TLS:-true\}/,
    );
    expect(prodContent).toMatch(/SMTP_POOL:\s*\$\{SMTP_POOL:-true\}/);
    expect(prodContent).toMatch(
      /EMAIL_WEBHOOK_SECRET:\s*\$\{EMAIL_WEBHOOK_SECRET:-\}/,
    );

    expect(prodEnvExample).toMatch(/EMAIL_PROVIDER=resend/);
    expect(prodEnvExample).toMatch(/SMTP_REQUIRE_TLS=true/);
    expect(prodEnvExample).toMatch(/SMTP_POOL=true/);
    expect(prodEnvExample).toMatch(/EMAIL_WEBHOOK_SECRET=/);
  });

  it("gates containerized docs service behind optional docs profile without blocking caddy startup (INFRA-01)", () => {
    const prodContent = fs.readFileSync(composeProdPath, "utf-8");

    expect(prodContent).toContain("container_name: pillar-docs-prod");
    const docsBlock = prodContent.slice(
      prodContent.indexOf("\n  docs:"),
      prodContent.indexOf("container_name: pillar-ai-prod"),
    );
    expect(docsBlock).toMatch(/profiles:\s*\[\s*["']?docs["']?\s*\]/);
    expect(docsBlock).toMatch(/dockerfile:\s*apps\/docs\/Dockerfile/);
    expect(docsBlock).toMatch(/PORT:\s*["']?3001["']?/);
    expect(docsBlock).toMatch(/http:\/\/localhost:3001\//);

    const caddyBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-caddy-prod"),
      prodContent.indexOf("container_name: pillar-ai-worker-prod"),
    );
    expect(caddyBlock).toMatch(/depends_on:/);
    expect(caddyBlock).not.toMatch(/-\s*docs\b/);
    expect(caddyBlock).toMatch(/-\s*web\b/);
    expect(caddyBlock).toMatch(/-\s*api\b/);
    expect(caddyBlock).toMatch(/-\s*ai\b/);
  });

  it("tunes docker-compose.prod.yml for 4GB VPS memory budget, Redis noeviction, R2 compatibility, and billing env vars", () => {
    const prodContent = fs.readFileSync(composeProdPath, "utf-8");

    const postgresBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-db-prod"),
      prodContent.indexOf("container_name: pillar-pgbouncer-prod"),
    );
    expect(postgresBlock).toContain("shared_buffers=256MB");
    expect(postgresBlock).toContain("effective_cache_size=768MB");
    expect(postgresBlock).toContain("work_mem=4MB");
    expect(postgresBlock).toMatch(
      /limits:\s*\n\s*cpus:\s*"2"\s*\n\s*memory:\s*1G/,
    );
    expect(postgresBlock).toMatch(
      /reservations:\s*\n\s*cpus:\s*"0\.25"\s*\n\s*memory:\s*384M/,
    );

    const redisBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-redis-prod"),
      prodContent.indexOf("container_name: pillar-api-prod"),
    );
    expect(redisBlock).toContain('"--maxmemory"');
    expect(redisBlock).toContain('"256mb"');
    expect(redisBlock).toContain('"--maxmemory-policy"');
    expect(redisBlock).toContain('"noeviction"');

    const dbBackupBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-db-backup-prod"),
      prodContent.indexOf("container_name: pillar-db-wal-shipper-prod"),
    );
    const walShipperBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-db-wal-shipper-prod"),
      prodContent.indexOf("container_name: pillar-redis-prod"),
    );
    for (const block of [dbBackupBlock, walShipperBlock]) {
      expect(block).toMatch(
        /AWS_REQUEST_CHECKSUM_CALCULATION:\s*when_required/,
      );
      expect(block).toMatch(
        /AWS_RESPONSE_CHECKSUM_VALIDATION:\s*when_required/,
      );
    }
    expect(walShipperBlock).toMatch(
      /WAL_LOCAL_RETENTION_MINUTES:\s*\$\{WAL_LOCAL_RETENTION_MINUTES:-360\}/,
    );

    const apiBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-api-prod"),
      prodContent.indexOf("container_name: pillar-worker-prod"),
    );
    const workerBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-worker-prod"),
      prodContent.indexOf("container_name: pillar-web-prod"),
    );
    const aiBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-ai-prod"),
      prodContent.indexOf("container_name: pillar-caddy-prod"),
    );
    const aiWorkerBlock = prodContent.slice(
      prodContent.indexOf("container_name: pillar-ai-worker-prod"),
    );

    expect(apiBlock).toMatch(
      /CORS_ORIGIN:\s*\$\{CORS_ORIGIN:-https:\/\/getpillar\.in\}/,
    );
    expect(apiBlock).toMatch(
      /FRONTEND_URL:\s*\$\{FRONTEND_URL:-https:\/\/getpillar\.in\}/,
    );
    expect(workerBlock).toMatch(
      /FRONTEND_URL:\s*\$\{FRONTEND_URL:-https:\/\/getpillar\.in\}/,
    );

    expect(apiBlock).toMatch(/BILLING_ENABLED:\s*\$\{BILLING_ENABLED:-false\}/);
    expect(apiBlock).toMatch(/STRIPE_SECRET_KEY:\s*\$\{STRIPE_SECRET_KEY:-\}/);
    expect(apiBlock).toMatch(
      /STRIPE_WEBHOOK_SECRET:\s*\$\{STRIPE_WEBHOOK_SECRET:-\}/,
    );
    expect(apiBlock).toMatch(
      /STRIPE_PRO_PRICE_ID:\s*\$\{STRIPE_PRO_PRICE_ID:-\}/,
    );
    expect(apiBlock).toMatch(
      /STRIPE_ENTERPRISE_PRICE_ID:\s*\$\{STRIPE_ENTERPRISE_PRICE_ID:-\}/,
    );

    for (const block of [apiBlock, workerBlock]) {
      expect(block).toMatch(/limits:\s*\n\s*cpus:\s*"2"\s*\n\s*memory:\s*640M/);
      expect(block).toMatch(
        /reservations:\s*\n\s*cpus:\s*"0\.5"\s*\n\s*memory:\s*192M/,
      );
    }

    for (const block of [aiBlock, aiWorkerBlock]) {
      expect(block).toMatch(/limits:\s*\n\s*cpus:\s*"1"\s*\n\s*memory:\s*512M/);
      expect(block).toMatch(
        /reservations:\s*\n\s*cpus:\s*"0\.2"\s*\n\s*memory:\s*128M/,
      );
      expect(block).toMatch(/S3_ENDPOINT:\s*\$\{S3_ENDPOINT:-\}/);
      expect(block).toMatch(
        /S3_FORCE_PATH_STYLE:\s*\$\{S3_FORCE_PATH_STYLE:-false\}/,
      );
    }

    for (const block of [apiBlock, workerBlock, aiBlock, aiWorkerBlock]) {
      expect(block).toMatch(/S3_SSE_MODE:\s*\$\{S3_SSE_MODE-AES256\}/);
    }

    // Container log rotation cap for 40GB NVMe safety (GAP-3)
    expect(prodContent).toMatch(/x-default-logging:\s*&default-logging/);
    expect(prodContent).toMatch(/driver:\s*json-file/);
    expect(prodContent).toMatch(/max-size:\s*"10m"/);
    expect(prodContent).toMatch(/max-file:\s*"3"/);
    const loggingRefCount = (
      prodContent.match(/logging:\s*\*default-logging/g) ?? []
    ).length;
    expect(loggingRefCount).toBe(12);
  });
});
