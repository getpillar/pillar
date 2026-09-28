import { describe, it, expect, vi } from "vitest";
import type { QueueOptions } from "bullmq";

const capturedQueueConfigs = new Map<string, QueueOptions>();

vi.mock("bullmq", () => {
  return {
    Queue: vi.fn(function (name: string, options: QueueOptions) {
      capturedQueueConfigs.set(name, options);
      return {
        name,
        opts: options,
      };
    }),
  };
});

vi.mock("../common/redis.js", () => ({
  createRedisConnection: vi.fn().mockReturnValue({}),
}));

describe("STG-2: PillarAI Queue Retention Policy", () => {
  it("should configure DEFAULT_JOB_OPTIONS with removeOnFail: { count: 100 } and removeOnComplete: { count: 500 }", async () => {
    const { DEFAULT_JOB_OPTIONS } = await import("../common/queues.js");

    expect(DEFAULT_JOB_OPTIONS).toBeDefined();
    expect(DEFAULT_JOB_OPTIONS.removeOnFail).toEqual({
      count: 100,
      age: 7 * 24 * 3600,
    });
    expect(DEFAULT_JOB_OPTIONS.removeOnComplete).toEqual({
      count: 500,
      age: 24 * 3600,
    });
  });

  it("should initialize notificationsQueue with defaultJobOptions", async () => {
    const { notificationsQueue } = await import("../common/queues.js");

    expect(notificationsQueue).toBeDefined();
    const config = capturedQueueConfigs.get("notifications");
    expect(config).toBeDefined();
    expect(config?.defaultJobOptions?.removeOnFail).toEqual({
      count: 100,
      age: 7 * 24 * 3600,
    });
  });
});
