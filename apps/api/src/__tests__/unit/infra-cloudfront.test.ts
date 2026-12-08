import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const rootDir = path.resolve(import.meta.dirname, "../../../../..");
const tfDir = path.join(rootDir, "infra/terraform");
const cfnPath = path.join(
  rootDir,
  "infra/cloudformation/pillar-spa-cloudfront.yml",
);
const deployScriptPath = path.join(rootDir, "scripts/deploy-frontend-s3.sh");

function readFile(filePath: string): string {
  expect(fs.existsSync(filePath)).toBe(true);
  return fs.readFileSync(filePath, "utf-8");
}

function extractTerraformSpaRewriteCode(tfSource: string): string {
  const match = tfSource.match(
    /resource\s+"aws_cloudfront_function"\s+"spa_rewrite"[\s\S]*?code\s*=\s*<<-EOF\n([\s\S]*?)\n\s*EOF/,
  );
  const code = match?.[1];
  expect(code).toBeTruthy();
  if (!code) {
    throw new Error(
      "Failed to extract Terraform spa_rewrite CloudFront Function code",
    );
  }
  return code;
}

function extractCloudFormationSpaRewriteCode(cfnSource: string): string {
  const match = cfnSource.match(
    /SpaRouteRewriteFunction:[\s\S]*?FunctionCode:\s*\|\n([\s\S]*?)\n\s*#\s*-{10,}/,
  );
  const rawCode = match?.[1];
  expect(rawCode).toBeTruthy();
  if (!rawCode) {
    throw new Error(
      "Failed to extract CloudFormation SpaRouteRewriteFunction code",
    );
  }
  return rawCode
    .split("\n")
    .map((line) => line.replace(/^ {8}/, ""))
    .join("\n");
}

function invokeCloudFrontHandler(code: string, uri: string): string {
  const script = new vm.Script(
    `${code}\n;handler({ request: { uri: ${JSON.stringify(uri)} } }).uri;`,
  );
  const result = script.runInNewContext({});
  return String(result);
}

describe("CloudFront Edge Routing, Error Passthrough & IaC Completeness (INFRA-03)", () => {
  it("removes distribution-wide 403/404 custom_error_response hijacking in Terraform and CloudFormation", () => {
    const cfMain = readFile(
      path.join(tfDir, "modules/cloudfront_s3_spa/main.tf"),
    );
    const cfn = readFile(cfnPath);

    expect(cfMain).not.toMatch(/^\s*custom_error_response\s*\{/m);
    expect(cfn).not.toMatch(/^\s*CustomErrorResponses:/m);
  });

  it("scopes CloudFront Function SPA route rewriting exclusively to default_cache_behavior", () => {
    const cfMain = readFile(
      path.join(tfDir, "modules/cloudfront_s3_spa/main.tf"),
    );
    const cfn = readFile(cfnPath);

    // Terraform: cloudfront-js-2.0 function attached only inside default_cache_behavior
    expect(cfMain).toContain(
      'resource "aws_cloudfront_function" "spa_rewrite"',
    );
    expect(cfMain).toContain('runtime = "cloudfront-js-2.0"');
    expect(cfMain).toMatch(
      /default_cache_behavior\s*\{[\s\S]*function_association\s*\{[\s\S]*event_type\s*=\s*"viewer-request"[\s\S]*function_arn\s*=\s*aws_cloudfront_function\.spa_rewrite\.arn/,
    );
    const fnAssociationMatches =
      cfMain.match(
        /function_arn\s*=\s*aws_cloudfront_function\.spa_rewrite\.arn/g,
      ) ?? [];
    expect(fnAssociationMatches).toHaveLength(1);

    // default_cache_behavior respects S3 Cache-Control (UseOriginCacheControlHeaders)
    expect(cfMain).toContain("83da9c7e-98b4-4e11-a168-04f0df8e2c65");

    // CloudFormation: AWS::CloudFront::Function attached only to DefaultCacheBehavior
    expect(cfn).toContain("Type: AWS::CloudFront::Function");
    expect(cfn).toContain("Runtime: cloudfront-js-2.0");
    expect(cfn).toMatch(
      /DefaultCacheBehavior:[\s\S]*FunctionAssociations:[\s\S]*EventType:\s*viewer-request[\s\S]*FunctionARN:\s*!GetAtt SpaRouteRewriteFunction\.FunctionARN/,
    );
    const cfnFnMatches =
      cfn.match(/SpaRouteRewriteFunction\.FunctionARN/g) ?? [];
    expect(cfnFnMatches).toHaveLength(1);
    expect(cfn).toContain("83da9c7e-98b4-4e11-a168-04f0df8e2c65");
  });

  it("executes Terraform and CloudFormation SPA rewrite functions cleanly without touching /api/*, /health, or static files", () => {
    const cfMain = readFile(
      path.join(tfDir, "modules/cloudfront_s3_spa/main.tf"),
    );
    const cfn = readFile(cfnPath);

    const tfCode = extractTerraformSpaRewriteCode(cfMain);
    const cfnCode = extractCloudFormationSpaRewriteCode(cfn);

    for (const code of [tfCode, cfnCode]) {
      // Client-side SPA routes rewrite to /index.html
      expect(invokeCloudFrontHandler(code, "/")).toBe("/index.html");
      expect(invokeCloudFrontHandler(code, "/projects")).toBe("/index.html");
      expect(
        invokeCloudFrontHandler(
          code,
          "/projects/550e8400-e29b-41d4-a716-446655440000/budget",
        ),
      ).toBe("/index.html");
      expect(invokeCloudFrontHandler(code, "/login/")).toBe("/index.html");

      // API & health routes NEVER rewrite (403/404 JSON passes through)
      expect(invokeCloudFrontHandler(code, "/api/v1/nonexistent")).toBe(
        "/api/v1/nonexistent",
      );
      expect(invokeCloudFrontHandler(code, "/api/v1/projects")).toBe(
        "/api/v1/projects",
      );
      expect(invokeCloudFrontHandler(code, "/api")).toBe("/api");
      expect(invokeCloudFrontHandler(code, "/health")).toBe("/health");
      expect(invokeCloudFrontHandler(code, "/health/ready")).toBe(
        "/health/ready",
      );

      // Static files with extensions keep their exact path
      expect(invokeCloudFrontHandler(code, "/assets/main-abc123.js")).toBe(
        "/assets/main-abc123.js",
      );
      expect(invokeCloudFrontHandler(code, "/sw.js")).toBe("/sw.js");
      expect(invokeCloudFrontHandler(code, "/manifest.webmanifest")).toBe(
        "/manifest.webmanifest",
      );
      expect(invokeCloudFrontHandler(code, "/missing.png")).toBe(
        "/missing.png",
      );
    }
  });

  it("supports configurable origin read timeouts and dedicated api.<domain> SSE isolation in Terraform and CloudFormation", () => {
    const cfMain = readFile(
      path.join(tfDir, "modules/cloudfront_s3_spa/main.tf"),
    );
    const cfVars = readFile(
      path.join(tfDir, "modules/cloudfront_s3_spa/variables.tf"),
    );
    const rootVars = readFile(path.join(tfDir, "variables.tf"));
    const rootMain = readFile(path.join(tfDir, "main.tf"));
    const rootOutputs = readFile(path.join(tfDir, "outputs.tf"));
    const cfn = readFile(cfnPath);

    expect(cfVars).toContain('variable "alb_origin_read_timeout"');
    expect(cfVars).toContain('variable "alb_origin_keepalive_timeout"');
    expect(cfVars).toContain('variable "enable_api_proxy_behaviors"');
    expect(cfVars).toContain('variable "api_domain_name"');
    expect(cfMain).toContain(
      "origin_read_timeout      = var.alb_origin_read_timeout",
    );
    expect(cfMain).toContain(
      "origin_keepalive_timeout = var.alb_origin_keepalive_timeout",
    );
    expect(cfMain).toContain("for_each = local.include_api_proxy ? [1] : []");
    // Only attach custom CNAME aliases when a custom ACM certificate is provided
    expect(cfMain).toContain('var.acm_certificate_arn != "" ?');

    expect(rootVars).toContain('variable "api_domain_name"');
    expect(rootVars).toContain('variable "enable_api_proxy_behaviors"');
    expect(rootVars).toContain('variable "alb_origin_read_timeout"');
    expect(rootMain).toContain(
      "enable_api_proxy_behaviors   = var.enable_api_proxy_behaviors",
    );
    expect(rootOutputs).toContain('output "spa_rewrite_function_arn"');
    expect(rootOutputs).toContain('output "api_endpoint"');

    expect(cfn).toContain("EnableApiProxyBehaviors:");
    expect(cfn).toContain("OriginReadTimeout:");
    expect(cfn).toContain("OriginReadTimeout: !Ref OriginReadTimeout");
    expect(cfn).toContain("IncludeApiProxyBehaviors:");
  });

  it("configures ECS task definitions, PgBouncer startup params, Cloud Map AI DNS, and S3 deploy script safely", () => {
    const ecsMain = readFile(path.join(tfDir, "modules/ecs_cluster/main.tf"));
    const deployScript = readFile(deployScriptPath);

    // PgBouncer compatibility with Prisma startup parameters
    expect(ecsMain).toContain('"IGNORE_STARTUP_PARAMETERS"');
    expect(ecsMain).toContain("extra_float_digits,options");

    // Required production env vars across API, worker, AI, and AI worker
    expect(ecsMain).toContain('"FRONTEND_URL"');
    expect(ecsMain).toContain('"STORAGE_DRIVER"');
    expect(ecsMain).toContain('"PILLAR_AI_URL"');
    expect(ecsMain).toContain("aws_service_discovery_private_dns_namespace");
    expect(ecsMain).toContain("aws_service_discovery_service");

    // ai & ai_worker must receive COOKIE_SECRET required by @pillar/config in production
    const cookieSecretRefs = ecsMain.match(/name = "COOKIE_SECRET"/g) ?? [];
    expect(cookieSecretRefs.length).toBeGreaterThanOrEqual(4);

    // S3 frontend deploy script protects unhashed PWA entrypoints with no-cache
    expect(deployScript).toContain('--exclude "registerSW.js"');
    expect(deployScript).toContain('--include "registerSW.js"');
    expect(deployScript).toContain('SKIP_BUILD="${SKIP_BUILD:-false}"');
  });
});
