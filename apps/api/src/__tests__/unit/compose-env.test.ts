import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { envSchema, resolvePillarAIUrl } from "@pillar/config";

describe("Production Docker Compose Environment Configuration (P1-12)", () => {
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
    expect(content).toMatch(/EMAIL_FROM=notifications@pillar\.build/);
    expect(content).toMatch(/PILLAR_AI_URL=http:\/\/pillar-ai:4100/);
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
});
