/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as RetainageService from "../../../modules/finance/services/retainage.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    $queryRaw: vi.fn(),
    retainageRecord: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    retainageRelease: {
      findUnique: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    subcontractor: {
      findMany: vi.fn(),
    },
    vendor: {
      findMany: vi.fn(),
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

  describe("requestRetainageRelease", () => {
    it("should create a pending release when amount is within balanceHeld", async () => {
      vi.mocked(prisma.$queryRaw).mockResolvedValue([
        { id: "rec-1" },
      ] as unknown as Awaited<ReturnType<typeof prisma.$queryRaw>>);
      vi.mocked(prisma.retainageRecord.findUnique).mockResolvedValue({
        id: "rec-1",
        tenantId: "tenant-1",
        balanceHeld: 10000,
        deletedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRecord.findUnique>
      >);
      vi.mocked(prisma.retainageRelease.aggregate).mockResolvedValue({
        _sum: { releaseAmount: 2000 },
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRelease.aggregate>
      >);
      vi.mocked(prisma.retainageRelease.create).mockResolvedValue({
        id: "rel-1",
        tenantId: "tenant-1",
        retainageRecordId: "rec-1",
        releaseAmount: 3000,
        status: "pending",
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRelease.create>
      >);

      const result = await RetainageService.requestRetainageRelease(
        "rec-1",
        "tenant-1",
        "user-1",
        {
          releaseAmount: 3000,
          releaseDate: "2026-06-01",
          releaseReason: "substantial_completion",
        },
      );

      expect(result.data).toBeDefined();
      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(prisma.retainageRelease.create).toHaveBeenCalled();
    });

    it("should reject request when requestedAmount + totalPending exceeds balanceHeld", async () => {
      vi.mocked(prisma.$queryRaw).mockResolvedValue([
        { id: "rec-1" },
      ] as unknown as Awaited<ReturnType<typeof prisma.$queryRaw>>);
      vi.mocked(prisma.retainageRecord.findUnique).mockResolvedValue({
        id: "rec-1",
        tenantId: "tenant-1",
        balanceHeld: 5000,
        deletedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRecord.findUnique>
      >);
      vi.mocked(prisma.retainageRelease.aggregate).mockResolvedValue({
        _sum: { releaseAmount: 4000 },
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRelease.aggregate>
      >);

      const result = await RetainageService.requestRetainageRelease(
        "rec-1",
        "tenant-1",
        "user-1",
        {
          releaseAmount: 2000,
          releaseDate: "2026-06-01",
          releaseReason: "substantial_completion",
        },
      );

      expect(result.error).toBe("INSUFFICIENT_BALANCE");
      expect(prisma.retainageRelease.create).not.toHaveBeenCalled();
    });

    it("should return NOT_FOUND if retainage record lock fails", async () => {
      vi.mocked(prisma.$queryRaw).mockResolvedValue(
        [] as unknown as Awaited<ReturnType<typeof prisma.$queryRaw>>,
      );

      const result = await RetainageService.requestRetainageRelease(
        "rec-nonexistent",
        "tenant-1",
        "user-1",
        {
          releaseAmount: 1000,
          releaseDate: "2026-06-01",
          releaseReason: "substantial_completion",
        },
      );

      expect(result.error).toBe("NOT_FOUND");
    });
  });

  describe("approveRetainageRelease Condition & Balance Enforcement", () => {
    it("should reject release approval when mandatory conditions are unmet", async () => {
      const mockRelease = {
        id: "rel-1",
        tenantId: "tenant-1",
        retainageRecordId: "rec-1",
        status: "pending",
        releaseAmount: 5000,
        conditions: [
          { condition: "Subcontractor Lien Waiver Received", met: false },
          { condition: "Final Punch List Signed Off", met: true },
        ],
      };

      vi.mocked(prisma.retainageRelease.findUnique).mockResolvedValue(
        mockRelease as unknown as Awaited<
          ReturnType<typeof prisma.retainageRelease.findUnique>
        >,
      );
      vi.mocked(prisma.$queryRaw).mockResolvedValue([
        { id: "rec-1" },
      ] as unknown as Awaited<ReturnType<typeof prisma.$queryRaw>>);
      vi.mocked(prisma.retainageRecord.findUnique).mockResolvedValue({
        id: "rec-1",
        tenantId: "tenant-1",
        projectId: "proj-1",
        retainedAmount: 10000,
        releasedAmount: 0,
        balanceHeld: 10000,
        deletedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRecord.findUnique>
      >);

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

    it("should reject approval when releaseAmount exceeds current balanceHeld (race condition prevention)", async () => {
      const mockRelease = {
        id: "rel-1",
        tenantId: "tenant-1",
        retainageRecordId: "rec-1",
        status: "pending",
        releaseAmount: 7000,
        conditions: [],
      };

      vi.mocked(prisma.retainageRelease.findUnique).mockResolvedValue(
        mockRelease as unknown as Awaited<
          ReturnType<typeof prisma.retainageRelease.findUnique>
        >,
      );
      vi.mocked(prisma.$queryRaw).mockResolvedValue([
        { id: "rec-1" },
      ] as unknown as Awaited<ReturnType<typeof prisma.$queryRaw>>);
      vi.mocked(prisma.retainageRecord.findUnique).mockResolvedValue({
        id: "rec-1",
        tenantId: "tenant-1",
        projectId: "proj-1",
        retainedAmount: 10000,
        releasedAmount: 6000,
        balanceHeld: 4000, // Only 4000 available, release requests 7000
        deletedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRecord.findUnique>
      >);

      const result = await RetainageService.approveRetainageRelease(
        "rel-1",
        "tenant-1",
        "user-admin",
      );

      expect(result.error).toBe("INSUFFICIENT_BALANCE");
      if (result.error === "INSUFFICIENT_BALANCE") {
        expect(result.message).toContain("exceeds available balance held");
      }
      expect(prisma.retainageRelease.update).not.toHaveBeenCalled();
      expect(prisma.retainageRecord.update).not.toHaveBeenCalled();
    });

    it("should approve release and update balances accurately under lock", async () => {
      const mockRelease = {
        id: "rel-1",
        tenantId: "tenant-1",
        retainageRecordId: "rec-1",
        status: "pending",
        releaseAmount: 5000,
        conditions: [
          { condition: "Subcontractor Lien Waiver Received", met: false },
        ],
      };

      vi.mocked(prisma.retainageRelease.findUnique).mockResolvedValue(
        mockRelease as unknown as Awaited<
          ReturnType<typeof prisma.retainageRelease.findUnique>
        >,
      );
      vi.mocked(prisma.$queryRaw).mockResolvedValue([
        { id: "rec-1" },
      ] as unknown as Awaited<ReturnType<typeof prisma.$queryRaw>>);
      vi.mocked(prisma.retainageRecord.findUnique).mockResolvedValue({
        id: "rec-1",
        tenantId: "tenant-1",
        projectId: "proj-1",
        retainedAmount: 10000,
        releasedAmount: 0,
        balanceHeld: 10000,
        deletedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRecord.findUnique>
      >);
      vi.mocked(prisma.retainageRelease.update).mockResolvedValue({
        ...mockRelease,
        status: "approved",
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRelease.update>
      >);
      vi.mocked(prisma.retainageRecord.update).mockResolvedValue({
        id: "rec-1",
        releasedAmount: 5000,
        balanceHeld: 5000,
        status: "partially_released",
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRecord.update>
      >);

      const result = await RetainageService.approveRetainageRelease(
        "rel-1",
        "tenant-1",
        "user-admin",
        true, // bypassConditions
      );

      expect(result.data).toBeDefined();
      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(prisma.retainageRelease.update).toHaveBeenCalledWith({
        where: { id: "rel-1" },
        data: expect.objectContaining({ status: "approved" }),
      });
      expect(prisma.retainageRecord.update).toHaveBeenCalledWith({
        where: { id: "rec-1" },
        data: {
          releasedAmount: 5000,
          balanceHeld: 5000,
          status: "partially_released",
        },
      });
    });

    it("should mark retainageRecord as 'released' when full balance is released", async () => {
      const mockRelease = {
        id: "rel-1",
        tenantId: "tenant-1",
        retainageRecordId: "rec-1",
        status: "pending",
        releaseAmount: 10000,
        conditions: [],
      };

      vi.mocked(prisma.retainageRelease.findUnique).mockResolvedValue(
        mockRelease as unknown as Awaited<
          ReturnType<typeof prisma.retainageRelease.findUnique>
        >,
      );
      vi.mocked(prisma.$queryRaw).mockResolvedValue([
        { id: "rec-1" },
      ] as unknown as Awaited<ReturnType<typeof prisma.$queryRaw>>);
      vi.mocked(prisma.retainageRecord.findUnique).mockResolvedValue({
        id: "rec-1",
        tenantId: "tenant-1",
        projectId: "proj-1",
        retainedAmount: 10000,
        releasedAmount: 0,
        balanceHeld: 10000,
        deletedAt: null,
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRecord.findUnique>
      >);
      vi.mocked(prisma.retainageRelease.update).mockResolvedValue({
        ...mockRelease,
        status: "approved",
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRelease.update>
      >);
      vi.mocked(prisma.retainageRecord.update).mockResolvedValue({
        id: "rec-1",
        releasedAmount: 10000,
        balanceHeld: 0,
        status: "released",
      } as unknown as Awaited<
        ReturnType<typeof prisma.retainageRecord.update>
      >);

      const result = await RetainageService.approveRetainageRelease(
        "rel-1",
        "tenant-1",
        "user-admin",
      );

      expect(result.data).toBeDefined();
      expect(prisma.retainageRecord.update).toHaveBeenCalledWith({
        where: { id: "rec-1" },
        data: {
          releasedAmount: 10000,
          balanceHeld: 0,
          status: "released",
        },
      });
    });
  });

  describe("getRetainageAgingReport", () => {
    it("should aggregate retainage balances into 30, 60, 90+ day buckets, resolve real company names, and return default pagination metadata", async () => {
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

      vi.mocked(prisma.subcontractor.findMany).mockResolvedValue([
        {
          id: "sub-100",
          companyName: "Apex Plumbing LLC",
          contactName: "John Doe",
        },
      ] as any);

      vi.mocked(prisma.vendor.findMany).mockResolvedValue([
        {
          id: "vendor-500",
          companyName: "Structural Steel Co",
          contactName: "Jane Smith",
        },
      ] as any);

      const result = await RetainageService.getRetainageAgingReport("tenant-1");

      expect(prisma.retainageRecord.findMany).toHaveBeenCalledWith({
        where: {
          tenantId: "tenant-1",
          deletedAt: null,
          status: { in: ["held", "partially_released"] },
        },
        orderBy: { createdAt: "asc" },
        take: 500,
      });

      expect(prisma.subcontractor.findMany).toHaveBeenCalledWith({
        where: { id: { in: ["sub-100"] }, tenantId: "tenant-1" },
        select: { id: true, companyName: true, contactName: true },
      });

      expect(prisma.vendor.findMany).toHaveBeenCalledWith({
        where: { id: { in: ["vendor-500"] }, tenantId: "tenant-1" },
        select: { id: true, companyName: true, contactName: true },
      });

      expect(result.data.overallBuckets).toEqual({
        under30Days: 2000,
        days30To60: 3000,
        days61To90: 0,
        over90Days: 5000,
        totalHeld: 10000,
      });

      expect(result.data.groups).toHaveLength(2);
      expect(result.data.groups[0]?.entityName).toBe("Apex Plumbing LLC");
      expect(result.data.groups[1]?.entityName).toBe("Structural Steel Co");

      expect(result.data.pagination).toEqual({
        page: 1,
        limit: 50,
        totalGroups: 2,
        totalPages: 1,
        totalRecords: 3,
      });
    });

    it("should paginate entity groups with custom page and limit and handle fallback entity names", async () => {
      const now = Date.now();
      const mockRecords = [
        {
          id: "rec-1",
          tenantId: "tenant-1",
          subcontractorId: "sub-1",
          balanceHeld: 1000,
          createdAt: new Date(now - 10 * 24 * 60 * 60 * 1000),
        },
        {
          id: "rec-2",
          tenantId: "tenant-1",
          subcontractorId: "sub-2",
          balanceHeld: 2000,
          createdAt: new Date(now - 20 * 24 * 60 * 60 * 1000),
        },
        {
          id: "rec-3",
          tenantId: "tenant-1",
          vendorId: "ven-3",
          balanceHeld: 3000,
          createdAt: new Date(now - 30 * 24 * 60 * 60 * 1000),
        },
      ];

      vi.mocked(prisma.retainageRecord.findMany).mockResolvedValue(
        mockRecords as unknown as Awaited<
          ReturnType<typeof prisma.retainageRecord.findMany>
        >,
      );

      vi.mocked(prisma.subcontractor.findMany).mockResolvedValue([
        { id: "sub-1", companyName: "Sub One Inc", contactName: null },
        // sub-2 intentionally missing from DB to test fallback
      ] as any);

      vi.mocked(prisma.vendor.findMany).mockResolvedValue([
        { id: "ven-3", companyName: null, contactName: "Vendor Three Contact" },
      ] as any);

      // Request page 1 with limit 2
      const page1 = await RetainageService.getRetainageAgingReport("tenant-1", {
        projectId: "proj-1",
        page: 1,
        limit: 2,
      });

      expect(prisma.retainageRecord.findMany).toHaveBeenCalledWith({
        where: {
          tenantId: "tenant-1",
          projectId: "proj-1",
          deletedAt: null,
          status: { in: ["held", "partially_released"] },
        },
        orderBy: { createdAt: "asc" },
        take: 500,
      });

      expect(page1.data.overallBuckets.totalHeld).toBe(6000);
      expect(page1.data.groups).toHaveLength(2);
      expect(page1.data.groups[0]?.entityName).toBe("Sub One Inc");
      expect(page1.data.groups[1]?.entityName).toBe("Subcontractor sub-2"); // Fallback

      expect(page1.data.pagination).toEqual({
        page: 1,
        limit: 2,
        totalGroups: 3,
        totalPages: 2,
        totalRecords: 3,
      });

      // Request page 2 with limit 2
      const page2 = await RetainageService.getRetainageAgingReport("tenant-1", {
        projectId: "proj-1",
        page: 2,
        limit: 2,
      });

      expect(page2.data.groups).toHaveLength(1);
      expect(page2.data.groups[0]?.entityName).toBe("Vendor Three Contact"); // Contact name fallback

      expect(page2.data.pagination).toEqual({
        page: 2,
        limit: 2,
        totalGroups: 3,
        totalPages: 2,
        totalRecords: 3,
      });
    });
  });
});
