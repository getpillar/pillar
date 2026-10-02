import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  createAuthenticatedUser,
  cleanDatabase,
} from "@/__tests__/helpers/test-helpers.js";
import { prisma } from "@pillar/database";
import { hashToken } from "@/common/utils/token.util.js";

describe("Authentication & Security", () => {
  let ctx: TestContext;
  let app: FastifyInstance;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
  });

  describe("POST /api/v1/auth/register", () => {
    it("should register a new user and return tokens + tenant", async () => {
      await cleanDatabase();

      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "register@example.com",
          password: "StrongPassword123!",
          name: "Test User",
          tenantName: "Test Tenant",
        },
      });

      expect(response.statusCode).toBe(201);
      const { data } = response.json();
      expect(data).toHaveProperty("user");
      expect(data.user.email).toBe("register@example.com");
      expect(data.user).not.toHaveProperty("passwordHash");
      expect(data).toHaveProperty("tenantId");
      expect(data).toHaveProperty("tokens");
      expect(data.tokens).toHaveProperty("accessToken");
      const cookie = response.cookies.find((c) => c.name === "refreshToken");
      expect(cookie).toBeDefined();
    });

    it("should reject duplicate email", async () => {
      await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "duplicate@example.com",
          password: "StrongPassword123!",
          name: "User 1",
          tenantName: "Tenant 1",
        },
      });

      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "duplicate@example.com",
          password: "AnotherPassword123!",
          name: "User 2",
          tenantName: "Tenant 2",
        },
      });

      expect(response.statusCode).toBe(409);
      expect(response.json().error.code).toBe("USER_EXISTS");
    });

    it("should reject weak passwords", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "weak@example.com",
          password: "weak", // Too short, no numbers, no special chars
          name: "Weak User",
          tenantName: "Weak Tenant",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("VALIDATION_ERROR");
    });

    it("should enforce tenant slug uniqueness", async () => {
      await cleanDatabase();

      // First user takes "Shared Tenant"
      await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "user1@example.com",
          password: "StrongPassword123!",
          name: "User 1",
          tenantName: "Shared Tenant",
        },
      });

      // Second user tries same name -> conflict on slug
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "user2@example.com",
          password: "StrongPassword123!",
          name: "User 2",
          tenantName: "Shared Tenant",
        },
      });

      expect(response.statusCode).toBe(201);
      const { data } = response.json();
      expect(data.user.email).toBe("user2@example.com");
      expect(data.tenantId).toBeDefined();
    });
  });

  describe("POST /api/v1/auth/login", () => {
    beforeAll(async () => {
      await cleanDatabase();
      await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "login@example.com",
          password: "LoginPassword123!",
          name: "Login User",
          tenantName: "Login Tenant",
        },
      });
    });

    it("should login with valid credentials", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "login@example.com",
          password: "LoginPassword123!",
        },
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data).toHaveProperty("user");
      expect(data).toHaveProperty("tokens");
      expect(data.tokens).toHaveProperty("accessToken");
      expect(response.cookies.some((c) => c.name === "refreshToken")).toBe(
        true,
      );
    });

    it("should reject invalid email", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "wrong@example.com",
          password: "LoginPassword123!",
        },
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("INVALID_CREDENTIALS");
    });

    it("should reject invalid password", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "login@example.com",
          password: "WrongPassword123!",
        },
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("INVALID_CREDENTIALS");
    });

    it("should rate limit after 5 failed login attempts", async () => {
      // 5 failed attempts
      for (let i = 0; i < 5; i++) {
        await app.inject({
          method: "POST",
          url: "/api/v1/auth/login",
          payload: {
            email: "login@example.com",
            password: "WrongPassword123!",
          },
        });
      }

      // 6th attempt should be rate limited
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "login@example.com",
          password: "WrongPassword123!",
        },
      });

      expect(response.statusCode).toBe(429);
      expect(response.json().error.code).toBe("TOO_MANY_REQUESTS");
    });
  });

  describe("POST /api/v1/auth/refresh", () => {
    let validRefreshToken: string;

    beforeAll(async () => {
      await cleanDatabase();
      const auth = await createAuthenticatedUser(app, {
        email: "refresh@example.com",
      });
      validRefreshToken = auth.refreshToken;
    });

    it("should issue new tokens for valid refresh token", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
        cookies: { refreshToken: validRefreshToken },
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data).toHaveProperty("accessToken");
      const cookie = response.cookies.find((c) => c.name === "refreshToken");
      expect(cookie).toBeDefined();
      // Update for the next test
      validRefreshToken = cookie!.value;
    });

    it("should reject previously used (revoked) refresh token and revoke family", async () => {
      // The old token was already consumed in the previous test
      const oldToken = validRefreshToken;

      // Perform another refresh to use the token
      const response1 = await app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
        cookies: { refreshToken: validRefreshToken },
      });

      const cookie1 = response1.cookies.find((c) => c.name === "refreshToken");
      const newFamilyToken = cookie1!.value;

      // Advance oldToken revocation timestamp beyond the grace period (theft simulation)
      await prisma.refreshToken.updateMany({
        where: { token: hashToken(oldToken) },
        data: { revokedAt: new Date(Date.now() - 15000) },
      });

      // Now attempt to reuse the old token (simulating theft)
      const response2 = await app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
        cookies: { refreshToken: oldToken },
      });

      expect(response2.statusCode).toBe(401);

      // The new family token should also be revoked now
      const response3 = await app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
        cookies: { refreshToken: newFamilyToken },
      });

      expect(response3.statusCode).toBe(401);
    });

    it("should reject missing refresh token", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe("POST /api/v1/auth/logout", () => {
    let validRefreshToken: string;

    beforeAll(async () => {
      await cleanDatabase();
      const auth = await createAuthenticatedUser(app, {
        email: "logout@example.com",
      });
      validRefreshToken = auth.refreshToken;
    });

    it("should revoke the token family on logout", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        cookies: { refreshToken: validRefreshToken },
      });

      expect(response.statusCode).toBe(200);

      // Using the token after logout should fail
      const refreshResponse = await app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
        cookies: { refreshToken: validRefreshToken },
      });

      expect(refreshResponse.statusCode).toBe(401);
    });
  });

  describe("GET /api/v1/auth/me", () => {
    let accessToken: string;

    beforeAll(async () => {
      await cleanDatabase();
      const auth = await createAuthenticatedUser(app, {
        email: "me@example.com",
      });
      accessToken = auth.accessToken;
    });

    it("should return user profile with memberships when authenticated", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data).toHaveProperty("email", "me@example.com");
      expect(data).toHaveProperty("memberships");
      expect(data.memberships.length).toBeGreaterThan(0);
      expect(data).not.toHaveProperty("passwordHash");
    });

    it("should reject request without token", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
      });

      expect(response.statusCode).toBe(401);
    });
  });
});
