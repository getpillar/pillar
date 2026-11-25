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
  createTenantForUser: vi.fn(),
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  },
}));

describe("POST /api/v1/auth/organization Route", () => {
  const jwtSecret = "super-secret-jwt-signing-key-for-tests-32-chars";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildApp = async () => {
    const app = Fastify();
    await app.register(fastifyCookie);
    await app.register(jwt, { secret: jwtSecret });
    await app.register(authRoutes, { prefix: "/api/v1/auth" });
    return app;
  };

  it("creates organization and returns 201 for authenticated user", async () => {
    const app = await buildApp();
    const token = app.jwt.sign({ sub: "user-123" });

    vi.mocked(AuthService.createTenantForUser).mockResolvedValueOnce({
      data: {
        tenantId: "tenant-456",
        tenant: {
          id: "tenant-456",
          name: "Acme General Contracting",
          slug: "acme-general-contracting",
        },
        tokens: {
          accessToken: "new-access-token",
          refreshToken: "new-refresh-token",
          expiresIn: 900,
        },
        memberships: [
          {
            tenantId: "tenant-456",
            tenantName: "Acme General Contracting",
            tenantSlug: "acme-general-contracting",
            role: "owner",
          },
        ],
      },
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/organization",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        name: "Acme General Contracting",
      },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.tenantId).toBe("tenant-456");
    expect(body.data.tenant.name).toBe("Acme General Contracting");
    expect(body.data.memberships).toHaveLength(1);
    expect(AuthService.createTenantForUser).toHaveBeenCalledWith(
      "user-123",
      "Acme General Contracting",
      expect.any(Function),
    );
  });

  it("returns 401 when authorization header is missing", async () => {
    const app = await buildApp();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/organization",
      payload: {
        name: "Acme General Contracting",
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("returns 400 when organization name is too short", async () => {
    const app = await buildApp();
    const token = app.jwt.sign({ sub: "user-123" });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/organization",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        name: "A",
      },
    });

    expect(response.statusCode).toBe(400);
  });
});
