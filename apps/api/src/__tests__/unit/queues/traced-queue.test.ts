import { describe, it, expect, vi, beforeEach } from "vitest";
import { parseTraceparent, traceContext } from "@pillar/config";

const { baseAddSpy, baseAddBulkSpy } = vi.hoisted(() => ({
  baseAddSpy: vi.fn().mockResolvedValue({ id: "job-1" }),
  baseAddBulkSpy: vi.fn().mockResolvedValue([{ id: "job-bulk-1" }]),
}));

vi.mock("bullmq", () => {
  class FakeBullMQQueue {
    name: string;
    opts: unknown;
    constructor(name: string, opts: unknown) {
      this.name = name;
      this.opts = opts;
    }
    add(name: string, data: unknown, opts?: unknown) {
      return baseAddSpy(name, data, opts);
    }
    addBulk(jobs: Array<{ name: string; data: unknown; opts?: unknown }>) {
      return baseAddBulkSpy(jobs);
    }
    close() {
      return Promise.resolve();
    }
  }
  return { Queue: FakeBullMQQueue };
});

vi.mock("@/common/redis.js", () => ({
  createRedisConnection: vi.fn().mockReturnValue({
    disconnect: vi.fn(),
    on: vi.fn(),
  }),
}));

import {
  TracedQueue,
  notificationsQueue,
  reportsQueue,
} from "@/common/queues.js";

describe("OBS-01: TracedQueue Production Trace Propagation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("preserves Queue prototype inheritance and passes job payloads unchanged outside traceContext", async () => {
    expect(reportsQueue).toBeInstanceOf(TracedQueue);
    const payload = { tenantId: "t-1", documentId: "doc-1" };

    await reportsQueue.add("generate-pdf", payload, { removeOnComplete: true });

    expect(baseAddSpy).toHaveBeenCalledTimes(1);
    const [name, sentData, opts] = baseAddSpy.mock.calls[0]!;
    expect(name).toBe("generate-pdf");
    expect(sentData).toBe(payload);
    expect(opts).toEqual({ removeOnComplete: true });
  });

  it("injects W3C _trace metadata on add() and addBulk() when traceContext is active", async () => {
    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const spanId = "00f067aa0ba902b7";

    await traceContext.run(
      { traceId, spanId, reqId: "req-queue-99", sampled: true },
      async () => {
        await notificationsQueue.add("send-email", {
          tenantId: "t-1",
          to: "user@example.com",
        });

        await notificationsQueue.addBulk([
          { name: "send-email", data: { tenantId: "t-1", idx: 1 } },
          { name: "send-email", data: { tenantId: "t-1", idx: 2 } },
        ]);
      },
    );

    expect(baseAddSpy).toHaveBeenCalledTimes(1);
    const [, singleData] = baseAddSpy.mock.calls[0]!;
    expect(singleData._trace).toBeDefined();
    expect(singleData._trace.reqId).toBe("req-queue-99");
    expect(parseTraceparent(singleData._trace.traceparent)).toEqual({
      traceId,
      parentSpanId: spanId,
      sampled: true,
    });

    expect(baseAddBulkSpy).toHaveBeenCalledTimes(1);
    const [bulkJobs] = baseAddBulkSpy.mock.calls[0]!;
    expect(bulkJobs).toHaveLength(2);
    for (const job of bulkJobs) {
      expect(job.data._trace.reqId).toBe("req-queue-99");
      expect(parseTraceparent(job.data._trace.traceparent)?.traceId).toBe(
        traceId,
      );
    }
  });
});
