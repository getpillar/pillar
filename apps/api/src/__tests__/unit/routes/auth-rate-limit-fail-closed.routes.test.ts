/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import fastifyCookie from "@fastify/cookie";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";

vi.mock("@pillar/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/config")>();
  return {
    ...actual,
    serverConfig: {
      ...actual.serverConfig,
      isTest: false,
      isDev: false,
      isProd: true,
    },
  };
});

vi.mock("@/common/redis.js", () => ({
  redis: {
    status: "reconnecting",
    incr: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
    pexpire: vi.fn(),
    del: vi.fn(),
    defineCommand: vi.fn(),
    rateLimit: vi.fn(
      (
        _key: string,
        _tw: number,
        _max: number,
        _ce: boolean,
        _eb: boolean,
        cb: (err: Error | null, res: [number, number] | null) => void,
      ) => cb(null, [1, 60000]),
    ),
  },
  createRedisConnection: vi.fn(),
}));

vi.mock("@pillar/database", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    tenant: { findUnique: vi.fn() },
    subcontractor: { findFirst: vi.fn() },
  },
  tenantContext: {
    getStore: vi.fn().mockReturnValue({ tenantId: undefined }),
  },
}));

import { authRoutes } from "@/modules/auth/routes/auth.routes.js";
import { customerAuthRoutes } from "@/modules/portals/routes/customer-auth.routes.js";
import { subcontractorPortalRoutes } from "@/modules/subcontractors/routes/subcontractor-portal.routes.js";

describe("ARCH-01: Fail-Closed Auth Rate Limiting When Redis Is Unavailable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildAuthApp = async () => {
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(jwt, {
      secret: "test-secret-key-at-least-32-characters-long",
    });
    await app.register(fastifyCookie, {
      secret: "test-cookie-secret-at-least-32-chars",
    });
    await app.register(authRoutes, { prefix: "/api/v1/auth" });
    await app.register(customerAuthRoutes, {
      prefix: "/api/v1/customer/auth",
    });
    await app.register(subcontractorPortalRoutes, {
      prefix: "/api/v1/sub-portal",
    });
    await app.ready();
    return app;
  };

  it("returns 503 Service Unavailable on POST /api/v1/auth/login when Redis is unavailable", async () => {
    const app = await buildAuthApp();

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: {
        email: "user@example.com",
        password: "Password123!",
      },
    });

    expect(res.statusCode).toBe(503);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");

    await app.close();
  });

  it("returns 503 Service Unavailable on POST /api/v1/auth/forgot-password when Redis is unavailable", async () => {
    const app = await buildAuthApp();

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/auth/forgot-password",
      payload: { email: "user@example.com" },
    });

    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("SERVICE_UNAVAILABLE");

    await app.close();
  });

  it("returns 503 Service Unavailable on POST /api/v1/customer/auth/login when Redis is unavailable", async () => {
    const app = await buildAuthApp();

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/customer/auth/login",
      headers: { "x-tenant-id": "11111111-1111-1111-1111-111111111111" },
      payload: {
        email: "customer@example.com",
        password: "Password123!",
      },
    });

    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("SERVICE_UNAVAILABLE");

    await app.close();
  });

  it("returns 503 Service Unavailable on POST /api/v1/sub-portal/auth/login when Redis is unavailable", async () => {
    const app = await buildAuthApp();

    const res = await app.inject({
      method: "POST",
      url: "/api/v1/sub-portal/auth/login",
      payload: {
        tenantId: "11111111-1111-1111-1111-111111111111",
        email: "sub@example.com",
        accessToken: "valid-access-token",
      },
    });

    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("SERVICE_UNAVAILABLE");

    await app.close();
  });

  it("allows at least 60 requests per minute on POST /api/v1/auth/refresh for NAT/multi-tab SPA reloads", async () => {
    const { redis } = await import("@/common/redis.js");
    const app = await buildAuthApp();

    await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: {},
    });

    const mockedRedis = redis as unknown as {
      rateLimit: ReturnType<typeof vi.fn>;
    };
    const rateLimitCalls = mockedRedis.rateLimit.mock.calls as unknown[][];
    const refreshCall = rateLimitCalls.find(
      (call) => call[1] === 60000 && Number(call[2]) >= 60,
    );
    expect(refreshCall).toBeDefined();

    await app.close();
  });
});
