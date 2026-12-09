import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import fastifyCookie from "@fastify/cookie";
import { authRoutes } from "@/modules/auth/routes/auth.routes.js";
import * as AuthService from "@/modules/auth/services/auth.service.js";

vi.mock("@/modules/auth/services/auth.service.js", () => ({
  registerUser: vi.fn(),
  loginUser: vi.fn(),
  refreshAccessToken: vi.fn(),
  revokeRefreshToken: vi.fn(),
  getUserProfile: vi.fn(),
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  },
}));

describe("POST /api/v1/auth/register Membership Synchronization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildApp = async () => {
    const app = Fastify();
    await app.register(fastifyCookie);
    await app.register(jwt, {
      secret: "super-secret-jwt-signing-key-for-tests-32-chars",
    });
    await app.register(authRoutes, { prefix: "/api/v1/auth" });
    return app;
  };

  it("returns user object with initial tenant membership on successful registration", async () => {
    const app = await buildApp();

    const mockUserId = "usr-1234-uuid";
    const mockTenantId = "ten-5678-uuid";
    const mockTenantName = "Acme Builders Inc.";

    vi.mocked(AuthService.registerUser).mockResolvedValueOnce({
      data: {
        user: {
          id: mockUserId,
          email: "owner@acmebuilders.com",
          name: "John Builder",
          passwordHash: "hashed-pwd",
          avatarUrl: null,
          phone: null,
          isActive: true,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        tenant: {
          id: mockTenantId,
          name: mockTenantName,
          slug: "acme-builders-inc",
          plan: "enterprise",
          baseCurrency: "USD",
          settings: {},
          logoUrl: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        tokens: {
          accessToken: "mock-access-token",
          refreshToken: "mock-refresh-token",
          expiresIn: 900,
        },
      },
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: {
        email: "owner@acmebuilders.com",
        password: "StrongPassword123!",
        name: "John Builder",
        tenantName: mockTenantName,
      },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data).toHaveProperty("user");
    expect(body.data.user).toEqual({
      id: mockUserId,
      email: "owner@acmebuilders.com",
      name: "John Builder",
      memberships: [
        {
          tenantId: mockTenantId,
          tenantName: mockTenantName,
          role: "owner",
        },
      ],
    });
    expect(body.data.tenantId).toBe(mockTenantId);
    expect(body.data.tokens).toHaveProperty("accessToken", "mock-access-token");
  });
});
