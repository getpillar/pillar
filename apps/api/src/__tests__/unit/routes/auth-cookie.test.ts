import { describe, it, expect, afterEach } from "vitest";
import Fastify from "fastify";
import fastifyCookie from "@fastify/cookie";
import {
  cookieOptions,
  isSecureCookie,
} from "@/modules/auth/routes/auth.routes.js";

describe("Auth Routes — Cookie Security & Staging Secure Flag (P1-11)", () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  describe("isSecureCookie helper", () => {
    it("returns true for production environment", () => {
      expect(isSecureCookie("production")).toBe(true);
    });

    it("returns true for staging environment", () => {
      expect(isSecureCookie("staging")).toBe(true);
    });

    it("returns false for development environment", () => {
      expect(isSecureCookie("development")).toBe(false);
    });

    it("returns false for test environment", () => {
      expect(isSecureCookie("test")).toBe(false);
    });

    it("returns false for undefined or unknown environment", () => {
      expect(isSecureCookie("")).toBe(false);
      expect(isSecureCookie("local")).toBe(false);
    });
  });

  describe("cookieOptions structure", () => {
    it("has httpOnly, strict sameSite, restricted path, and persistent maxAge", () => {
      expect(cookieOptions.httpOnly).toBe(true);
      expect(cookieOptions.sameSite).toBe("strict");
      expect(cookieOptions.path).toBe("/api/v1/auth");
      expect(cookieOptions.maxAge).toBeGreaterThan(0);
    });

    it("resolves secure to true when process.env.NODE_ENV is staging", () => {
      process.env.NODE_ENV = "staging";
      expect(cookieOptions.secure).toBe(true);
    });

    it("resolves secure to true when process.env.NODE_ENV is production", () => {
      process.env.NODE_ENV = "production";
      expect(cookieOptions.secure).toBe(true);
    });
  });

  describe("Fastify Set-Cookie Header Serialization", () => {
    it("includes HttpOnly, SameSite=Strict, Path=/api/v1/auth in cookie header", async () => {
      const app = Fastify();
      await app.register(fastifyCookie);

      app.get("/test-cookie", async (_req, reply) => {
        reply.setCookie(
          "refreshToken",
          "sample-refresh-token-value",
          cookieOptions,
        );
        return { ok: true };
      });

      const res = await app.inject({
        method: "GET",
        url: "/test-cookie",
      });

      expect(res.statusCode).toBe(200);
      const setCookie = res.headers["set-cookie"] as string;
      expect(setCookie).toBeDefined();
      expect(setCookie).toContain("refreshToken=sample-refresh-token-value");
      expect(setCookie).toContain("Path=/api/v1/auth");
      expect(setCookie).toContain("HttpOnly");
      expect(setCookie).toContain("SameSite=Strict");
    });

    it("includes Secure flag when in staging environment", async () => {
      process.env.NODE_ENV = "staging";

      const app = Fastify();
      await app.register(fastifyCookie);

      app.get("/test-staging-cookie", async (_req, reply) => {
        reply.setCookie("refreshToken", "staging-token-12345", cookieOptions);
        return { ok: true };
      });

      const res = await app.inject({
        method: "GET",
        url: "/test-staging-cookie",
      });

      expect(res.statusCode).toBe(200);
      const setCookie = res.headers["set-cookie"] as string;
      expect(setCookie).toBeDefined();
      expect(setCookie).toContain("Secure");
    });
  });
});
