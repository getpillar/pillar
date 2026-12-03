/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import fastifyCookie from "@fastify/cookie";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import {
  DEFAULT_TRUSTED_PROXIES,
  resolveTrustedProxies,
  serverConfig,
} from "@pillar/config";

vi.mock("@/common/redis.js", () => ({
  redis: {
    status: "ready",
    incr: vi.fn(),
    pexpire: vi.fn(),
    del: vi.fn(),
    get: vi.fn(),
    set: vi.fn(),
    defineCommand: vi.fn(),
  },
  createRedisConnection: vi.fn(),
}));

vi.mock("@/modules/auth/services/auth.service.js", () => ({
  loginUser: vi.fn(),
  registerUser: vi.fn(),
  refreshToken: vi.fn(),
  switchTenant: vi.fn(),
  createOrganization: vi.fn(),
  changePassword: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
}));

import {
  authRoutes,
  loginBruteForceLimiter,
  loginAccountLockout,
} from "@/modules/auth/routes/auth.routes.js";
import * as AuthService from "@/modules/auth/services/auth.service.js";
import { buildAccountLockoutKey } from "@/common/utils/rate-limiter.util.js";

describe("SEC-01: Trusted Proxy IP Resolution & Per-Account Exponential Lockout", () => {
  const trackedIps = new Set<string>();
  const trackedAccountKeys = new Set<string>();

  const trackIp = (ip: string) => {
    trackedIps.add(ip);
    return ip;
  };

  const trackEmail = (email: string) => {
    trackedAccountKeys.add(buildAccountLockoutKey(email));
    return email;
  };

  const buildProxyAwareApp = async () => {
    const app = Fastify({
      trustProxy: serverConfig.trustedProxies,
    });
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(jwt, {
      secret: "test-secret-key-at-least-32-characters-long",
    });
    await app.register(fastifyCookie, {
      secret: "test-cookie-secret-at-least-32-chars",
    });
    await app.register(authRoutes, { prefix: "/api/v1/auth" });
    await app.ready();
    return app;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    for (const ip of trackedIps) {
      await loginBruteForceLimiter.reset(ip);
    }
    for (const key of trackedAccountKeys) {
      await loginAccountLockout.reset(key);
    }
    trackedIps.clear();
    trackedAccountKeys.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("resolveTrustedProxies config", () => {
    it("defaults to explicit loopback and RFC1918/ULA proxy CIDRs (never blind true)", () => {
      const defaults = resolveTrustedProxies(undefined);
      expect(defaults).toEqual([...DEFAULT_TRUSTED_PROXIES]);
      expect(serverConfig.trustedProxies).not.toBe(true);
    });

    it("supports explicit comma-separated CIDRs and disabling via 'false'", () => {
      expect(resolveTrustedProxies("10.10.0.0/16, 172.20.0.1")).toEqual([
        "10.10.0.0/16",
        "172.20.0.1",
      ]);
      expect(resolveTrustedProxies("false")).toBe(false);
    });

    it("rejects invalid proxy CIDRs or wildcard values", () => {
      expect(() => resolveTrustedProxies("*")).toThrow(
        /Invalid TRUSTED_PROXIES entry/,
      );
      expect(() => resolveTrustedProxies("999.999.999.999")).toThrow(
        /Invalid TRUSTED_PROXIES entry/,
      );
      expect(() => resolveTrustedProxies("10.0.0.0/99")).toThrow(
        /Invalid TRUSTED_PROXIES entry/,
      );
    });
  });

  describe("Trusted vs Untrusted Proxy X-Forwarded-For Isolation", () => {
    it("isolates login IP rate limits per real client behind Caddy/ALB without colliding across users", async () => {
      const app = await buildProxyAwareApp();
      const proxyIp = "172.18.0.10"; // Docker bridge / Caddy proxy
      const attackerIp = trackIp("203.0.113.10");
      const victimIp = trackIp("198.51.100.25");

      vi.mocked(AuthService.loginUser).mockResolvedValue({
        error: "INVALID_CREDENTIALS",
      } as any);

      // Attacker makes 5 failed logins against distinct target emails from IP 203.0.113.10
      for (let i = 1; i <= 5; i++) {
        const res = await app.inject({
          method: "POST",
          url: "/api/v1/auth/login",
          remoteAddress: proxyIp,
          headers: { "x-forwarded-for": attackerIp },
          payload: {
            email: trackEmail(`target-${i}@example.com`),
            password: "WrongPassword123!",
          },
        });
        expect(res.statusCode).toBe(401);
      }

      // Attacker's 6th request from same forwarded IP is blocked with 429
      const blockedAttacker = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        remoteAddress: proxyIp,
        headers: { "x-forwarded-for": attackerIp },
        payload: {
          email: trackEmail("target-6@example.com"),
          password: "WrongPassword123!",
        },
      });
      expect(blockedAttacker.statusCode).toBe(429);

      // Legitimate user through the SAME Caddy/ALB proxy gets through cleanly
      vi.mocked(AuthService.loginUser).mockResolvedValueOnce({
        data: {
          user: {
            id: "user-1",
            email: "legit@example.com",
            name: "Legit User",
            memberships: [
              {
                tenantId: "11111111-1111-1111-1111-111111111111",
                role: "ADMIN",
                tenant: { name: "Acme" },
              },
            ],
          },
          tokens: {
            accessToken: "jwt-access-token",
            refreshToken: "jwt-refresh-token",
            expiresIn: 900,
          },
        },
      } as any);

      const legitRes = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        remoteAddress: proxyIp,
        headers: { "x-forwarded-for": victimIp },
        payload: {
          email: trackEmail("legit@example.com"),
          password: "CorrectPassword123!",
        },
      });
      expect(legitRes.statusCode).toBe(200);

      await app.close();
    });

    it("ignores spoofed X-Forwarded-For headers from untrusted external sockets", async () => {
      const app = await buildProxyAwareApp();
      const untrustedSocketIp = trackIp("198.51.100.99");

      vi.mocked(AuthService.loginUser).mockResolvedValue({
        error: "INVALID_CREDENTIALS",
      } as any);

      // Untrusted direct caller tries rotating X-Forwarded-For on every request
      for (let i = 1; i <= 5; i++) {
        const res = await app.inject({
          method: "POST",
          url: "/api/v1/auth/login",
          remoteAddress: untrustedSocketIp,
          headers: { "x-forwarded-for": `203.0.113.${100 + i}` },
          payload: {
            email: trackEmail(`spoof-target-${i}@example.com`),
            password: "WrongPassword123!",
          },
        });
        expect(res.statusCode).toBe(401);
      }

      // 6th attempt is still throttled by untrusted socket IP (spoofed header ignored)
      const throttled = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        remoteAddress: untrustedSocketIp,
        headers: { "x-forwarded-for": "203.0.113.250" },
        payload: {
          email: trackEmail("spoof-target-6@example.com"),
          password: "WrongPassword123!",
        },
      });
      expect(throttled.statusCode).toBe(429);

      await app.close();
    });
  });

  describe("Per-Account Exponential Lockout Across Rotating Client IPs", () => {
    it("locks the targeted email across rotating client IPs and blocks tenantId rotation", async () => {
      const app = await buildProxyAwareApp();
      const proxyIp = "10.0.1.25"; // AWS ALB VPC IP
      const targetEmail = trackEmail("executive@example.com");

      vi.mocked(AuthService.loginUser).mockResolvedValue({
        error: "INVALID_CREDENTIALS",
      } as any);

      // 5 failed attempts from 5 completely different botnet IPs
      for (let i = 1; i <= 5; i++) {
        const clientIp = trackIp(`203.0.113.${i}`);
        const res = await app.inject({
          method: "POST",
          url: "/api/v1/auth/login",
          remoteAddress: proxyIp,
          headers: { "x-forwarded-for": clientIp },
          payload: {
            email: targetEmail,
            password: `Attempt-${i}`,
            tenantId: "11111111-1111-1111-1111-111111111111",
          },
        });
        expect(res.statusCode).toBe(401);
      }

      expect(AuthService.loginUser).toHaveBeenCalledTimes(5);

      // 6th attempt from a fresh 6th IP (and omitted tenantId + mixed-case email)
      // must be blocked BEFORE calling AuthService.loginUser (protecting Argon2 CPU)
      const freshBotIp = trackIp("203.0.113.200");
      const lockedRes = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        remoteAddress: proxyIp,
        headers: { "x-forwarded-for": freshBotIp },
        payload: {
          email: "EXECUTIVE@example.com",
          password: "Attempt-6",
        },
      });

      expect(lockedRes.statusCode).toBe(429);
      expect(lockedRes.headers["retry-after"]).toBeDefined();
      expect(Number(lockedRes.headers["retry-after"])).toBeGreaterThanOrEqual(
        1,
      );
      expect(lockedRes.json().error.code).toBe("TOO_MANY_REQUESTS");
      expect(AuthService.loginUser).toHaveBeenCalledTimes(5);

      // Unrelated account on the same tenant/proxy remains unaffected
      vi.mocked(AuthService.loginUser).mockResolvedValueOnce({
        data: {
          user: {
            id: "user-2",
            email: "colleague@example.com",
            name: "Colleague",
            memberships: [
              {
                tenantId: "11111111-1111-1111-1111-111111111111",
                role: "USER",
                tenant: { name: "Acme" },
              },
            ],
          },
          tokens: {
            accessToken: "jwt-access-token-2",
            refreshToken: "jwt-refresh-token-2",
            expiresIn: 900,
          },
        },
      } as any);

      const colleagueRes = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        remoteAddress: proxyIp,
        headers: { "x-forwarded-for": freshBotIp },
        payload: {
          email: trackEmail("colleague@example.com"),
          password: "ValidPassword123!",
        },
      });
      expect(colleagueRes.statusCode).toBe(200);

      await app.close();
    });
  });
});
