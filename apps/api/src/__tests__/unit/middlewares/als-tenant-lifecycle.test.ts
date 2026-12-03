import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import Fastify from "fastify";
import {
  tenantContext,
  tenantMiddleware,
  basePrisma,
  type PrismaMiddlewareParams,
  type MiddlewareContext,
} from "@pillar/database";
import { buildApp } from "@/app.js";

describe("Fastify AsyncLocalStorage Lifecycle & Tenant Middleware Fail-Closed (Task 2.2 / SEC-02)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Fastify AsyncLocalStorage Lifecycle Attachment (Scoped run())", () => {
    it("should bind tenantContext in buildApp() via scoped tenantContext.run() and never use enterWith() in app.ts", async () => {
      const appSource = fs.readFileSync(
        path.resolve(process.cwd(), "src/app.ts"),
        "utf-8",
      );
      expect(appSource).toContain("tenantContext.run(");
      expect(appSource).not.toContain("tenantContext.enterWith(");

      const runSpy = vi.spyOn(tenantContext, "run");

      const app = await buildApp();
      await app.ready();

      try {
        const response = await app.inject({
          method: "GET",
          url: "/health/live",
        });

        expect(response.statusCode).toBe(200);
        expect(runSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            tenantId: undefined,
            userId: undefined,
            telemetry: {
              queryCount: 0,
              slowQueries: 0,
              querySignatures: {},
            },
          }),
          expect.any(Function),
        );
        expect(tenantContext.getStore()).toBeUndefined();

        // Also verify buildApp() never clobbers an outer AsyncLocalStorage context
        await tenantContext.run(
          { tenantId: "outer-app-sentinel", userId: "outer-user" },
          async () => {
            const nestedRes = await app.inject({
              method: "GET",
              url: "/health/live",
            });
            expect(nestedRes.statusCode).toBe(200);
            expect(tenantContext.getStore()?.tenantId).toBe(
              "outer-app-sentinel",
            );
          },
        );
      } finally {
        await app.close();
        runSpy.mockRestore();
      }
    });

    it("should preserve tenantContext across all Fastify lifecycle hooks without leaking outside the request", async () => {
      const app = Fastify();
      let onResponseTenant: string | undefined;
      let onResponseQueryCount: number | undefined;

      // Mirror the callback-based onRequest hook from app.ts
      app.addHook("onRequest", (_request, _reply, done) => {
        tenantContext.run(
          {
            tenantId: undefined,
            userId: undefined,
            telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
          },
          done,
        );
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

      app.addHook("onResponse", (_request, _reply, done) => {
        const store = tenantContext.getStore();
        onResponseTenant = store?.tenantId;
        onResponseQueryCount = store?.telemetry?.queryCount;
        done();
      });

      // Route handler accessing store
      app.get("/test-lifecycle", async () => {
        const store = tenantContext.getStore();
        if (store?.telemetry) {
          store.telemetry.queryCount = 3;
        }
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
      expect(onResponseTenant).toBe("tenant-corp-123");
      expect(onResponseQueryCount).toBe(3);
      expect(tenantContext.getStore()).toBeUndefined();

      await app.close();
    });

    it("should maintain strict isolation across concurrent interleaved GET, POST, and error requests", async () => {
      const app = Fastify();
      const onResponseRecords: Array<{
        expectedTenant: string | undefined;
        actualTenant: string | undefined;
        queryCount: number | undefined;
      }> = [];

      app.addHook("onRequest", (_request, _reply, done) => {
        tenantContext.run(
          {
            tenantId: undefined,
            userId: undefined,
            telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
          },
          done,
        );
      });

      app.addHook("preHandler", async (request) => {
        const store = tenantContext.getStore();
        if (store) {
          store.tenantId = request.headers["x-tenant-id"] as string;
          store.userId = request.headers["x-user-id"] as string;
        }
      });

      app.addHook("onResponse", (request, _reply, done) => {
        const store = tenantContext.getStore();
        onResponseRecords.push({
          expectedTenant: request.headers["x-tenant-id"] as string,
          actualTenant: store?.tenantId,
          queryCount: store?.telemetry?.queryCount,
        });
        done();
      });

      app.get("/test-concurrency", async (request) => {
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 15));
        const store = tenantContext.getStore();
        if (store?.telemetry) {
          store.telemetry.queryCount = Number(request.headers["x-req-idx"]);
        }
        return {
          expectedTenant: request.headers["x-tenant-id"],
          actualTenant: store?.tenantId,
          expectedUser: request.headers["x-user-id"],
          actualUser: store?.userId,
        };
      });

      app.post("/test-concurrency-post", async (request) => {
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 15));
        const store = tenantContext.getStore();
        if (store?.telemetry) {
          store.telemetry.queryCount = Number(request.headers["x-req-idx"]);
        }
        return {
          expectedTenant: request.headers["x-tenant-id"],
          actualTenant: store?.tenantId,
          expectedUser: request.headers["x-user-id"],
          actualUser: store?.userId,
          body: request.body,
        };
      });

      app.get("/test-error", async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        throw new Error("Simulated handler failure");
      });

      const concurrentCalls = Array.from({ length: 30 }, (_, i) => {
        const tenantId = `tenant-${i}`;
        const userId = `user-${i}`;
        if (i % 5 === 0) {
          return app.inject({
            method: "GET",
            url: "/test-error",
            headers: {
              "x-tenant-id": tenantId,
              "x-user-id": userId,
              "x-req-idx": String(i),
            },
          });
        }
        if (i % 2 === 0) {
          return app.inject({
            method: "POST",
            url: "/test-concurrency-post",
            payload: { idx: i },
            headers: {
              "x-tenant-id": tenantId,
              "x-user-id": userId,
              "x-req-idx": String(i),
            },
          });
        }
        return app.inject({
          method: "GET",
          url: "/test-concurrency",
          headers: {
            "x-tenant-id": tenantId,
            "x-user-id": userId,
            "x-req-idx": String(i),
          },
        });
      });

      const responses = await Promise.all(concurrentCalls);

      responses.forEach((res, i) => {
        if (i % 5 === 0) {
          expect(res.statusCode).toBe(500);
          return;
        }
        expect(res.statusCode).toBe(200);
        const data = res.json();
        expect(data.actualTenant).toBe(data.expectedTenant);
        expect(data.actualUser).toBe(data.expectedUser);
      });

      expect(onResponseRecords).toHaveLength(30);
      for (const rec of onResponseRecords) {
        expect(rec.actualTenant).toBe(rec.expectedTenant);
      }

      // Context must never leak outside request boundaries
      expect(tenantContext.getStore()).toBeUndefined();

      await app.close();
    });

    it("should not overwrite or clobber an outer AsyncLocalStorage context", async () => {
      const app = Fastify();

      app.addHook("onRequest", (_request, _reply, done) => {
        tenantContext.run(
          {
            tenantId: undefined,
            userId: undefined,
            telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
          },
          done,
        );
      });

      app.addHook("preHandler", async (request) => {
        const store = tenantContext.getStore();
        if (store) {
          store.tenantId = request.headers["x-tenant-id"] as string;
        }
      });

      app.get("/nested-check", async () => ({
        tenantId: tenantContext.getStore()?.tenantId,
      }));

      await tenantContext.run(
        { tenantId: "outer-sentinel", userId: "outer-user" },
        async () => {
          const res = await app.inject({
            method: "GET",
            url: "/nested-check",
            headers: { "x-tenant-id": "inner-request-tenant" },
          });

          expect(res.statusCode).toBe(200);
          expect(res.json().tenantId).toBe("inner-request-tenant");
          // Outer context must remain completely intact after inner request completes
          expect(tenantContext.getStore()?.tenantId).toBe("outer-sentinel");
          expect(tenantContext.getStore()?.userId).toBe("outer-user");
        },
      );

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

    it("should allow TenantMembership composite tenantId_userId read lookup for the authenticated userId and reject cross-user lookups", async () => {
      const selfLookup = createParams(
        "TenantMembership",
        "findUnique",
        {
          where: {
            tenantId_userId: {
              tenantId: "tenant-A",
              userId: "user-self-1",
            },
          },
        },
        {
          userId: "user-self-1",
          tenantId: undefined,
        },
      );

      const nextSelf = vi
        .fn()
        .mockResolvedValue({ tenantId: "tenant-A", userId: "user-self-1" });
      await expect(tenantMiddleware(selfLookup, nextSelf)).resolves.toEqual({
        tenantId: "tenant-A",
        userId: "user-self-1",
      });
      expect(nextSelf).toHaveBeenCalledTimes(1);

      const spoofedLookup = createParams(
        "TenantMembership",
        "findUnique",
        {
          where: {
            tenantId_userId: {
              tenantId: "tenant-A",
              userId: "other-user-2",
            },
          },
        },
        {
          userId: "user-self-1",
          tenantId: undefined,
        },
      );

      const nextSpoofed = vi.fn();
      await expect(
        tenantMiddleware(spoofedLookup, nextSpoofed),
      ).rejects.toThrow(/Tenant context violation/);
      expect(nextSpoofed).not.toHaveBeenCalled();

      const unTenantedMutation = createParams(
        "TenantMembership",
        "update",
        {
          where: {
            tenantId_userId: {
              tenantId: "tenant-A",
              userId: "user-self-1",
            },
          },
          data: { role: "owner" },
        },
        {
          userId: "user-self-1",
          tenantId: undefined,
        },
      );

      const nextMutation = vi.fn();
      await expect(
        tenantMiddleware(unTenantedMutation, nextMutation),
      ).rejects.toThrow(/Tenant context violation/);
      expect(nextMutation).not.toHaveBeenCalled();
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
