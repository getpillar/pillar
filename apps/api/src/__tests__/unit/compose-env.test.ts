import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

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
  });
});
