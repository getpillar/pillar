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

  it("redirects apex /docs* routes to docs.getpillar.in before SPA fallback", () => {
    const content = fs.readFileSync(caddyfilePath, "utf-8");

    const docsRedirectIndex = content.indexOf("route /docs*");
    const spaFallbackIndex = content.indexOf("reverse_proxy web:80");

    expect(docsRedirectIndex).toBeGreaterThan(-1);
    expect(spaFallbackIndex).toBeGreaterThan(-1);
    expect(docsRedirectIndex).toBeLessThan(spaFallbackIndex);
    expect(content).toMatch(
      /route\s+\/docs\*\s*\{[^}]*redir\s+https:\/\/docs\.getpillar\.in\{uri\}\s+permanent/s,
    );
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

  describe("HTTP/2 & Keep-Alive Multiplexing (NET-2)", () => {
    const nginxConfPath = path.join(rootDir, "apps/web/nginx.conf");
    const serverPath = path.join(rootDir, "apps/api/src/server.ts");

    it("configures Caddy global servers options for h1 and h2c cleartext multiplexing", () => {
      const content = fs.readFileSync(caddyfilePath, "utf-8");
      expect(content).toMatch(/servers\s*\{[^}]*protocols\s+h1\s+h2c/s);
    });

    it("configures Caddy trusted_proxies for private ranges so upstream ALB/VPC client IPs are preserved", () => {
      const content = fs.readFileSync(caddyfilePath, "utf-8");
      expect(content).toMatch(
        /servers\s*\{[^}]*trusted_proxies\s+static\s+private_ranges/s,
      );
    });

    it("configures persistent HTTP keepalive connection pooling on Caddy reverse_proxy upstreams", () => {
      const content = fs.readFileSync(caddyfilePath, "utf-8");
      // All main upstreams must have transport http keepalive configured
      expect(content).toMatch(
        /reverse_proxy\s+api:4000\s*\{[^}]*transport\s+http\s*\{[^}]*keepalive\s+90s/s,
      );
      expect(content).toMatch(
        /reverse_proxy\s+pillar-ai:4100\s*\{[^}]*transport\s+http\s*\{[^}]*keepalive\s+90s/s,
      );
      expect(content).toMatch(
        /reverse_proxy\s+web:80\s*\{[^}]*transport\s+http\s*\{[^}]*keepalive\s+90s/s,
      );
    });

    it("configures keepalive connection reuse in apps/web/nginx.conf", () => {
      expect(fs.existsSync(nginxConfPath)).toBe(true);
      const content = fs.readFileSync(nginxConfPath, "utf-8");
      expect(content).toMatch(/keepalive_timeout\s+65s;/);
      expect(content).toMatch(/keepalive_requests\s+1000;/);
    });

    it("configures production CSP in apps/web/nginx.conf allowing blob: PDF/worker resources without localhost leaks", () => {
      const content = fs.readFileSync(nginxConfPath, "utf-8");
      expect(content).toMatch(/img-src\s+[^;]*\bblob:/);
      expect(content).toMatch(/worker-src\s+'self'\s+blob:/);
      expect(content).toMatch(/connect-src\s+[^;]*\bblob:/);
      expect(content).not.toContain("http://localhost:*");
    });

    it("configures synchronized keepAliveTimeout and headersTimeout in apps/api/src/server.ts", () => {
      expect(fs.existsSync(serverPath)).toBe(true);
      const content = fs.readFileSync(serverPath, "utf-8");
      expect(content).toMatch(/app\.server\.keepAliveTimeout\s*=\s*65000;/);
      expect(content).toMatch(/app\.server\.headersTimeout\s*=\s*66000;/);
    });

    it("routes /health, /health/live, and /health/ready to api:4000 on both :80 and HTTPS listeners", () => {
      const content = fs.readFileSync(caddyfilePath, "utf-8");
      expect(content).toMatch(
        /@health\s+path\s+\/health\s+\/health\/live\s+\/health\/ready/,
      );
      expect(content).toMatch(
        /@api_health\s+path\s+\/health\s+\/health\/live\s+\/health\/ready/,
      );
    });

    it("routes docs.getpillar.in to docs:3001 with keepalive pooling", () => {
      const content = fs.readFileSync(caddyfilePath, "utf-8");
      expect(content).toMatch(
        /docs\.getpillar\.in\s*\{[\s\S]*reverse_proxy\s+docs:3001\s*\{[\s\S]*keepalive\s+90s/,
      );
    });
  });
});
