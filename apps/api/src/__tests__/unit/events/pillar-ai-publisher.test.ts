import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";
import { redis } from "@/common/redis.js";
import {
  classifyAndPublish,
  clearRecentEventsForTesting,
} from "@/modules/pillar-ai/services/pillar-ai-publisher.service.js";

vi.mock("@/common/redis.js", () => {
  return {
    redis: {
      status: "close",
      set: vi.fn(),
      on: vi.fn(),
    },
    createRedisConnection: vi.fn(),
  };
});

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

describe("PillarAI Publisher Service & Deduplication (AI-1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearRecentEventsForTesting();
    redis.status = "close";

    // Default mock for outbox creation
    vi.spyOn(prisma.domainEventOutbox, "create").mockResolvedValue({
      id: "outbox-1",
      eventId: "evt_123",
      eventType: "TASK_DELAYED",
      tenantId: "tenant-test",
      projectId: "proj-1",
      payload: {},
      status: "pending",
      retryCount: 0,
      error: null,
      createdAt: new Date(),
      processedAt: null,
    });

    // Default mock for queue add
    vi.spyOn(pillarAIQueue, "add").mockResolvedValue({
      id: "job-1",
    } as unknown as ReturnType<typeof pillarAIQueue.add> extends Promise<
      infer U
    >
      ? U
      : never);
  });

  it("publishes classified domain events with deterministic jobId and outbox record", async () => {
    const outboxSpy = vi.spyOn(prisma.domainEventOutbox, "create");
    const queueSpy = vi.spyOn(pillarAIQueue, "add");

    await classifyAndPublish(
      "Task",
      "update",
      { id: "task-100", projectId: "proj-1", status: "delayed" },
      "tenant-test",
      "user-1",
    );

    expect(outboxSpy).toHaveBeenCalledTimes(1);
    expect(outboxSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: "TASK_DELAYED",
          tenantId: "tenant-test",
          projectId: "proj-1",
          status: "pending",
        }),
      }),
    );

    expect(queueSpy).toHaveBeenCalledTimes(1);
    expect(queueSpy).toHaveBeenCalledWith(
      "run-ai-analysis",
      expect.objectContaining({
        tenantId: "tenant-test",
        projectId: "proj-1",
        eventType: "TASK_DELAYED",
        userId: "user-1",
      }),
      expect.objectContaining({
        jobId: expect.stringMatching(/^evt_/),
        attempts: 3,
        removeOnComplete: true,
        removeOnFail: { count: 100 },
      }),
    );
  });

  it("deduplicates rapid duplicate mutations on the same entity within the sliding window (AI-1)", async () => {
    const outboxSpy = vi.spyOn(prisma.domainEventOutbox, "create");
    const queueSpy = vi.spyOn(pillarAIQueue, "add");

    // First call
    await classifyAndPublish(
      "Task",
      "update",
      { id: "task-burst", projectId: "proj-1", status: "delayed" },
      "tenant-burst",
      "user-1",
    );

    // Second rapid call within 5s window
    await classifyAndPublish(
      "Task",
      "update",
      { id: "task-burst", projectId: "proj-1", status: "delayed" },
      "tenant-burst",
      "user-1",
    );

    // Outbox and queue should have only been invoked once
    expect(outboxSpy).toHaveBeenCalledTimes(1);
    expect(queueSpy).toHaveBeenCalledTimes(1);
  });

  it("supports distributed Redis SETNX deduplication across cluster nodes (AI-1)", async () => {
    const outboxSpy = vi.spyOn(prisma.domainEventOutbox, "create");
    const queueSpy = vi.spyOn(pillarAIQueue, "add");

    // Mock Redis as connected and returning null (lock already held by another cluster instance)
    redis.status = "ready";
    vi.mocked(redis.set).mockResolvedValue(null as unknown as string);

    await classifyAndPublish(
      "Task",
      "update",
      { id: "task-redis-cluster", projectId: "proj-1", status: "delayed" },
      "tenant-redis",
      "user-1",
    );

    expect(redis.set).toHaveBeenCalledWith(
      expect.stringContaining(
        "dedup:ai:event:tenant-redis:proj-1:TASK_DELAYED:task-redis-cluster",
      ),
      "1",
      "EX",
      5,
      "NX",
    );
    // Because Redis returned null (another node has lock), this instance skips publishing
    expect(outboxSpy).not.toHaveBeenCalled();
    expect(queueSpy).not.toHaveBeenCalled();
  });

  it("does not rely on local recentEvents cache when distributed Redis SETNX succeeds", async () => {
    const outboxSpy = vi.spyOn(prisma.domainEventOutbox, "create");

    redis.status = "ready";
    vi.mocked(redis.set).mockResolvedValue("OK");

    // First call acquires Redis SETNX lock
    await classifyAndPublish(
      "Task",
      "update",
      { id: "task-dist-1", projectId: "proj-1", status: "delayed" },
      "tenant-redis",
      "user-1",
    );
    expect(outboxSpy).toHaveBeenCalledTimes(1);

    // Second call simulates Redis TTL expired (Redis returns "OK" again) -> must NOT be blocked by local Map
    await classifyAndPublish(
      "Task",
      "update",
      { id: "task-dist-1", projectId: "proj-1", status: "delayed" },
      "tenant-redis",
      "user-1",
    );
    expect(outboxSpy).toHaveBeenCalledTimes(2);
  });

  it("correctly uses oldData to detect due date extension mutations", async () => {
    const outboxSpy = vi.spyOn(prisma.domainEventOutbox, "create");
    const queueSpy = vi.spyOn(pillarAIQueue, "add");

    const oldData = {
      id: "task-date-extend",
      projectId: "proj-1",
      status: "in_progress",
      dueDate: "2026-03-01T00:00:00.000Z",
    };
    const newData = {
      id: "task-date-extend",
      projectId: "proj-1",
      status: "in_progress",
      dueDate: "2026-03-15T00:00:00.000Z", // Pushed out by 14 days
    };

    await classifyAndPublish(
      "Task",
      "update",
      newData,
      "tenant-test",
      "user-1",
      oldData,
    );

    expect(outboxSpy).toHaveBeenCalledTimes(1);
    expect(outboxSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: "TASK_DELAYED",
        }),
      }),
    );
    expect(queueSpy).toHaveBeenCalledTimes(1);
  });

  it("skips publishing when mutation does not produce a classified domain event", async () => {
    const outboxSpy = vi.spyOn(prisma.domainEventOutbox, "create");
    const queueSpy = vi.spyOn(pillarAIQueue, "add");

    // Standard task title update with no status or schedule impact
    await classifyAndPublish(
      "Task",
      "update",
      {
        id: "task-unclassified",
        projectId: "proj-1",
        title: "Updated Title Only",
      },
      "tenant-test",
      "user-1",
    );

    expect(outboxSpy).not.toHaveBeenCalled();
    expect(queueSpy).not.toHaveBeenCalled();
  });
});
