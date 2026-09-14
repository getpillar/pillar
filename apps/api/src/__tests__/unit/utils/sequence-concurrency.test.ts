import { describe, it, expect, vi } from "vitest";
import {
  generateSequence,
  generateSequenceInt,
} from "@/common/utils/sequence.util.js";
import type { PrismaClient } from "@pillar/database";

describe("Sequence Concurrency & Anti-Collision Suite (Rank 12)", () => {
  it("generates unique sequential numbers under simulated high concurrency for the same scope and entity", async () => {
    // In-memory simulation of PostgreSQL atomic row lock on (scopeId, entityType)
    const store = new Map<string, number>();

    const mockDb = {
      $queryRaw: vi.fn(async (_query: unknown, ...values: unknown[]) => {
        // Parameter extraction: values[1] = scopeId, values[2] = entityType
        const scopeId = String(values[1]);
        const entityType = String(values[2]);
        const key = `${scopeId}:${entityType}`;

        // Simulate asynchronous IO delay
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 5));

        const current = store.get(key) || 0;
        const next = current + 1;
        store.set(key, next);

        return [{ seq: next }];
      }),
    };

    // Fire 25 concurrent requests simultaneously
    const concurrentRequests = Array.from({ length: 25 }, () =>
      generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-race-condition-test",
        "CHANGE_ORDER",
        "CO",
        3,
      ),
    );

    const generatedNumbers = await Promise.all(concurrentRequests);

    // Verify all 25 numbers are unique
    const uniqueNumbers = new Set(generatedNumbers);
    expect(uniqueNumbers.size).toBe(25);

    // Verify format and sequential correctness
    for (let i = 1; i <= 25; i++) {
      const expected = `CO-${i.toString().padStart(3, "0")}`;
      expect(uniqueNumbers.has(expected)).toBe(true);
    }
  });

  it("isolates sequences across different entities and scopes simultaneously", async () => {
    const store = new Map<string, number>();

    const mockDb = {
      $queryRaw: vi.fn(async (_query: unknown, ...values: unknown[]) => {
        const scopeId = String(values[1]);
        const entityType = String(values[2]);
        const key = `${scopeId}:${entityType}`;

        await new Promise((resolve) => setTimeout(resolve, Math.random() * 5));

        const current = store.get(key) || 0;
        const next = current + 1;
        store.set(key, next);

        return [{ seq: next }];
      }),
    };

    // Interleave calls for CO, RFI, PO, and PAYMENT_APP
    const calls = [
      generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-1",
        "CO",
        "CO",
        3,
      ),
      generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-1",
        "RFI",
        "RFI",
        3,
      ),
      generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-1",
        "PO",
        "PO",
        3,
      ),
      generateSequenceInt(
        mockDb as unknown as PrismaClient,
        "proj-1",
        "PAYMENT_APP",
      ),
      generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-2",
        "CO",
        "CO",
        3,
      ),
      generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-1",
        "CO",
        "CO",
        3,
      ),
      generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-1",
        "RFI",
        "RFI",
        3,
      ),
      generateSequenceInt(
        mockDb as unknown as PrismaClient,
        "proj-1",
        "PAYMENT_APP",
      ),
    ];

    const results = await Promise.all(calls);

    // Single calls
    expect(results[2]).toBe("PO-001");
    expect(results[4]).toBe("CO-001"); // proj-2 CO is isolated from proj-1

    // Concurrent pairs for the same scope/entity must allocate 1 and 2 without duplicate
    expect(new Set([results[0], results[5]])).toEqual(
      new Set(["CO-001", "CO-002"]),
    );
    expect(new Set([results[1], results[6]])).toEqual(
      new Set(["RFI-001", "RFI-002"]),
    );
    expect(new Set([results[3], results[7]])).toEqual(new Set([1, 2]));
  });

  it("handles high-volume burst of 50 concurrent requests with zero duplicate sequence numbers", async () => {
    const store = new Map<string, number>();

    const mockDb = {
      $queryRaw: vi.fn(async (_query: unknown, ...values: unknown[]) => {
        const scopeId = String(values[1]);
        const entityType = String(values[2]);
        const key = `${scopeId}:${entityType}`;

        await new Promise((resolve) => setTimeout(resolve, Math.random() * 2));

        const current = store.get(key) || 0;
        const next = current + 1;
        store.set(key, next);

        return [{ seq: next }];
      }),
    };

    const requests = Array.from({ length: 50 }, () =>
      generateSequenceInt(
        mockDb as unknown as PrismaClient,
        "proj-burst-test",
        "PAYMENT_APP",
      ),
    );

    const results = await Promise.all(requests);
    expect(results).toHaveLength(50);

    const uniqueSet = new Set(results);
    expect(uniqueSet.size).toBe(50);

    // Verify all sequence numbers from 1 to 50 are allocated exactly once
    for (let i = 1; i <= 50; i++) {
      expect(uniqueSet.has(i)).toBe(true);
    }
  });

  it("handles fallback autoSequence.upsert concurrency without collision", async () => {
    const store = new Map<string, number>();

    const mockDb = {
      autoSequence: {
        upsert: vi.fn(
          async ({
            where,
          }: {
            where: {
              scopeId_entityType: { scopeId: string; entityType: string };
            };
          }) => {
            const key = `${where.scopeId_entityType.scopeId}:${where.scopeId_entityType.entityType}`;

            await new Promise((resolve) =>
              setTimeout(resolve, Math.random() * 2),
            );

            const current = store.get(key) || 0;
            const next = current + 1;
            store.set(key, next);

            return {
              id: `seq-${next}`,
              scopeId: where.scopeId_entityType.scopeId,
              entityType: where.scopeId_entityType.entityType,
              seq: next,
              deletedAt: null,
            };
          },
        ),
      },
    };

    const requests = Array.from({ length: 25 }, () =>
      generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-fallback-concurrency",
        "SUBMITTAL",
        "SUB",
        3,
      ),
    );

    const results = await Promise.all(requests);
    expect(results).toHaveLength(25);

    const uniqueResults = new Set(results);
    expect(uniqueResults.size).toBe(25);

    for (let i = 1; i <= 25; i++) {
      expect(uniqueResults.has(`SUB-${i.toString().padStart(3, "0")}`)).toBe(
        true,
      );
    }
  });
});
