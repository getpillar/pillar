/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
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

describe("tenantPlugin portal authentication & token bypass", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const customerId = "33333333-3333-3333-3333-333333333333";
  const subcontractorId = "44444444-4444-4444-4444-444444444444";

  beforeEach(() => {
    vi.clearAllMocks();
    membershipCache.clear();
  });

  const buildApp = async () => {
    const app = Fastify();

    app.decorate("prisma", prisma);

    await app.register(jwt, {
      secret: "test-secret-key-at-least-32-characters-long",
    });

    await app.register(tenantPlugin);

    // Register dummy endpoints for testing
    app.post("/api/v1/customer/auth/login", async () => ({
      status: "login_ok",
    }));
    app.post("/api/v1/customer/auth/register", async () => ({
      status: "register_ok",
    }));
    app.post("/api/v1/sub-portal/auth/login", async () => ({
      status: "sub_login_ok",
    }));
    app.get("/api/v1/client/view/:token", async () => ({
      status: "client_view_ok",
    }));
    app.get("/api/v1/customer/dashboard", async () => ({
      status: "customer_dashboard_ok",
    }));
    app.post("/api/v1/email/webhooks", async () => ({
      status: "email_webhook_ok",
    }));
    app.post("/email/webhooks", async () => ({
      status: "email_webhook_unprefixed_ok",
    }));
    app.get("/api/v1/projects", async (req) => ({
      status: "projects_ok",
      tenantId: req.tenantId,
      userId: req.userId,
      userRole: req.userRole,
    }));

    return app;
  };

  describe("Public portal routes bypass tenantPlugin", () => {
    it("allows unauthenticated POST to /api/v1/customer/auth/login", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/customer/auth/login",
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({ status: "login_ok" });
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("allows unauthenticated POST to /api/v1/customer/auth/register", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/customer/auth/register",
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({ status: "register_ok" });
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("allows unauthenticated POST to /api/v1/sub-portal/auth/login", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/sub-portal/auth/login",
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({ status: "sub_login_ok" });
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("allows unauthenticated GET to /api/v1/client/view/:token", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/client/view/tok_secure_123",
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({ status: "client_view_ok" });
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("allows unauthenticated access to /api/v1/customer/dashboard past tenantPlugin (deferred to requireCustomer)", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/customer/dashboard",
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({
        status: "customer_dashboard_ok",
      });
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("allows unauthenticated POST to /api/v1/email/webhooks and /email/webhooks past tenantPlugin", async () => {
      const app = await buildApp();
      const v1Res = await app.inject({
        method: "POST",
        url: "/api/v1/email/webhooks",
      });
      expect(v1Res.statusCode).toBe(200);
      expect(JSON.parse(v1Res.payload)).toEqual({ status: "email_webhook_ok" });

      const unprefixedRes = await app.inject({
        method: "POST",
        url: "/email/webhooks",
      });
      expect(unprefixedRes.statusCode).toBe(200);
      expect(JSON.parse(unprefixedRes.payload)).toEqual({
        status: "email_webhook_unprefixed_ok",
      });
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });
  });

  describe("Token bypass for dedicated portal identities", () => {
    it("bypasses TenantMembership lookup for type: 'customer' tokens", async () => {
      const app = await buildApp();
      const customerToken = app.jwt.sign({
        sub: customerId,
        tenantId,
        type: "customer",
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/customer/dashboard",
        headers: {
          authorization: `Bearer ${customerToken}`,
        },
      });

      expect(res.statusCode).toBe(200);
      // Crucial assertion: tenantPlugin must NOT query tenantMembership for customers
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("bypasses TenantMembership lookup for type: 'subcontractor' tokens", async () => {
      const app = await buildApp();
      const subToken = app.jwt.sign({
        sub: subcontractorId,
        tenantId,
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/sub-portal/auth/login",
        headers: {
          authorization: `Bearer ${subToken}`,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("enforces TenantMembership lookup and assigns context for internal user tokens", async () => {
      const app = await buildApp();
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
      expect(prisma.tenantMembership.findUnique).toHaveBeenCalledWith({
        where: {
          tenantId_userId: {
            tenantId,
            userId,
          },
        },
      });
      const body = JSON.parse(res.payload);
      expect(body.tenantId).toBe(tenantId);
      expect(body.userId).toBe(userId);
      expect(body.userRole).toBe(Role.Admin);
    });

    it("returns 403 Forbidden on internal routes if internal user has no TenantMembership", async () => {
      const app = await buildApp();
      (prisma.tenantMembership.findUnique as any).mockResolvedValue(null);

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

      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.payload);
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe("No access to the requested tenant");
    });

    it("authenticates internal requests using request.ticketAuth without mutating authorization header", async () => {
      const app = await buildApp();
      (prisma.tenantMembership.findUnique as any).mockResolvedValue({
        id: "membership-ticket",
        role: Role.Owner,
        permissions: [],
      });

      const userToken = app.jwt.sign({
        sub: userId,
        tenantId,
      });

      // Add a route with onRequest hook simulating SSE ticket exchange
      app.get(
        "/api/v1/stream-test",
        {
          onRequest: async (req) => {
            req.ticketAuth = `Bearer ${userToken}`;
          },
        },
        async (req) => ({
          status: "stream_ok",
          tenantId: req.tenantId,
          userId: req.userId,
          userRole: req.userRole,
          rawAuthHeader: req.headers.authorization,
        }),
      );

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/stream-test",
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.status).toBe("stream_ok");
      expect(body.tenantId).toBe(tenantId);
      expect(body.userId).toBe(userId);
      expect(body.userRole).toBe(Role.Owner);
      // Authorization header must NOT be mutated
      expect(body.rawAuthHeader).toBeUndefined();
    });

    it("returns 403 Forbidden on internal routes when customer token is provided", async () => {
      const app = await buildApp();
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
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("returns 403 Forbidden on internal routes when subcontractor token is provided", async () => {
      const app = await buildApp();
      const subToken = app.jwt.sign({
        sub: subcontractorId,
        tenantId,
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/projects",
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
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });

    it("returns 403 Forbidden on internal routes when token with unknown non-employee type is provided", async () => {
      const app = await buildApp();
      const alienToken = app.jwt.sign({
        sub: "alien-user-id",
        tenantId,
        type: "vendor",
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/projects",
        headers: {
          authorization: `Bearer ${alienToken}`,
        },
      });

      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.payload);
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
      expect(prisma.tenantMembership.findUnique).not.toHaveBeenCalled();
    });
  });
});
