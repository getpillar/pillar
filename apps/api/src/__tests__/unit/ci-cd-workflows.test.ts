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

    // Never tears down stateful DB/Redis/Caddy with global --force-recreate
    expect(deployEc2).not.toMatch(
      /docker compose -f docker-compose\.prod\.yml up -d --force-recreate\b/,
    );
    expect(deployEc2).toContain(
      "docker compose -f docker-compose.prod.yml up -d --no-deps api worker web docs ai ai-worker",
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

    const rootPkg = JSON.parse(
      fs.readFileSync(path.join(rootDir, "package.json"), "utf-8"),
    ) as { scripts?: Record<string, string> };
    expect(rootPkg.scripts?.["db:deploy"]).toBe(
      "pnpm --filter @pillar/database db:deploy",
    );
  });

  it("enforces container image CVE scanning, CodeQL, strict license checks, and working secret detection in security.yml", () => {
    const sec = readWorkflow("security.yml");

    expect(sec).toContain("github/codeql-action/analyze@v3");
    expect(sec).toContain("pnpm audit --prod --audit-level=high");
    expect(sec).toContain(
      "npx license-checker --summary --production --excludePrivatePackages",
    );
    expect(sec).not.toMatch(/license-checker.*\|\|\s*true/);

    // Container image CVE scan covers all 4 Dockerfiles
    expect(sec).toContain('scan-type: "image"');
    expect(sec).toContain("./apps/api/Dockerfile");
    expect(sec).toContain("./apps/ai/Dockerfile");
    expect(sec).toContain("./apps/web/Dockerfile");
    expect(sec).toContain("./apps/docs/Dockerfile");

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
});
