import { describe, it, expect, vi, beforeEach } from "vitest";
import * as RetainageService from "../../../modules/finance/services/retainage.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    retainageRecord: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    retainageRelease: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
  runInTransaction: vi.fn((fn) => fn(prisma)),
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(null),
  },
}));

describe("Retainage Service Unit Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("approveRetainageRelease Condition Enforcement", () => {
    it("should reject release approval when mandatory conditions are unmet", async () => {
      const mockRelease = {
        id: "rel-1",
        tenantId: "tenant-1",
        status: "pending",
        releaseAmount: 5000,
        conditions: [
          { condition: "Subcontractor Lien Waiver Received", met: false },
          { condition: "Final Punch List Signed Off", met: true },
        ],
        retainageRecord: {
          id: "rec-1",
          projectId: "proj-1",
          retainedAmount: 10000,
          releasedAmount: 0,
          balanceHeld: 10000,
        },
      };

      vi.mocked(prisma.retainageRelease.findUnique).mockResolvedValue(
        mockRelease as unknown as Awaited<
          ReturnType<typeof prisma.retainageRelease.findUnique>
        >,
      );

      const result = await RetainageService.approveRetainageRelease(
        "rel-1",
        "tenant-1",
        "user-admin",
      );

      expect(result).toEqual({
        error: "UNMET_CONDITIONS",
        unmetConditions: ["Subcontractor Lien Waiver Received"],
      });
      expect(prisma.retainageRelease.update).not.toHaveBeenCalled();
    });

    it("should approve release when bypassConditions is true despite unmet conditions", async () => {
      const mockRelease = {
        id: "rel-1",
        tenantId: "tenant-1",
        status: "pending",
        releaseAmount: 5000,
        conditions: [
          { condition: "Subcontractor Lien Waiver Received", met: false },
        ],
        retainageRecord: {
          id: "rec-1",
          projectId: "proj-1",
          retainedAmount: 10000,
          releasedAmount: 0,
          balanceHeld: 10000,
        },
      };

      vi.mocked(prisma.retainageRelease.findUnique).mockResolvedValue(
        mockRelease as unknown as Awaited<
          ReturnType<typeof prisma.retainageRelease.findUnique>
        >,
      );
      vi.mocked(prisma.retainageRelease.update).mockResolvedValue({
        ...mockRelease,
        status: "approved",
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRelease.update>
      >);
      vi.mocked(prisma.retainageRecord.update).mockResolvedValue(
        {} as unknown as Awaited<
          ReturnType<typeof prisma.retainageRecord.update>
        >,
      );

      const result = await RetainageService.approveRetainageRelease(
        "rel-1",
        "tenant-1",
        "user-admin",
        true, // bypassConditions
      );

      expect(result.data).toBeDefined();
      expect(prisma.retainageRelease.update).toHaveBeenCalledWith({
        where: { id: "rel-1" },
        data: expect.objectContaining({ status: "approved" }),
      });
    });
  });

  describe("getRetainageAgingReport", () => {
    it("should aggregate retainage balances into 30, 60, 90+ day buckets", async () => {
      const now = Date.now();
      const mockRecords = [
        {
          id: "rec-recent",
          tenantId: "tenant-1",
          subcontractorId: "sub-100",
          balanceHeld: 2000,
          createdAt: new Date(now - 10 * 24 * 60 * 60 * 1000), // 10 days ago
        },
        {
          id: "rec-med",
          tenantId: "tenant-1",
          subcontractorId: "sub-100",
          balanceHeld: 3000,
          createdAt: new Date(now - 45 * 24 * 60 * 60 * 1000), // 45 days ago
        },
        {
          id: "rec-old",
          tenantId: "tenant-1",
          vendorId: "vendor-500",
          balanceHeld: 5000,
          createdAt: new Date(now - 100 * 24 * 60 * 60 * 1000), // 100 days ago
        },
      ];

      vi.mocked(prisma.retainageRecord.findMany).mockResolvedValue(
        mockRecords as unknown as Awaited<
          ReturnType<typeof prisma.retainageRecord.findMany>
        >,
      );

      const result = await RetainageService.getRetainageAgingReport("tenant-1");

      expect(result.data.overallBuckets).toEqual({
        under30Days: 2000,
        days30To60: 3000,
        days61To90: 0,
        over90Days: 5000,
        totalHeld: 10000,
      });

      expect(result.data.groups).toHaveLength(2);
    });
  });
});
