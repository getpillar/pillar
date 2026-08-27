import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  generateSequence,
  generateSequenceInt,
} from "@/common/utils/sequence.util.js";
import type { PrismaClient } from "@pillar/database";

describe("Sequence Utility (Auto-Generated Numbers)", () => {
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

  describe("generateSequence", () => {
    it("generates 3-digit padded number with prefix by default", async () => {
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
        },
        create: {
          scopeId: "proj-123",
          entityType: "CHANGE_ORDER",
          seq: 1,
        },
      });
    });

    it("generates number without prefix when prefix is empty", async () => {
      mockDb.autoSequence.upsert.mockResolvedValueOnce({
        id: "seq-2",
        scopeId: "proj-123",
        entityType: "RFI",
        seq: 42,
        deletedAt: null,
      });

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
      mockDb.autoSequence.upsert.mockResolvedValueOnce({
        id: "seq-3",
        scopeId: "proj-123",
        entityType: "BUDGET_TRANSFER",
        seq: 5,
        deletedAt: null,
      });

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
      mockDb.autoSequence.upsert.mockResolvedValueOnce({
        id: "seq-4",
        scopeId: "proj-123",
        entityType: "SAFETY_INCIDENT",
        seq: 1250,
        deletedAt: null,
      });

      const result = await generateSequence(
        mockDb as unknown as PrismaClient,
        "proj-123",
        "SAFETY_INCIDENT",
        "SI",
        3,
      );

      expect(result).toBe("SI-1250");
    });

    it("handles concurrent requests sequentially without collision", async () => {
      let currentSeq = 0;
      mockDb.autoSequence.upsert.mockImplementation(async () => {
        currentSeq += 1;
        return {
          id: `seq-${currentSeq}`,
          scopeId: "proj-concurrent",
          entityType: "PO",
          seq: currentSeq,
          deletedAt: null,
        };
      });

      const promises = Array.from({ length: 5 }, () =>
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
      ]);
      expect(mockDb.autoSequence.upsert).toHaveBeenCalledTimes(5);
    });
  });

  describe("generateSequenceInt", () => {
    it("returns raw numeric integer for payment applications", async () => {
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
      expect(mockDb.autoSequence.upsert).toHaveBeenCalledWith({
        where: {
          scopeId_entityType: {
            scopeId: "proj-123",
            entityType: "PAYMENT_APP",
          },
        },
        update: {
          seq: { increment: 1 },
        },
        create: {
          scopeId: "proj-123",
          entityType: "PAYMENT_APP",
          seq: 1,
        },
      });
    });
  });
});
