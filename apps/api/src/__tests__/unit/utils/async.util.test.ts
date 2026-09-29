import { describe, it, expect, vi } from "vitest";
import { pLimitMap } from "@/common/utils/async.util.js";

describe("async.util (pLimitMap Bounded Concurrency)", () => {
  it("returns empty array when input array is empty", async () => {
    const fn = vi.fn();
    const result = await pLimitMap([], 4, fn);
    expect(result).toEqual([]);
    expect(fn).not.toHaveBeenCalled();
  });

  it("processes all items and preserves original order", async () => {
    const items = [10, 20, 30, 40, 50];
    const result = await pLimitMap(items, 2, async (item) => {
      return item * 2;
    });

    expect(result).toEqual([20, 40, 60, 80, 100]);
  });

  it("strictly bounds concurrency to specified limit", async () => {
    const items = Array.from({ length: 12 }, (_, i) => i);
    let activeWorkers = 0;
    let maxObservedActive = 0;
    const concurrencyLimit = 3;

    await pLimitMap(items, concurrencyLimit, async (item) => {
      activeWorkers++;
      maxObservedActive = Math.max(maxObservedActive, activeWorkers);

      // Simulate async latency
      await new Promise((resolve) => setTimeout(resolve, 15));

      activeWorkers--;
      return item;
    });

    expect(maxObservedActive).toBeLessThanOrEqual(concurrencyLimit);
    expect(maxObservedActive).toBe(concurrencyLimit);
  });

  it("handles concurrency of 1 as sequential execution", async () => {
    const executionOrder: number[] = [];
    const items = [1, 2, 3, 4];

    await pLimitMap(items, 1, async (item) => {
      executionOrder.push(item);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return item;
    });

    expect(executionOrder).toEqual([1, 2, 3, 4]);
  });

  it("normalizes invalid or negative concurrency values to at least 1", async () => {
    const items = ["a", "b", "c"];
    const result = await pLimitMap(items, 0, async (item) =>
      item.toUpperCase(),
    );
    expect(result).toEqual(["A", "B", "C"]);

    const resultNegative = await pLimitMap(items, -5, async (item) =>
      item.toUpperCase(),
    );
    expect(resultNegative).toEqual(["A", "B", "C"]);
  });

  it("propagates unhandled errors if a worker rejects", async () => {
    const items = [1, 2, 3];
    await expect(
      pLimitMap(items, 2, async (item) => {
        if (item === 2) {
          throw new Error("Task failed");
        }
        return item;
      }),
    ).rejects.toThrow("Task failed");
  });
});
