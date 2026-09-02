/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as ThreeWayMatchService from "@/modules/procurement/services/three-way-match.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      purchaseOrder: {
        findFirst: vi.fn(),
      },
      vendorInvoice: {
        create: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      receivingDiscrepancy: {
        createMany: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        count: vi.fn(),
      },
      vendorPerformanceLog: {
        createMany: vi.fn(),
      },
    },
    runInTransaction: vi.fn((cb) => cb(prisma)),
  };
});

vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {
    recordEntry: vi.fn().mockResolvedValue(true),
  },
}));

describe("Three-Way Match & Discrepancy Engine Service", () => {
  const tenantId = "tenant-1";
  const projectId = "proj-1";
  const userId = "user-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createVendorInvoice", () => {
    it("should create vendor invoice with line items", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        vendorId: "v-1",
        items: [],
      } as any);

      vi.mocked(prisma.vendorInvoice.create).mockResolvedValue({
        id: "inv-1",
        invoiceNumber: "INV-1001",
        matchStatus: "PENDING",
      } as any);

      const result = await ThreeWayMatchService.createVendorInvoice(tenantId, {
        projectId,
        purchaseOrderId: "po-1",
        invoiceNumber: "INV-1001",
        invoiceDate: "2026-08-01",
        lineItems: [
          {
            description: "Concrete Bags",
            quantityInvoiced: 10,
            unitCostInvoiced: 50,
          },
        ],
      });

      expect(result.data).toBeDefined();
      expect(prisma.vendorInvoice.create).toHaveBeenCalled();
    });
  });

  describe("performThreeWayMatch", () => {
    it("should flag price variance when invoiced unit price exceeds PO unit cost", async () => {
      const mockInvoice = {
        id: "inv-1",
        tenantId,
        projectId,
        vendorId: "v-1",
        invoiceNumber: "INV-1001",
        lineItems: [
          {
            poItemId: "poi-1",
            description: "Concrete Bags",
            quantityInvoiced: 10,
            unitCostInvoiced: 60, // Higher than PO cost ($50)
            totalInvoiced: 600,
          },
        ],
        purchaseOrder: {
          id: "po-1",
          poNumber: "PO-001",
          items: [
            {
              id: "poi-1",
              description: "Concrete Bags",
              unitCost: 50,
              quantityReceived: 10,
            },
          ],
        },
      };

      vi.mocked(prisma.vendorInvoice.findFirst).mockResolvedValue(
        mockInvoice as any,
      );
      vi.mocked(prisma.vendorInvoice.update).mockResolvedValue({
        ...mockInvoice,
        matchStatus: "DISCREPANCY_FLAGGED",
      } as any);

      const result = await ThreeWayMatchService.performThreeWayMatch(
        "inv-1",
        tenantId,
        userId,
      );

      expect(prisma.receivingDiscrepancy.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({
              discrepancyType: "PRICE_VARIANCE",
              expectedValue: 50,
              actualValue: 60,
            }),
          ]),
        }),
      );

      expect(prisma.vendorPerformanceLog.createMany).toHaveBeenCalled();
      expect(result.data?.matchStatus).toBe("DISCREPANCY_FLAGGED");
    });
  });

  describe("resolveDiscrepancy", () => {
    it("should update discrepancy status to RESOLVED and update invoice match status when 0 open remain", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst)
        .mockResolvedValueOnce({
          id: "disc-1",
          vendorInvoiceId: "inv-1",
        } as any)
        .mockResolvedValueOnce({
          id: "disc-1",
          vendorInvoiceId: "inv-1",
          status: "RESOLVED",
        } as any);

      vi.mocked(prisma.receivingDiscrepancy.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      vi.mocked(prisma.receivingDiscrepancy.count).mockResolvedValue(0);
      vi.mocked(prisma.vendorInvoice.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      const result = await ThreeWayMatchService.resolveDiscrepancy(
        "disc-1",
        tenantId,
        userId,
        {
          status: "RESOLVED",
          notes: "Approved by PM after vendor discount",
        },
      );

      expect(result.data?.status).toBe("RESOLVED");
      expect(prisma.receivingDiscrepancy.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "disc-1", tenantId, deletedAt: null },
        }),
      );
      expect(prisma.vendorInvoice.updateMany).toHaveBeenCalledWith({
        where: { id: "inv-1", tenantId, deletedAt: null },
        data: { matchStatus: "APPROVED_WITH_VARIANCE" },
      });
    });
  });
});
