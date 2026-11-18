import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@pillar/database";
import { bidLevelingService } from "@/modules/procurement/services/bid-leveling.service.js";
import { bidPackageService } from "@/modules/procurement/services/bid-package.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    bidPackage: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    bid: {
      findFirst: vi.fn(),
    },
    bidPackageItem: {
      findFirst: vi.fn(),
    },
    bidLevelingAdjustment: {
      findFirst: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));

describe("BidPackageService & BidLevelingService (Hardened)", () => {
  const tenantId = "tenant-1";
  const projectId = "proj-1";
  const userId = "user-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("bidPackageService", () => {
    it("returns NOT_FOUND in getBidPackages when project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await bidPackageService.getBidPackages(tenantId, projectId);

      expect(res).toEqual({ error: "NOT_FOUND" });
      expect(prisma.bidPackage.findMany).not.toHaveBeenCalled();
    });

    it("paginates and filters bid packages for an active project", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as never);
      vi.mocked(prisma.bidPackage.findMany).mockResolvedValue([
        { id: "pkg-1", title: "Electrical" },
      ] as never);
      vi.mocked(prisma.bidPackage.count).mockResolvedValue(14 as never);

      const res = await bidPackageService.getBidPackages(tenantId, projectId, {
        status: "OPEN",
        search: "Elec",
        page: 2,
        limit: 10,
      });

      expect(prisma.bidPackage.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tenantId,
            projectId,
            status: "OPEN",
            OR: [
              { title: { contains: "Elec", mode: "insensitive" } },
              { scopeOfWork: { contains: "Elec", mode: "insensitive" } },
            ],
          },
          skip: 10,
          take: 10,
        }),
      );
      if (!("data" in res)) {
        throw new Error("Expected bid package list");
      }
      expect(res.pagination).toEqual({
        total: 14,
        page: 2,
        limit: 10,
        totalPages: 2,
      });
    });

    it("enforces project existence and projectId scoping in getBidPackage and createBidPackage", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);
      const getMissing = await bidPackageService.getBidPackage(
        "pkg-1",
        tenantId,
        projectId,
      );
      expect(getMissing).toEqual({ error: "NOT_FOUND" });

      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);
      const createMissingProj = await bidPackageService.createBidPackage(
        tenantId,
        projectId,
        {
          title: "HVAC",
          items: [{ description: "Chillers" }],
        },
      );
      expect(createMissingProj).toEqual({ error: "NOT_FOUND" });

      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: projectId,
      } as never);
      const emptyItems = await bidPackageService.createBidPackage(
        tenantId,
        projectId,
        {
          title: "HVAC",
          items: [],
        },
      );
      expect(emptyItems).toEqual({
        error: "BAD_REQUEST",
        message: "At least one bid package item is required",
      });
    });
  });

  describe("bidLevelingService", () => {
    it("scopes getLevelingMatrix by id, projectId, tenantId, and active project", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as never);
      vi.mocked(prisma.bidPackage.findFirst).mockResolvedValueOnce(null);

      const crossProjectIdor = await bidLevelingService.getLevelingMatrix(
        "pkg-other-proj",
        tenantId,
        projectId,
      );
      expect(crossProjectIdor).toEqual({ error: "NOT_FOUND" });
      expect(prisma.bidPackage.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: "pkg-other-proj",
            tenantId,
            projectId,
            project: { deletedAt: null },
          },
        }),
      );

      vi.mocked(prisma.bidPackage.findFirst).mockResolvedValueOnce({
        id: "pkg-1",
        title: "Concrete Package",
        items: [
          {
            id: "pkg-item-1",
            description: "Foundation",
            estimatedQuantity: { toNumber: () => 100 },
            unit: "cy",
          },
        ],
        bids: [
          {
            id: "bid-1",
            subcontractorId: "sub-1",
            subcontractor: { companyName: "Apex Concrete" },
            totalAmount: { toNumber: () => 50000 },
            items: [
              {
                id: "bi-1",
                bidPackageItemId: "pkg-item-1",
                amount: { toNumber: () => 50000 },
                isIncluded: true,
                notes: null,
              },
            ],
            adjustments: [
              {
                id: "adj-1",
                bidPackageItemId: "pkg-item-1",
                amount: { toNumber: () => 2500 },
                reason: "Pump truck allowance",
              },
            ],
          },
        ],
      } as never);

      const matrixRes = await bidLevelingService.getLevelingMatrix(
        "pkg-1",
        tenantId,
        projectId,
      );
      if (!("data" in matrixRes) || !matrixRes.data) {
        throw new Error("Expected leveling matrix");
      }
      expect(matrixRes.data.bids[0]?.adjustedTotal).toBe(52500);
    });

    it("rejects adding adjustments when bid package is AWARDED or CLOSED", async () => {
      vi.mocked(prisma.bid.findFirst).mockResolvedValue({
        id: "bid-1",
        bidPackageId: "pkg-1",
        status: "SUBMITTED",
        bidPackage: { id: "pkg-1", tenantId, status: "AWARDED" },
      } as never);

      const res = await bidLevelingService.addAdjustment(
        "bid-1",
        tenantId,
        userId,
        {
          amount: 1000,
          reason: "Late adjustment",
        },
      );

      expect(res).toEqual({
        error: "BAD_REQUEST",
        message:
          "Cannot add leveling adjustments when bid package is in 'AWARDED' status",
      });
      expect(prisma.bidLevelingAdjustment.create).not.toHaveBeenCalled();
    });

    it("verifies tenant ownership and state in deleteAdjustment", async () => {
      vi.mocked(prisma.bidLevelingAdjustment.findFirst).mockResolvedValueOnce(
        null,
      );

      const crossTenant = await bidLevelingService.deleteAdjustment(
        "adj-other",
        tenantId,
      );
      expect(crossTenant).toEqual({
        error: "NOT_FOUND",
        message: "Bid leveling adjustment not found",
      });
      expect(prisma.bidLevelingAdjustment.deleteMany).not.toHaveBeenCalled();

      vi.mocked(prisma.bidLevelingAdjustment.findFirst).mockResolvedValueOnce({
        id: "adj-1",
        bid: {
          status: "SUBMITTED",
          bidPackage: { id: "pkg-1", status: "CLOSED" },
        },
      } as never);

      const closedPkg = await bidLevelingService.deleteAdjustment(
        "adj-1",
        tenantId,
      );
      expect(closedPkg.error).toBe("BAD_REQUEST");

      vi.mocked(prisma.bidLevelingAdjustment.findFirst).mockResolvedValueOnce({
        id: "adj-1",
        bid: {
          status: "UNDER_REVIEW",
          bidPackage: { id: "pkg-1", status: "OPEN" },
        },
      } as never);
      vi.mocked(prisma.bidLevelingAdjustment.deleteMany).mockResolvedValue({
        count: 1,
      });

      const deleted = await bidLevelingService.deleteAdjustment(
        "adj-1",
        tenantId,
      );
      expect(deleted).toEqual({ data: true });
      expect(prisma.bidLevelingAdjustment.deleteMany).toHaveBeenCalledWith({
        where: {
          id: "adj-1",
          tenantId,
          bid: {
            bidPackage: { tenantId },
          },
        },
      });
    });
  });
});
