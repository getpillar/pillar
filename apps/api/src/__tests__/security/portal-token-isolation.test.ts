/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import { authGuardPlugin } from "@/plugins/auth-guard.plugin.js";
import { tenantPlugin, membershipCache } from "@/plugins/tenant.plugin.js";
import { prisma } from "@pillar/database";
import { Role } from "@pillar/shared";

vi.mock("@pillar/database", () => ({
  prisma: {
    tenantMembership: {
      findUnique: vi.fn(),
    },
  },
  tenantContext: {
    getStore: vi
      .fn()
      .mockReturnValue({ tenantId: undefined, userId: undefined }),
    enterWith: vi.fn(),
  },
}));

describe("Portal Token Isolation Security (authGuardPlugin)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const customerId = "33333333-3333-3333-3333-333333333333";
  const subcontractorId = "44444444-4444-4444-4444-444444444444";

  beforeEach(() => {
    vi.clearAllMocks();
    membershipCache.clear();
  });

  const buildProtectedApp = async () => {
    const app = Fastify();

    app.decorate("prisma", prisma);

    await app.register(jwt, {
      secret: "test-secret-key-at-least-32-characters-long",
    });

    await app.register(tenantPlugin);

    // Protected internal routes scope guarded by authGuardPlugin
    await app.register(async (scope) => {
      await scope.register(authGuardPlugin);
      scope.get("/api/v1/projects", async (req) => ({
        success: true,
        tenantId: req.tenantId,
        userId: req.userId,
      }));
      scope.get("/api/v1/tasks", async (req) => ({
        success: true,
        tenantId: req.tenantId,
      }));
    });

    return app;
  };

  it("strictly forbids external customer tokens from accessing internal protected routes", async () => {
    const app = await buildProtectedApp();
    const customerToken = app.jwt.sign({
      sub: customerId,
      tenantId,
      type: "customer",
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/v1/projects",
      headers: {
        authorization: `Bearer ${customerToken}`,
      },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.payload);
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toBe(
      "Portal tokens are not allowed on this route",
    );
  });

  it("strictly forbids subcontractor tokens from accessing internal protected routes", async () => {
    const app = await buildProtectedApp();
    const subToken = app.jwt.sign({
      sub: subcontractorId,
      tenantId,
      type: "subcontractor",
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/v1/tasks",
      headers: {
        authorization: `Bearer ${subToken}`,
      },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.payload);
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toBe(
      "Portal tokens are not allowed on this route",
    );
  });

  it("allows authorized internal user tokens to access protected routes", async () => {
    const app = await buildProtectedApp();
    (prisma.tenantMembership.findUnique as any).mockResolvedValue({
      tenantId,
      userId,
      role: Role.Admin,
      permissions: [],
    });

    const userToken = app.jwt.sign({
      sub: userId,
      tenantId,
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/v1/projects",
      headers: {
        authorization: `Bearer ${userToken}`,
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(true);
    expect(body.tenantId).toBe(tenantId);
    expect(body.userId).toBe(userId);
  });
});
