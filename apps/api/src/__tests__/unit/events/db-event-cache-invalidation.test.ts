import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
} from "vitest";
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

import {
  buildApp,
  isAnalyticsRelevantModel,
  isDashboardRelevantModel,
} from "@/app.js";

describe("dbEventEmitter Cache Invalidation & Event Logging (PROD-019)", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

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

  it("should skip BullMQ enqueueing when audit:log was already persisted synchronously in transaction", async () => {
    const addSpy = vi.spyOn(systemQueue, "add").mockResolvedValue({} as never);
    addSpy.mockClear();

    dbEventEmitter.emit("audit:log", {
      tenantId: "tenant-sync-audit",
      userId: "user-1",
      action: "update",
      model: "Expense",
      recordId: "exp-1",
      persistedSync: true,
    });

    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(addSpy).not.toHaveBeenCalled();

    // Non-sync fallback still enqueues to BullMQ
    dbEventEmitter.emit("audit:log", {
      tenantId: "tenant-fallback-audit",
      userId: "user-1",
      action: "create",
      model: "Project",
      recordId: "proj-1",
    });

    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(addSpy).toHaveBeenCalledWith(
      "write-audit-log",
      expect.objectContaining({ tenantId: "tenant-fallback-audit" }),
      expect.any(Object),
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

  describe("Model-Aware Cache Invalidation", () => {
    it("should correctly classify models relevant to analytics and dashboards", () => {
      // Analytics-relevant models
      expect(isAnalyticsRelevantModel("Project")).toBe(true);
      expect(isAnalyticsRelevantModel("Task")).toBe(true);
      expect(isAnalyticsRelevantModel("BudgetItem")).toBe(true);
      expect(isAnalyticsRelevantModel("Expense")).toBe(true);
      expect(isAnalyticsRelevantModel("ChangeOrder")).toBe(true);
      expect(isAnalyticsRelevantModel("SafetyIncident")).toBe(true);
      expect(isAnalyticsRelevantModel("RFI")).toBe(true);
      expect(isAnalyticsRelevantModel("Equipment")).toBe(true);

      // Non-analytics / non-dashboard models
      expect(isAnalyticsRelevantModel("Document")).toBe(false);
      expect(isAnalyticsRelevantModel("Photo")).toBe(false);
      expect(isAnalyticsRelevantModel("Notification")).toBe(false);
      expect(isAnalyticsRelevantModel("Comment")).toBe(false);
      expect(isAnalyticsRelevantModel("Permit")).toBe(false);
      expect(isAnalyticsRelevantModel("User")).toBe(false);
      expect(isAnalyticsRelevantModel("DailyReport")).toBe(false);

      expect(isDashboardRelevantModel("Project")).toBe(true);
      expect(isDashboardRelevantModel("Task")).toBe(true);
      expect(isDashboardRelevantModel("Document")).toBe(false);
      expect(isDashboardRelevantModel("Notification")).toBe(false);
    });

    it("should NOT invalidate analytics or dashboard caches when a non-relevant model is mutated", async () => {
      const invalidateSpy = vi
        .spyOn(app.cache, "invalidateByTenantAndPattern")
        .mockResolvedValue(undefined);

      dbEventEmitter.emit("mutation", {
        model: "Document",
        operation: "CREATE",
        tenantId: "tenant-app2-doc",
        userId: "user-1",
        newData: { id: "doc-1", title: "Site Plan PDF" },
      });

      await new Promise((resolve) => setTimeout(resolve, 50));

      // Should invalidate the model list cache
      expect(invalidateSpy).toHaveBeenCalledWith(
        "tenant-app2-doc",
        "*document*:tenant-app2-doc:list:*",
      );

      // Should NOT invalidate analytics or dashboard caches
      expect(invalidateSpy).not.toHaveBeenCalledWith(
        "tenant-app2-doc",
        "*analytics*:tenant-app2-doc:*",
      );
      expect(invalidateSpy).not.toHaveBeenCalledWith(
        "tenant-app2-doc",
        "*:tenant-app2-doc:*dashboard*",
      );

      // Exactly 1 invalidation call instead of 3
      expect(invalidateSpy).toHaveBeenCalledTimes(1);
    });

    it("should invalidate analytics and dashboard caches when an analytics-relevant model is mutated", async () => {
      const invalidateSpy = vi
        .spyOn(app.cache, "invalidateByTenantAndPattern")
        .mockResolvedValue(undefined);

      dbEventEmitter.emit("mutation", {
        model: "Task",
        operation: "UPDATE",
        tenantId: "tenant-app2-task",
        userId: "user-2",
        newData: { id: "task-1", progressPercent: 75 },
      });

      await new Promise((resolve) => setTimeout(resolve, 50));

      // Should invalidate model list
      expect(invalidateSpy).toHaveBeenCalledWith(
        "tenant-app2-task",
        "*task*:tenant-app2-task:list:*",
      );

      // Should invalidate analytics
      expect(invalidateSpy).toHaveBeenCalledWith(
        "tenant-app2-task",
        "*analytics*:tenant-app2-task:*",
      );

      // Should invalidate dashboard
      expect(invalidateSpy).toHaveBeenCalledWith(
        "tenant-app2-task",
        "*:tenant-app2-task:*dashboard*",
      );

      // 3 invalidation calls for relevant models
      expect(invalidateSpy).toHaveBeenCalledTimes(3);
    });
  });
});
