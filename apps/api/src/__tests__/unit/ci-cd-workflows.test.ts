import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "../../../../..");
const workflowsDir = path.join(rootDir, ".github/workflows");

function readWorkflow(filename: string): string {
  const fullPath = path.join(workflowsDir, filename);
  expect(fs.existsSync(fullPath)).toBe(true);
  return fs.readFileSync(fullPath, "utf-8");
}

describe("CI/CD Pipeline Hardening & Release Engineering (INFRA-02)", () => {
  it("removes placeholder deploy.yml workflow", () => {
    expect(fs.existsSync(path.join(workflowsDir, "deploy.yml"))).toBe(false);
  });

  it("fixes deploy-ec2.yml schema path, uses immutable SHA tags, builds all images, and avoids DB/Redis teardown", () => {
    const deployEc2 = readWorkflow("deploy-ec2.yml");

    // Multi-file Prisma schema directory must exist and schema.prisma must not
    expect(
      fs.existsSync(path.join(rootDir, "packages/database/prisma/schema")),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(rootDir, "packages/database/prisma/schema.prisma"),
      ),
    ).toBe(false);

    expect(deployEc2).toContain("--schema=./packages/database/prisma/schema");
    expect(deployEc2).not.toContain("schema.prisma");

    // Immutable SHA tags (never :latest)
    expect(deployEc2).toContain("IMAGE_TAG: sha-${{");
    expect(deployEc2).not.toMatch(/:\s*latest\b/);

    // Builds and pushes all application containers (api, web, ai, docs)
    expect(deployEc2).toContain("./apps/api/Dockerfile");
    expect(deployEc2).toContain("./apps/web/Dockerfile");
    expect(deployEc2).toContain("./apps/ai/Dockerfile");
    expect(deployEc2).toContain("./apps/docs/Dockerfile");
    expect(deployEc2).toContain("export API_IMAGE=");
    expect(deployEc2).toContain("export WEB_IMAGE=");
    expect(deployEc2).toContain("export AI_IMAGE=");
    expect(deployEc2).toContain("export DOCS_IMAGE=");

    // Publishes to GHCR with packages: write and points SPA VITE_API_URL at getpillar.in
    expect(deployEc2).toContain("packages: write");
    expect(deployEc2).toContain("registry: ghcr.io");
    expect(deployEc2).toContain("VITE_API_URL=https://getpillar.in");

    // Passes --env-file .env.production, waits for Postgres readiness, and omits optional docs profile on 4GB VPS
    expect(deployEc2).toContain(
      "docker compose --env-file .env.production -f docker-compose.prod.yml up -d --wait postgres",
    );

    // Never tears down stateful DB/Redis/Caddy with global --force-recreate
    expect(deployEc2).not.toMatch(/--force-recreate\b/);
    expect(deployEc2).toContain(
      "docker compose --env-file .env.production -f docker-compose.prod.yml up -d --no-deps api worker web ai ai-worker",
    );
    expect(deployEc2).toContain("http://localhost:4000/health/ready");
  });

  it("enforces typecheck, pgvector Postgres, migrate deploy, and strict audit in ci.yml", () => {
    const ci = readWorkflow("ci.yml");

    expect(ci).toContain("run: pnpm typecheck");
    expect(ci).toContain("image: pgvector/pgvector:pg16");
    expect(ci).not.toMatch(/image:\s*postgres:15\b/);

    expect(ci).toContain("run: pnpm db:deploy");
    expect(ci).not.toContain("run: pnpm db:push");

    expect(ci).toContain("pnpm audit --prod --audit-level=high");
    expect(ci).not.toMatch(/pnpm audit.*\|\|\s*true/);

    // Workspace packages (@pillar/shared, @pillar/config, @pillar/database) only export ./dist,
    // so CI must build ./packages/* before invoking filtered Vitest runs on apps.
    const buildPackagesIndex = ci.indexOf(
      "pnpm turbo run build --filter=./packages/*",
    );
    const webTestsIndex = ci.indexOf("pnpm --filter @pillar/web test");
    const apiTestsIndex = ci.indexOf("pnpm --filter @pillar/api test");
    expect(buildPackagesIndex).toBeGreaterThan(-1);
    expect(webTestsIndex).toBeGreaterThan(buildPackagesIndex);
    expect(apiTestsIndex).toBeGreaterThan(buildPackagesIndex);

    const rootPkg = JSON.parse(
      fs.readFileSync(path.join(rootDir, "package.json"), "utf-8"),
    ) as { scripts?: Record<string, string> };
    expect(rootPkg.scripts?.["db:deploy"]).toBe(
      "pnpm --filter @pillar/database db:deploy",
    );
  });

  it("enforces Trivy filesystem scan, CodeQL, strict license checks, and working secret detection in security.yml", () => {
    const sec = readWorkflow("security.yml");

    expect(sec).toContain("github/codeql-action/analyze@v3");
    expect(sec).toContain("pnpm audit --prod --audit-level=high");
    expect(sec).toContain(
      "npx license-checker --summary --production --excludePrivatePackages",
    );
    expect(sec).not.toMatch(/license-checker.*\|\|\s*true/);
    expect(sec).toContain('scan-type: "fs"');
    expect(sec).not.toContain("container-cve-scan:");

    // Secret detection has job-level GITLEAKS_LICENSE env and Trivy fallback
    expect(sec).toMatch(/secret-scan:[\s\S]*env:\s*\n\s*GITLEAKS_LICENSE:/);
    expect(sec).toContain('scanners: "secret"');
  });

  it("keeps Prisma CLI available in apps/api/Dockerfile runner for ECS and EC2 migrations", () => {
    const apiDockerfile = fs.readFileSync(
      path.join(rootDir, "apps/api/Dockerfile"),
      "utf-8",
    );

    expect(apiDockerfile).toContain(
      "--schema=./packages/database/prisma/schema",
    );
    expect(apiDockerfile).toContain("pnpm add -g prisma@5.22.0");
  });

  it("generates fumadocs types before docs typecheck and balances billing RLS policy parens", () => {
    const docsPkg = JSON.parse(
      fs.readFileSync(path.join(rootDir, "apps/docs/package.json"), "utf-8"),
    ) as { scripts?: Record<string, string> };
    expect(docsPkg.scripts?.typecheck).toBe("fumadocs-mdx && tsc --noEmit");

    const billingSql = fs.readFileSync(
      path.join(
        rootDir,
        "packages/database/prisma/migrations/20261006000000_subscription_and_billing_schema/migration.sql",
      ),
      "utf-8",
    );
    expect(billingSql).toMatch(
      /WITH CHECK\s*\([\s\S]*?"tenantId"::text = current_setting\('app\.current_tenant_id', true\)\s*\)\s*\)\s*;/,
    );
  });

  it("provides idempotent baseline sync migration prior to 20261118000000 and preserves composite FK unique indexes", () => {
    const syncMigrationPath = path.join(
      rootDir,
      "packages/database/prisma/migrations/20261117000000_sync_pushed_schema_baseline/migration.sql",
    );
    expect(fs.existsSync(syncMigrationPath)).toBe(true);
    const syncSql = fs.readFileSync(syncMigrationPath, "utf-8");

    expect(syncSql).toContain('CREATE TABLE IF NOT EXISTS "customer_bookings"');
    expect(syncSql).toContain(
      'CREATE TABLE IF NOT EXISTS "document_embeddings"',
    );
    expect(syncSql).toContain('CREATE TABLE IF NOT EXISTS "towers"');
    expect(syncSql).not.toMatch(/"embedding"\s+vector\(768\)/);

    const partialUniqueSql = fs.readFileSync(
      path.join(
        rootDir,
        "packages/database/prisma/migrations/20261123000000_soft_delete_partial_unique_indexes/migration.sql",
      ),
      "utf-8",
    );
    expect(partialUniqueSql).not.toContain(
      'DROP INDEX IF EXISTS "projects_id_tenantId_key"',
    );
    expect(partialUniqueSql).not.toContain(
      'DROP INDEX IF EXISTS "subcontractors_id_tenantId_key"',
    );
  });

  it("hardens all runtime Dockerfiles with Alpine security upgrades, pinned pnpm, and npm CLI removal", () => {
    for (const app of ["api", "ai", "docs", "web"]) {
      const df = fs.readFileSync(
        path.join(rootDir, `apps/${app}/Dockerfile`),
        "utf-8",
      );
      expect(df).toContain("corepack prepare pnpm@9.15.0 --activate");
      expect(df).toContain("apk update && apk upgrade --no-cache");
      expect(df).toContain('PATH="$PNPM_HOME:$PNPM_HOME/bin:$PATH"');
      if (app !== "web") {
        expect(df).toContain(
          "rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx",
        );
      }
    }
  });
});
