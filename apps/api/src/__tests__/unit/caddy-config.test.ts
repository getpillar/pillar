import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Caddy Configuration Hardening (P1-14)", () => {
  const rootDir = path.resolve(__dirname, "../../../../../");
  const caddyfilePath = path.join(rootDir, "Caddyfile");
  const composeProdPath = path.join(rootDir, "docker-compose.prod.yml");

  it("ensures Caddyfile exists and is readable", () => {
    expect(fs.existsSync(caddyfilePath)).toBe(true);
    const content = fs.readFileSync(caddyfilePath, "utf-8");
    expect(content.length).toBeGreaterThan(0);
  });

  it("configures perimeter request body size limits", () => {
    const content = fs.readFileSync(caddyfilePath, "utf-8");
    expect(content).toMatch(/request_body\s*\{[^}]*max_size\s+50MB/s);
  });

  it("configures all required security headers", () => {
    const content = fs.readFileSync(caddyfilePath, "utf-8");

    // X-Frame-Options
    expect(content).toMatch(/X-Frame-Options\s+"(SAMEORIGIN|DENY)"/);

    // X-Content-Type-Options
    expect(content).toMatch(/X-Content-Type-Options\s+"nosniff"/);

    // Referrer-Policy
    expect(content).toMatch(
      /Referrer-Policy\s+"strict-origin-when-cross-origin"/,
    );

    // Permissions-Policy
    expect(content).toMatch(/Permissions-Policy\s+"[^"]+"/);

    // Strict-Transport-Security
    expect(content).toMatch(
      /Strict-Transport-Security\s+"max-age=\d+;\s*includeSubDomains;\s*preload"/,
    );

    // Server header removal
    expect(content).toMatch(/-Server/);
  });

  it("proxies /api/ai/* to pillar-ai:4100 with prefix stripping", () => {
    const content = fs.readFileSync(caddyfilePath, "utf-8");

    expect(content).toMatch(
      /route\s+\/api\/ai\/\*\s*\{[^}]*reverse_proxy\s+pillar-ai:4100/s,
    );
    expect(content).toMatch(
      /route\s+\/api\/ai\/\*\s*\{[^}]*uri\s+strip_prefix\s+\/api\/ai/s,
    );
  });

  it("ensures /api/ai/* route precedes general /api/* route to prevent shadowing", () => {
    const content = fs.readFileSync(caddyfilePath, "utf-8");

    const aiRouteIndex = content.indexOf("route /api/ai/*");
    const apiRouteIndex = content.indexOf("route /api/*");

    expect(aiRouteIndex).toBeGreaterThan(-1);
    expect(apiRouteIndex).toBeGreaterThan(-1);
    expect(aiRouteIndex).toBeLessThan(apiRouteIndex);
  });

  it("ensures docker-compose.prod.yml configures pillar-ai alias and caddy dependency", () => {
    expect(fs.existsSync(composeProdPath)).toBe(true);
    const content = fs.readFileSync(composeProdPath, "utf-8");

    // Verify pillar-ai alias exists
    expect(content).toMatch(/aliases:\s*\n\s*-\s*pillar-ai/);

    // Verify caddy depends on ai
    const caddyBlock = content.slice(
      content.indexOf("container_name: pillar-caddy-prod"),
    );
    expect(caddyBlock).toMatch(/depends_on:[^}]*-\s*ai/s);
  });
});
