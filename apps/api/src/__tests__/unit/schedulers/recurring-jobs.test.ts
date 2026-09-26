import { describe, it, expect, vi, beforeEach } from "vitest";
import { systemQueue } from "@/common/queues.js";
import { registerRecurringJobs, SCHEDULED_JOBS } from "@/common/schedulers.js";

import type { Job } from "bullmq";

describe("Recurring Maintenance Schedulers (PROD-005)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should register cleanup-expired-tokens as a repeatable job daily at 3 AM", async () => {
    const addSpy = vi
      .spyOn(systemQueue, "add")
      .mockResolvedValue({} as unknown as Job);

    await registerRecurringJobs();

    expect(addSpy).toHaveBeenCalledWith(
      SCHEDULED_JOBS.CLEANUP_EXPIRED_TOKENS,
      {},
      expect.objectContaining({
        repeat: { pattern: "0 3 * * *" },
        jobId: "recurring:cleanup-expired-tokens",
        removeOnComplete: true,
        removeOnFail: 10,
      }),
    );

    expect(addSpy).toHaveBeenCalledWith(
      SCHEDULED_JOBS.PRECOMPUTE_ANALYTICS,
      {},
      expect.objectContaining({
        repeat: { pattern: "*/10 * * * *" },
        jobId: "recurring:precompute-analytics",
        removeOnComplete: true,
        removeOnFail: 10,
      }),
    );
  });

  it("should catch and log errors without throwing unhandled exceptions if queue.add fails", async () => {
    vi.spyOn(systemQueue, "add").mockRejectedValue(
      new Error("Redis connection offline"),
    );

    // Should not throw
    await expect(registerRecurringJobs()).resolves.toBeUndefined();
  });
});
