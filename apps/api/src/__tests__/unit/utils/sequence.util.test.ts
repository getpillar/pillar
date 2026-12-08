import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  generateSequence,
  generateSequenceInt,
} from "@/common/utils/sequence.util.js";
import type { PrismaClient } from "@pillar/database";

describe("Sequence Utility (Auto-Generated Numbers - Rank 12)", () => {
  describe("Primary Atomic $queryRaw Engine (PostgreSQL Row-Locking)", () => {
    let mockDb: {
      $queryRaw: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
      mockDb = {
        $queryRaw: vi.fn(),
      };
    });

    it("generates 3-digit padded number with prefix using atomic $queryRaw", async () => {
      mockDb.$queryRaw.mockResolvedValueOnce([{ seq: 1 }]);

      const result = await generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "CHANGE_ORDER",
        "CO",
        3,
      );

      expect(result).toBe("CO-001");
      expect(mockDb.$queryRaw).toHaveBeenCalled();

      const sqlTemplate = (
        mockDb.$queryRaw.mock.calls[0]?.[0] as TemplateStringsArray
      ).join("?");
      expect(sqlTemplate).toContain(
        'ON CONFLICT ("scopeId", "entityType") WHERE "deletedAt" IS NULL',
      );
    });

    it("generates number without prefix when prefix is empty", async () => {
      mockDb.$queryRaw.mockResolvedValueOnce([{ seq: 42 }]);

      const result = await generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "RFI",
        "",
        3,
      );

      expect(result).toBe("042");
    });

    it("supports custom padding count (e.g., 4 digits for budget transfers)", async () => {
      mockDb.$queryRaw.mockResolvedValueOnce([{ seq: 5 }]);

      const result = await generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "BUDGET_TRANSFER",
        "BT",
        4,
      );

      expect(result).toBe("BT-0005");
    });

    it("does not truncate if sequence exceeds padCount digits", async () => {
      mockDb.$queryRaw.mockResolvedValueOnce([{ seq: 1250 }]);

      const result = await generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "SAFETY_INCIDENT",
        "SI",
        3,
      );

      expect(result).toBe("SI-1250");
    });

    it("handles concurrent requests sequentially without collision using $queryRaw", async () => {
      let currentSeq = 0;
      mockDb.$queryRaw.mockImplementation(async () => {
        currentSeq += 1;
        return [{ seq: currentSeq }];
      });

      const promises = Array.from({ length: 10 }, () =>
        generateSequence(
          mockDb as unknown as PrismaClient,
          "proj-concurrent",
          "PO",
          "PO",
          3,
        ),
      );

      const results = await Promise.all(promises);

      expect(results).toEqual([
        "PO-001",
        "PO-002",
        "PO-003",
        "PO-004",
        "PO-005",
        "PO-006",
        "PO-007",
        "PO-008",
        "PO-009",
        "PO-010",
      ]);
      expect(mockDb.$queryRaw).toHaveBeenCalledTimes(10);
    });

    it("generateSequenceInt returns raw numeric integer atomically via $queryRaw", async () => {
      mockDb.$queryRaw.mockResolvedValueOnce([{ seq: 7 }]);

      const result = await generateSequenceInt(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "PAYMENT_APP",
      );

      expect(result).toBe(7);
      expect(typeof result).toBe("number");
      expect(mockDb.$queryRaw).toHaveBeenCalled();
    });

    it("correctly parses BigInt returned by $queryRaw without dropping to fallback", async () => {
      mockDb.$queryRaw.mockResolvedValueOnce([{ seq: BigInt(42) }]);

      const result = await generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "PURCHASE_ORDER",
        "PO",
        3,
      );

      expect(result).toBe("PO-042");
      expect(mockDb.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it("correctly parses numeric string returned by $queryRaw", async () => {
      mockDb.$queryRaw.mockResolvedValueOnce([{ seq: "99" }]);

      const result = await generateSequenceInt(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "PAYMENT_APP",
      );

      expect(result).toBe(99);
      expect(typeof result).toBe("number");
    });

    it("retries on transient PostgreSQL deadlock (40P01) and succeeds on subsequent attempt", async () => {
      const deadlockError = new Error("deadlock detected");
      (deadlockError as unknown as { code: string }).code = "40P01";

      mockDb.$queryRaw
        .mockRejectedValueOnce(deadlockError)
        .mockResolvedValueOnce([{ seq: 15 }]);

      const result = await generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-deadlock",
        "CHANGE_ORDER",
        "CO",
        3,
      );

      expect(result).toBe("CO-015");
      expect(mockDb.$queryRaw).toHaveBeenCalledTimes(2);
    });

    it("retries on transient PostgreSQL serialization failure (40001) and succeeds", async () => {
      const serializationError = new Error("could not serialize access");
      (serializationError as unknown as { code: string }).code = "40001";

      mockDb.$queryRaw
        .mockRejectedValueOnce(serializationError)
        .mockResolvedValueOnce([{ seq: 20 }]);

      const result = await generateSequenceInt(
        mockDb as unknown as PrismaClient,
        "proj-serial",
        "PAYMENT_APP",
      );

      expect(result).toBe(20);
      expect(mockDb.$queryRaw).toHaveBeenCalledTimes(2);
    });

    it("throws when non-transient error occurs", async () => {
      const syntaxError = new Error("syntax error at or near 'INVALID'");
      (syntaxError as unknown as { code: string }).code = "42601";

      mockDb.$queryRaw.mockRejectedValueOnce(syntaxError);

      await expect(
        generateSequence(
          mockDb as unknown as PrismaClient,
          "proj-error",
          "RFI",
          "RFI",
          3,
        ),
      ).rejects.toThrow("syntax error at or near 'INVALID'");
      expect(mockDb.$queryRaw).toHaveBeenCalledTimes(1);
    });
  });

  describe("Fallback autoSequence.upsert Compatibility Path", () => {
    let mockDb: {
      autoSequence: {
        upsert: ReturnType<typeof vi.fn>;
      };
    };

    beforeEach(() => {
      mockDb = {
        autoSequence: {
          upsert: vi.fn(),
        },
      };
    });

    it("falls back to autoSequence.upsert when $queryRaw is unavailable", async () => {
      mockDb.autoSequence.upsert.mockResolvedValueOnce({
        id: "seq-1",
        scopeId: "proj-123",
        entityType: "CHANGE_ORDER",
        seq: 1,
        deletedAt: null,
      });

      const result = await generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "CHANGE_ORDER",
        "CO",
      );

      expect(result).toBe("CO-001");
      expect(mockDb.autoSequence.upsert).toHaveBeenCalledWith({
        where: {
          scopeId_entityType: {
            scopeId: "proj-123",
            entityType: "CHANGE_ORDER",
          },
        },
        update: {
          seq: { increment: 1 },
          deletedAt: null,
        },
        create: {
          scopeId: "proj-123",
          entityType: "CHANGE_ORDER",
          seq: 1,
        },
      });
    });

    it("generateSequenceInt falls back to autoSequence.upsert when $queryRaw is unavailable", async () => {
      mockDb.autoSequence.upsert.mockResolvedValueOnce({
        id: "seq-5",
        scopeId: "proj-123",
        entityType: "PAYMENT_APP",
        seq: 3,
        deletedAt: null,
      });

      const result = await generateSequenceInt(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "PAYMENT_APP",
      );

      expect(result).toBe(3);
      expect(typeof result).toBe("number");
    });

    it("throws error when db client has neither $queryRaw nor autoSequence.upsert", async () => {
      const invalidDb = {};

      await expect(
        generateSequence(
          invalidDb as unknown as PrismaClient,
          "proj-123",
          "UNKNOWN",
        ),
      ).rejects.toThrow(
        "db client has neither $queryRaw nor autoSequence.upsert",
      );
    });
  });
});
