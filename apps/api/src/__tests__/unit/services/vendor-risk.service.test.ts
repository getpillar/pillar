import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@pillar/database";
import * as VendorRiskService from "@/modules/procurement/services/vendor-risk.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    vendor: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    vendorPerformanceLog: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
    purchaseOrder: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
  },
}));

describe("VendorRiskService (Hardened)", () => {
  const tenantId = "tenant-1";
  const vendorId = "vendor-1";
  const projectId = "proj-1";
  const userId = "user-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getLeaderboard", () => {
    it("filters soft-deleted logs in _count, supports pagination, and preserves numeric 0 scores", async () => {
      vi.mocked(prisma.vendor.findMany).mockResolvedValue([
        {
          id: vendorId,
          companyName: "Zero Score Co",
          category: "lumber",
          overallScore: 0,
          deliveryScore: 0,
          qualityScore: null,
          priceScore: 85,
          riskCategory: "critical",
          lastScoredAt: null,
          _count: { performanceLogs: 3 },
        },
      ] as never);
      vi.mocked(prisma.vendor.count).mockResolvedValue(28 as never);

      const res = await VendorRiskService.getLeaderboard(tenantId, {
        page: 2,
        limit: 10,
        riskCategory: "critical",
        search: "Zero",
      });

      expect(prisma.vendor.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tenantId,
            isActive: true,
            deletedAt: null,
            riskCategory: "critical",
            companyName: { contains: "Zero", mode: "insensitive" },
          },
          select: expect.objectContaining({
            _count: {
              select: {
                performanceLogs: { where: { deletedAt: null } },
              },
            },
          }),
          skip: 10,
          take: 10,
        }),
      );
      expect(res.data[0]).toMatchObject({
        vendorId,
        overallScore: 0,
        deliveryScore: 0,
        qualityScore: null,
        priceScore: 85,
        totalLogs: 3,
      });
      expect(res.pagination).toEqual({
        total: 28,
        page: 2,
        limit: 10,
        totalPages: 3,
      });
    });
  });

  describe("createVendorLog", () => {
    it("preserves numeric 0 variances and verifies purchaseOrder ownership", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
        id: vendorId,
      } as never);
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        vendorId,
      } as never);
      vi.mocked(prisma.vendorPerformanceLog.create).mockResolvedValue({
        id: "log-1",
        daysVariance: 0,
        amountVariance: 0,
      } as never);

      const res = await VendorRiskService.createVendorLog({
        tenantId,
        vendorId,
        userId,
        purchaseOrderId: "po-1",
        category: "delivery_on_time",
        score: 100,
        weight: 2,
        daysVariance: 0,
        amountVariance: 0,
      });

      expect(prisma.vendorPerformanceLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          vendorId,
          purchaseOrderId: "po-1",
          daysVariance: 0,
          amountVariance: 0,
          weight: 2,
        }),
      });
      expect("data" in res).toBe(true);
    });

    it("rejects purchaseOrder belonging to a different vendor or missing in tenant", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
        id: vendorId,
      } as never);
      vi.mocked(prisma.purchaseOrder.findFirst)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: "po-other",
          vendorId: "vendor-other",
        } as never);

      const missingPo = await VendorRiskService.createVendorLog({
        tenantId,
        vendorId,
        userId,
        purchaseOrderId: "po-missing",
        category: "delivery_late",
        score: 50,
      });
      expect(missingPo).toEqual({
        error: "BAD_REQUEST",
        message: "Referenced purchase order was not found in this tenant",
      });

      const mismatchedVendor = await VendorRiskService.createVendorLog({
        tenantId,
        vendorId,
        userId,
        purchaseOrderId: "po-other",
        category: "delivery_late",
        score: 50,
      });
      expect(mismatchedVendor).toEqual({
        error: "BAD_REQUEST",
        message: "Referenced purchase order does not belong to this vendor",
      });
      expect(prisma.vendorPerformanceLog.create).not.toHaveBeenCalled();
    });
  });

  describe("recalculateVendorScore", () => {
    it("scopes updateMany by tenantId and deletedAt: null", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
        id: vendorId,
        companyName: "Acme Steel",
      } as never);
      vi.mocked(prisma.vendorPerformanceLog.findMany).mockResolvedValue([
        {
          category: "delivery_on_time",
          score: 100,
          weight: 1,
          loggedAt: new Date("2026-08-01T00:00:00Z"),
        },
      ] as never);
      vi.mocked(prisma.vendor.updateMany).mockResolvedValue({ count: 1 });

      const res = await VendorRiskService.recalculateVendorScore(
        vendorId,
        tenantId,
      );

      expect(prisma.vendor.updateMany).toHaveBeenCalledWith({
        where: { id: vendorId, tenantId, deletedAt: null },
        data: expect.objectContaining({
          deliveryScore: 100,
          riskCategory: "medium",
        }),
      });
      expect("data" in res && res.data?.companyName).toBe("Acme Steel");
    });
  });

  describe("getVendorLogs", () => {
    it("returns NOT_FOUND when vendor does not exist in tenant", async () => {
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue(null);

      const res = await VendorRiskService.getVendorLogs(vendorId, tenantId, {
        page: 1,
        limit: 20,
      });

      expect(res).toEqual({ error: "NOT_FOUND" });
      expect(prisma.vendorPerformanceLog.findMany).not.toHaveBeenCalled();
    });
  });

  describe("getProjectConcentrationRisk", () => {
    it("returns NOT_FOUND when project does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await VendorRiskService.getProjectConcentrationRisk(
        projectId,
        tenantId,
      );

      expect(res).toEqual({ error: "NOT_FOUND" });
      expect(prisma.purchaseOrder.findMany).not.toHaveBeenCalled();
    });

    it("computes project-wide risk and paginates vendor list", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as never);
      vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([
        { vendorId: "v-1", vendorName: "Alpha", totalAmount: 7000 },
        { vendorId: "v-2", vendorName: "Beta", totalAmount: 2000 },
        { vendorId: "v-3", vendorName: "Gamma", totalAmount: 1000 },
      ] as never);

      const res = await VendorRiskService.getProjectConcentrationRisk(
        projectId,
        tenantId,
        { page: 2, limit: 2 },
      );

      if (!("data" in res) || !res.data) {
        throw new Error("Expected concentration risk data");
      }
      expect(res.data.totalProjectSpend).toBe(10000);
      expect(res.data.hasHighRisk).toBe(true);
      expect(res.data.vendors).toHaveLength(1);
      expect(res.data.vendors[0]?.vendorId).toBe("v-3");
      expect(res.pagination).toEqual({
        total: 3,
        page: 2,
        limit: 2,
        totalPages: 2,
      });
    });
  });
});
