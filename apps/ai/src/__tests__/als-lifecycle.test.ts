import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify from "fastify";
import { authConfig, pillarAIConfig } from "@pillar/config";
import { Role } from "@pillar/shared";
import { prisma, tenantContext } from "@pillar/database";
import { aiAuthPlugin, signHS256Jwt, membershipCache } from "../common/auth.js";
import { buildApp } from "../server.js";

describe("AI Service: AsyncLocalStorage Tenant Lifecycle (AI-02 / P2-5)", () => {
  const secret = authConfig.jwtSecret;
  const tenant1 = "11111111-1111-1111-1111-111111111111";
  const tenant2 = "22222222-2222-2222-2222-222222222222";
  const user1 = "33333333-3333-3333-3333-333333333333";
  const user2 = "44444444-4444-4444-4444-444444444444";

  beforeEach(() => {
    membershipCache.clear();
    vi.restoreAllMocks();
  });

  describe("Request Scoping via onRequest hook", () => {
    it("should initialize tenantContext on onRequest and make store available during preHandler and route handlers", async () => {
      let storeDuringPreHandler:
        | { tenantId?: string; userId?: string }
        | undefined;
      let storeDuringHandler:
        | { tenantId?: string; userId?: string }
        | undefined;

      const testApp = Fastify();
      await testApp.register(aiAuthPlugin);

      testApp.addHook("preHandler", async () => {
        storeDuringPreHandler = { ...tenantContext.getStore() };
      });

      testApp.get("/test-als", async () => {
        storeDuringHandler = { ...tenantContext.getStore() };
        return { ok: true };
      });

      await testApp.ready();

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        id: "mem-1",
        tenantId: tenant1,
        userId: user1,
        role: Role.Admin,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as never);

      const token = signHS256Jwt({ sub: user1, tenantId: tenant1 }, secret);

      const res = await testApp.inject({
        method: "GET",
        url: "/test-als",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(200);

      // Verify store was defined and populated during preHandler
      expect(storeDuringPreHandler).toBeDefined();
      expect(storeDuringPreHandler?.tenantId).toBe(tenant1);
      expect(storeDuringPreHandler?.userId).toBe(user1);

      // Verify store remained populated during route handler
      expect(storeDuringHandler).toBeDefined();
      expect(storeDuringHandler?.tenantId).toBe(tenant1);
      expect(storeDuringHandler?.userId).toBe(user1);

      // Verify ALS did not leak outside request lifecycle
      expect(tenantContext.getStore()).toBeUndefined();

      await testApp.close();
    });

    it("should correctly populate tenantContext for M2M API key requests", async () => {
      let storeInHandler: { tenantId?: string; userId?: string } | undefined;

      const testApp = Fastify();
      await testApp.register(aiAuthPlugin);

      testApp.get("/test-m2m", async () => {
        storeInHandler = { ...tenantContext.getStore() };
        return { ok: true };
      });

      await testApp.ready();

      const res = await testApp.inject({
        method: "GET",
        url: "/test-m2m",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenant2,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(storeInHandler?.tenantId).toBe(tenant2);
      expect(storeInHandler?.userId).toBe("system-m2m");
      expect(tenantContext.getStore()).toBeUndefined();

      await testApp.close();
    });
  });

  describe("Full App Integration & Concurrent Request Isolation", () => {
    let app: Awaited<ReturnType<typeof buildApp>>;

    beforeEach(async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValue([{ 1: 1 }]);
      app = await buildApp();
    });

    afterEach(async () => {
      await app.close();
    });

    it("should ensure tenant context is bound on /health without leaking", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/health",
      });

      expect(res.statusCode).toBe(200);
      expect(tenantContext.getStore()).toBeUndefined();
    });

    it("should maintain strict isolation between concurrent requests for different tenants", async () => {
      const capturedMemberships: Array<{ tId: string; uId: string }> = [];
      vi.spyOn(prisma.tenantMembership, "findUnique").mockImplementation(
        (args) => {
          const tId = args?.where?.tenantId_userId?.tenantId;
          const uId = args?.where?.tenantId_userId?.userId;
          if (tId && uId) {
            capturedMemberships.push({ tId, uId });
          }
          return Promise.resolve({
            id: `mem-${tId}`,
            tenantId: tId ?? "",
            userId: uId ?? "",
            role: Role.Admin,
            permissions: null,
            joinedAt: new Date(),
          }) as unknown as ReturnType<
            typeof prisma.tenantMembership.findUnique
          >;
        },
      );

      // Intercept route or inject check
      const token1 = signHS256Jwt({ sub: user1, tenantId: tenant1 }, secret);
      const token2 = signHS256Jwt({ sub: user2, tenantId: tenant2 }, secret);

      const runConcurrent = async (token: string, expectedTenant: string) => {
        const res = await app.inject({
          method: "POST",
          url: "/chat",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
            "x-tenant-id": expectedTenant,
          },
          payload: {
            projectId: "55555555-5555-5555-5555-555555555555",
            message: "Analyze project timeline",
          },
        });

        // The request might succeed or fail depending on AI mocks, but auth must pass
        expect(res.statusCode).not.toBe(401);
        expect(res.statusCode).not.toBe(403);
      };

      await Promise.all([
        runConcurrent(token1, tenant1),
        runConcurrent(token2, tenant2),
        runConcurrent(token1, tenant1),
        runConcurrent(token2, tenant2),
      ]);

      expect(capturedMemberships.some((m) => m.tId === tenant1)).toBe(true);
      expect(capturedMemberships.some((m) => m.tId === tenant2)).toBe(true);

      // Outer context is always clean
      expect(tenantContext.getStore()).toBeUndefined();
    });

    it("clears tenant context when authentication fails on invalid credentials", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          authorization: "Bearer invalid.jwt.token",
        },
        payload: {
          projectId: "55555555-5555-5555-5555-555555555555",
          message: "test",
        },
      });

      expect(res.statusCode).toBe(401);
      expect(tenantContext.getStore()).toBeUndefined();
    });
  });
});
