import { describe, it, expect } from "vitest";
import Fastify from "fastify";
import fastifyCookie from "@fastify/cookie";
import { envSchema, authConfig, securityConfig } from "@pillar/config";

describe("PROD-012: Independent Cookie Secret Validation & Handling", () => {
  const VALID_JWT_SECRET =
    "jwt-super-secret-key-that-is-at-least-32-characters-long-for-auth";
  const VALID_COOKIE_SECRET =
    "cookie-super-secret-key-different-from-jwt-at-least-32-chars";
  const SHORT_COOKIE_SECRET = "short-secret";

  const BASE_PROD_ENV = {
    NODE_ENV: "production",
    JWT_SECRET: VALID_JWT_SECRET,
    DATABASE_URL: "postgresql://user:pass@localhost:5432/pillar_prod",
    REDIS_URL: "redis://localhost:6379",
    ENCRYPTION_KEY:
      "2fd1f1027d66eb81875521ded6a7d4334441d59e2d0108e32285941466282f34",
    S3_BUCKET: "pillar-prod-storage",
  };

  describe("Environment Schema Validation", () => {
    it("should accept valid and distinct COOKIE_SECRET in production mode", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        COOKIE_SECRET: VALID_COOKIE_SECRET,
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.COOKIE_SECRET).toBe(VALID_COOKIE_SECRET);
      }
    });

    it("should reject missing COOKIE_SECRET in production mode", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const cookieIssue = issues.find((i) =>
          i.path.includes("COOKIE_SECRET"),
        );
        expect(cookieIssue).toBeDefined();
        expect(cookieIssue?.message).toContain(
          "COOKIE_SECRET is required in production",
        );
      }
    });

    it("should reject COOKIE_SECRET that reuses JWT_SECRET in production mode", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        COOKIE_SECRET: VALID_JWT_SECRET, // Reusing JWT secret
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const cookieIssue = issues.find((i) =>
          i.path.includes("COOKIE_SECRET"),
        );
        expect(cookieIssue).toBeDefined();
        expect(cookieIssue?.message).toContain(
          "COOKIE_SECRET must not reuse JWT_SECRET",
        );
      }
    });

    it("should reject COOKIE_SECRET shorter than 32 characters in production mode", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        COOKIE_SECRET: SHORT_COOKIE_SECRET,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const cookieIssue = issues.find((i) =>
          i.path.includes("COOKIE_SECRET"),
        );
        expect(cookieIssue).toBeDefined();
        expect(cookieIssue?.message).toContain(
          "at least 32 characters in production",
        );
      }
    });

    it("should allow development mode without explicit COOKIE_SECRET", () => {
      const devResult = envSchema.safeParse({
        NODE_ENV: "development",
        JWT_SECRET: "dev-secret",
      });

      expect(devResult.success).toBe(true);
    });
  });

  describe("Config Object Exports", () => {
    it("should expose cookieSecret on authConfig and securityConfig", () => {
      expect(authConfig.cookieSecret).toBeDefined();
      expect(typeof authConfig.cookieSecret).toBe("string");
      expect(securityConfig.cookieSecret).toBeDefined();
      expect(authConfig.cookieSecret).toBe(securityConfig.cookieSecret);
    });
  });

  describe("Fastify Cookie Signing with Dedicated Secret", () => {
    it("should sign and verify cookies with cookieSecret and fail verification with jwtSecret", async () => {
      const app = Fastify();
      await app.register(fastifyCookie, {
        secret: VALID_COOKIE_SECRET,
      });

      app.get("/set-signed", async (_request, reply) => {
        reply.setCookie("session_token", "user-session-payload-12345", {
          signed: true,
          path: "/",
        });
        return { ok: true };
      });

      app.get("/verify-signed", async (request) => {
        const rawCookieHeader = request.headers.cookie;
        const rawValue = request.cookies.session_token;
        const unsigned = request.unsignCookie(rawValue || "");
        return {
          cookieHeader: rawCookieHeader,
          valid: unsigned.valid,
          value: unsigned.value,
        };
      });

      await app.ready();

      // 1. Get signed cookie
      const setRes = await app.inject({
        method: "GET",
        url: "/set-signed",
      });

      expect(setRes.statusCode).toBe(200);
      const cookieHeader = setRes.headers["set-cookie"] as string;
      expect(cookieHeader).toBeDefined();
      expect(cookieHeader).toContain("session_token=");

      // Extract raw cookie string (e.g. session_token=s%3A...)
      const cookiePart = cookieHeader.split(";")[0];

      // 2. Verify with the matching server (uses VALID_COOKIE_SECRET)
      const verifyRes = await app.inject({
        method: "GET",
        url: "/verify-signed",
        headers: {
          cookie: cookiePart,
        },
      });

      const body = verifyRes.json();
      expect(body.valid).toBe(true);
      expect(body.value).toBe("user-session-payload-12345");

      // 3. Test verification failure when server uses a DIFFERENT secret (e.g. JWT secret)
      const appWithJwtSecret = Fastify();
      await appWithJwtSecret.register(fastifyCookie, {
        secret: VALID_JWT_SECRET, // Different secret!
      });

      appWithJwtSecret.get("/verify-signed", async (request) => {
        const rawValue = request.cookies.session_token;
        const unsigned = request.unsignCookie(rawValue || "");
        return {
          valid: unsigned.valid,
          value: unsigned.value,
        };
      });

      await appWithJwtSecret.ready();

      const failRes = await appWithJwtSecret.inject({
        method: "GET",
        url: "/verify-signed",
        headers: {
          cookie: cookiePart,
        },
      });

      const failBody = failRes.json();
      // Must fail because cookie was signed with COOKIE_SECRET, not JWT_SECRET
      expect(failBody.valid).toBe(false);

      await app.close();
      await appWithJwtSecret.close();
    });
  });
});
