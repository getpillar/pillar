import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  tenantContext,
  tenantMiddleware,
  basePrisma,
  type PrismaMiddlewareParams,
  type MiddlewareContext,
} from "@pillar/database";

describe("Fastify AsyncLocalStorage Lifecycle & Tenant Middleware Fail-Closed (Task 2.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Fastify AsyncLocalStorage Lifecycle Attachment", () => {
    it("should preserve tenantContext across all Fastify lifecycle hooks without becoming undefined", async () => {
      const app = Fastify();

      // Mirror the onRequest hook from app.ts
      app.addHook("onRequest", async (_request, _reply) => {
        tenantContext.enterWith({
          tenantId: undefined,
          userId: undefined,
          telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
        });
      });

      // Simulate preHandler (like tenant.plugin.ts) updating the ALS store
      app.addHook("preHandler", async (request, _reply) => {
        const store = tenantContext.getStore();
        expect(store).toBeDefined();
        if (store) {
          store.tenantId = request.headers["x-tenant-id"] as string;
          store.userId = request.headers["x-user-id"] as string;
        }
      });

      // Route handler accessing store
      app.get("/test-lifecycle", async () => {
        const store = tenantContext.getStore();
        return {
          storeDefined: !!store,
          tenantId: store?.tenantId,
          userId: store?.userId,
        };
      });

      const response = await app.inject({
        method: "GET",
        url: "/test-lifecycle",
        headers: {
          "x-tenant-id": "tenant-corp-123",
          "x-user-id": "user-corp-456",
        },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.storeDefined).toBe(true);
      expect(body.tenantId).toBe("tenant-corp-123");
      expect(body.userId).toBe("user-corp-456");

      await app.close();
    });

    it("should maintain strict isolation across concurrent Fastify requests", async () => {
      const app = Fastify();

      app.addHook("onRequest", async () => {
        tenantContext.enterWith({
          tenantId: undefined,
          userId: undefined,
          telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
        });
      });

      app.addHook("preHandler", async (request) => {
        const store = tenantContext.getStore();
        if (store) {
          store.tenantId = request.headers["x-tenant-id"] as string;
          store.userId = request.headers["x-user-id"] as string;
        }
      });

      app.get("/test-concurrency", async (request) => {
        // Introduce small jitter to test concurrency interleaving
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 15));
        const store = tenantContext.getStore();
        return {
          expectedTenant: request.headers["x-tenant-id"],
          actualTenant: store?.tenantId,
          expectedUser: request.headers["x-user-id"],
          actualUser: store?.userId,
        };
      });

      const concurrentCalls = Array.from({ length: 15 }, (_, i) => {
        const tenantId = `tenant-${i}`;
        const userId = `user-${i}`;
        return app.inject({
          method: "GET",
          url: "/test-concurrency",
          headers: {
            "x-tenant-id": tenantId,
            "x-user-id": userId,
          },
        });
      });

      const responses = await Promise.all(concurrentCalls);

      for (const res of responses) {
        expect(res.statusCode).toBe(200);
        const data = res.json();
        expect(data.actualTenant).toBe(data.expectedTenant);
        expect(data.actualUser).toBe(data.expectedUser);
      }

      await app.close();
    });
  });

  describe("Tenant Middleware Fail-Closed Validation", () => {
    const createParams = (
      model: string,
      operation: string,
      args: Record<string, unknown>,
      context: Partial<MiddlewareContext>,
    ): PrismaMiddlewareParams => ({
      model,
      operation,
      args,
      query: vi.fn().mockResolvedValue([]),
      context: {
        tenantModels: ["Project", "Task", "Document", "TenantMembership"],
        softDeletableModels: ["Project", "Task"],
        basePrisma,
        dbEventEmitter: {} as unknown as MiddlewareContext["dbEventEmitter"],
        dbLogger: console,
        ...context,
      },
      opToRun: operation,
      operationWasRewritten: false,
    });

    it("should throw explicit error when query targets tenantModel in authenticated context without tenantId", async () => {
      const params = createParams(
        "Project",
        "findMany",
        { where: { status: "active" } },
        {
          userId: "user-attacker-123", // Authenticated user
          tenantId: undefined, // Missing tenant context!
        },
      );

      const next = vi.fn();

      await expect(tenantMiddleware(params, next)).rejects.toThrow(
        'Tenant context violation: Query targeting tenant-scoped model "Project" executed in an authenticated context without tenantId.',
      );

      expect(next).not.toHaveBeenCalled();
    });

    it("should throw explicit error for mutations on tenantModel in authenticated context without tenantId", async () => {
      const params = createParams(
        "Task",
        "create",
        { data: { title: "Cross tenant task" } },
        {
          userId: "user-attacker-123",
          tenantId: undefined,
        },
      );

      const next = vi.fn();

      await expect(tenantMiddleware(params, next)).rejects.toThrow(
        'Tenant context violation: Query targeting tenant-scoped model "Task" executed in an authenticated context without tenantId.',
      );

      expect(next).not.toHaveBeenCalled();
    });

    it("should allow query on non-tenant model even if tenantId is missing in authenticated context", async () => {
      const params = createParams(
        "User",
        "findUnique",
        { where: { id: "user-1" } },
        {
          userId: "user-1",
          tenantId: undefined,
        },
      );

      const next = vi.fn().mockResolvedValue({ id: "user-1" });

      const result = await tenantMiddleware(params, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ id: "user-1" });
    });

    it("should allow unauthenticated queries (no userId, no tenantId) on public or internal scripts", async () => {
      const params = createParams(
        "Project",
        "findMany",
        { where: { isPublicDemo: true } },
        {
          userId: undefined,
          tenantId: undefined,
        },
      );

      const next = vi.fn().mockResolvedValue([]);

      await tenantMiddleware(params, next);

      expect(next).toHaveBeenCalledTimes(1);
    });

    it("should allow cross-tenant TenantMembership queries filtering specifically by userId", async () => {
      const params = createParams(
        "TenantMembership",
        "findMany",
        { where: { userId: "user-multi-tenant-1" } },
        {
          userId: "user-multi-tenant-1",
          tenantId: undefined,
        },
      );

      const next = vi.fn().mockResolvedValue([
        { tenantId: "tenant-A", userId: "user-multi-tenant-1" },
        { tenantId: "tenant-B", userId: "user-multi-tenant-1" },
      ]);

      const result = await tenantMiddleware(params, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(result).toHaveLength(2);
    });

    it("should correctly scope queries when tenantId is present", async () => {
      const params = createParams(
        "Project",
        "findMany",
        { where: { status: "active" } },
        {
          userId: "user-123",
          tenantId: "tenant-valid-456",
        },
      );

      const next = vi.fn().mockResolvedValue([]);

      await tenantMiddleware(params, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(params.args.where).toEqual({
        status: "active",
        tenantId: "tenant-valid-456",
      });
    });
  });
});
