import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
} from "vitest";
import { FastifyInstance } from "fastify";
import { dbEventEmitter } from "@pillar/database";
import { pillarAIPublisher } from "@/modules/pillar-ai/index.js";
import { systemQueue } from "@/common/queues.js";

vi.mock("@pillar/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/config")>();
  return {
    ...actual,
    pillarAIConfig: {
      ...actual.pillarAIConfig,
      enabled: true,
    },
  };
});

import { buildApp } from "@/app.js";

describe("dbEventEmitter Cache Invalidation & Event Logging (PROD-019)", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should log structured errors at ERROR level when cache invalidation fails for model list", async () => {
    const errorSpy = vi.spyOn(app.log, "error");
    const testError = new Error("Redis cluster disconnected");

    vi.spyOn(app.cache, "invalidateByTenantAndPattern").mockRejectedValue(
      testError,
    );

    dbEventEmitter.emit("mutation", {
      model: "Project",
      operation: "UPDATE",
      tenantId: "tenant-prod-019",
      userId: "user-123",
      newData: { name: "Hardened Hospital Wing" },
    });

    // Allow event queue microtasks to settle
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: testError,
        tenantId: "tenant-prod-019",
        model: "Project",
        operation: "UPDATE",
        pattern: "*project*:tenant-prod-019:list:*",
      }),
      "[Cache] Error invalidating model cache",
    );

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: testError,
        tenantId: "tenant-prod-019",
        model: "Project",
        operation: "UPDATE",
        pattern: "*analytics*:tenant-prod-019:*",
      }),
      "[Cache] Error invalidating analytics cache",
    );

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: testError,
        tenantId: "tenant-prod-019",
        model: "Project",
        operation: "UPDATE",
        pattern: "*:tenant-prod-019:*dashboard*",
      }),
      "[Cache] Error invalidating dashboard cache",
    );
  });

  it("should log structured errors at ERROR level when PillarAI domain event publishing fails", async () => {
    const errorSpy = vi.spyOn(app.log, "error");
    const aiError = new Error("PillarAI pipeline timeout");

    vi.spyOn(pillarAIPublisher, "classifyAndPublish").mockRejectedValue(
      aiError,
    );

    dbEventEmitter.emit("mutation", {
      model: "SafetyIncident",
      operation: "CREATE",
      tenantId: "tenant-ai-fail",
      userId: "safety-officer-1",
      newData: { severity: "HIGH" },
    });

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: aiError,
        tenantId: "tenant-ai-fail",
        userId: "safety-officer-1",
        model: "SafetyIncident",
        operation: "CREATE",
      }),
      "[PillarAI] Error publishing domain event",
    );
  });

  it("should log structured errors at ERROR level when audit log queueing fails", async () => {
    const errorSpy = vi.spyOn(app.log, "error");
    const queueError = new Error("BullMQ Redis connection refused");

    vi.spyOn(systemQueue, "add").mockRejectedValue(queueError);

    const auditPayload = {
      tenantId: "tenant-audit-fail",
      userId: "user-audit-1",
      action: "CHANGE_ORDER_APPROVE",
      entity: "ChangeOrder",
      entityId: "co-100",
    };

    dbEventEmitter.emit("audit:log", auditPayload);

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: queueError,
        payload: auditPayload,
      }),
      "[Audit] Failed to queue audit log",
    );
  });

  it("should clean up event listeners when app is closed to prevent listener leaks", async () => {
    const testApp = await buildApp();
    await testApp.ready();

    const errorSpy = vi.spyOn(testApp.log, "error");
    const testError = new Error("Post-close failure");
    vi.spyOn(testApp.cache, "invalidateByTenantAndPattern").mockRejectedValue(
      testError,
    );

    // Close testApp
    await testApp.close();

    // Emit mutation after close
    dbEventEmitter.emit("mutation", {
      model: "Project",
      operation: "DELETE",
      tenantId: "tenant-closed",
    });

    await new Promise((resolve) => setTimeout(resolve, 50));

    // Handler should have been detached and not invoked
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
