/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@pillar/database";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import * as ThreeWayMatchService from "@/modules/procurement/services/three-way-match.service";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      purchaseOrder: {
        findFirst: vi.fn(),
      },
      vendor: {
        findFirst: vi.fn(),
      },
      vendorInvoice: {
        create: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        count: vi.fn(),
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
    it("should create vendor invoice with line items on an invoiceable PO", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        vendorId: "v-1",
        status: "received",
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

      expect("data" in result && result.data).toBeDefined();
      expect(prisma.vendorInvoice.create).toHaveBeenCalled();
    });

    it("rejects creating invoice when PO is in draft or void status", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        vendorId: "v-1",
        status: "draft",
        items: [],
      } as any);

      const result = await ThreeWayMatchService.createVendorInvoice(tenantId, {
        projectId,
        purchaseOrderId: "po-1",
        invoiceNumber: "INV-1002",
        invoiceDate: "2026-08-01",
        lineItems: [
          {
            description: "Concrete Bags",
            quantityInvoiced: 5,
            unitCostInvoiced: 50,
          },
        ],
      });

      expect(result).toEqual({
        error: "INVALID_STATE",
        message: "Purchase order in 'draft' status cannot be invoiced",
      });
      expect(prisma.vendorInvoice.create).not.toHaveBeenCalled();
    });

    it("rejects cross-PO poItemId and invalid vendorId", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        vendorId: "v-1",
        status: "sent",
        items: [{ id: "item-1" }],
      } as any);
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue(null);

      const badVendor = await ThreeWayMatchService.createVendorInvoice(
        tenantId,
        {
          projectId,
          purchaseOrderId: "po-1",
          vendorId: "vendor-other-tenant",
          invoiceNumber: "INV-1003",
          invoiceDate: "2026-08-01",
          lineItems: [
            {
              description: "Rebar",
              quantityInvoiced: 1,
              unitCostInvoiced: 10,
            },
          ],
        },
      );
      expect(badVendor).toEqual({
        error: "BAD_REQUEST",
        message: "Referenced vendor was not found in this tenant",
      });

      const badPoItem = await ThreeWayMatchService.createVendorInvoice(
        tenantId,
        {
          projectId,
          purchaseOrderId: "po-1",
          invoiceNumber: "INV-1004",
          invoiceDate: "2026-08-01",
          lineItems: [
            {
              poItemId: "item-foreign-po",
              description: "Rebar",
              quantityInvoiced: 1,
              unitCostInvoiced: 10,
            },
          ],
        },
      );
      expect(badPoItem).toEqual({
        error: "BAD_REQUEST",
        message:
          "Purchase order item 'item-foreign-po' does not belong to this purchase order",
      });
    });

    it("maps Prisma P2002 duplicate invoice number to CONFLICT", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        vendorId: "v-1",
        status: "received",
        items: [],
      } as any);
      vi.mocked(prisma.vendorInvoice.create).mockRejectedValue({
        code: "P2002",
      });

      const result = await ThreeWayMatchService.createVendorInvoice(tenantId, {
        projectId,
        purchaseOrderId: "po-1",
        invoiceNumber: "INV-DUP",
        invoiceDate: "2026-08-01",
        lineItems: [
          {
            description: "Steel",
            quantityInvoiced: 1,
            unitCostInvoiced: 100,
          },
        ],
      });

      expect(result).toEqual({
        error: "CONFLICT",
        message:
          "Invoice number 'INV-DUP' already exists for this purchase order",
      });
    });
  });

  describe("performThreeWayMatch", () => {
    it("should flag price variance when invoiced unit price exceeds PO unit cost", async () => {
      const mockInvoice = {
        id: "inv-1",
        tenantId,
        projectId,
        purchaseOrderId: "po-1",
        vendorId: "v-1",
        invoiceNumber: "INV-1001",
        totalAmount: 600,
        matchStatus: "PENDING",
        lineItems: [
          {
            id: "li-1",
            poItemId: "po-item-1",
            description: "Concrete Bags",
            quantityInvoiced: 10,
            unitCostInvoiced: 60,
            totalInvoiced: 600,
          },
        ],
        purchaseOrder: {
          id: "po-1",
          poNumber: "PO-001",
          deletedAt: null,
          items: [
            {
              id: "po-item-1",
              description: "Concrete Bags",
              unitCost: 50,
              quantityReceived: 10,
            },
          ],
        },
      };

      vi.mocked(prisma.vendorInvoice.findFirst)
        .mockResolvedValueOnce(mockInvoice as any)
        .mockResolvedValueOnce({
          ...mockInvoice,
          matchStatus: "DISCREPANCY_FLAGGED",
        } as any);
      vi.mocked(prisma.vendorInvoice.updateMany).mockResolvedValue({
        count: 1,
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
      if (!("data" in result) || !result.data) {
        throw new Error("Expected match result data");
      }
      expect(result.data.matchStatus).toBe("DISCREPANCY_FLAGGED");
    });

    it("rejects mismatched expectedPurchaseOrderId (IDOR) and non-PENDING re-matching", async () => {
      const baseInvoice = {
        id: "inv-1",
        tenantId,
        projectId,
        purchaseOrderId: "po-1",
        matchStatus: "PENDING",
        lineItems: [],
        purchaseOrder: { id: "po-1", deletedAt: null, items: [] },
      };

      vi.mocked(prisma.vendorInvoice.findFirst).mockResolvedValueOnce(
        baseInvoice as any,
      );
      const idorRes = await ThreeWayMatchService.performThreeWayMatch(
        "inv-1",
        tenantId,
        userId,
        "po-other",
      );
      expect(idorRes).toEqual({ error: "NOT_FOUND" });

      vi.mocked(prisma.vendorInvoice.findFirst).mockResolvedValueOnce({
        ...baseInvoice,
        matchStatus: "MATCHED",
      } as any);
      const duplicateMatch = await ThreeWayMatchService.performThreeWayMatch(
        "inv-1",
        tenantId,
        userId,
      );
      expect(duplicateMatch).toEqual({
        error: "INVALID_STATE",
        message: "Three-way match already ran for invoice in 'MATCHED' status",
      });
    });

    it("handles zero-price PO item without NaN/Infinity score and records ledger debit when matched", async () => {
      const zeroPriceInvoice = {
        id: "inv-2",
        tenantId,
        projectId,
        purchaseOrderId: "po-1",
        vendorId: "v-1",
        invoiceNumber: "INV-ZERO",
        totalAmount: 25,
        matchStatus: "PENDING",
        lineItems: [
          {
            id: "li-1",
            poItemId: "po-item-1",
            description: "Free Sample",
            quantityInvoiced: 1,
            unitCostInvoiced: 25,
            totalInvoiced: 25,
          },
        ],
        purchaseOrder: {
          id: "po-1",
          poNumber: "PO-001",
          deletedAt: null,
          items: [
            {
              id: "po-item-1",
              description: "Free Sample",
              unitCost: 0,
              quantityReceived: 1,
            },
          ],
        },
      };

      vi.mocked(prisma.vendorInvoice.findFirst)
        .mockResolvedValueOnce(zeroPriceInvoice as any)
        .mockResolvedValueOnce({
          ...zeroPriceInvoice,
          matchStatus: "DISCREPANCY_FLAGGED",
        } as any);
      vi.mocked(prisma.vendorInvoice.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      await ThreeWayMatchService.performThreeWayMatch(
        "inv-2",
        tenantId,
        userId,
      );

      expect(prisma.vendorPerformanceLog.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            category: "price_variance",
            score: 0,
          }),
        ],
      });

      const cleanInvoice = {
        id: "inv-3",
        tenantId,
        projectId,
        purchaseOrderId: "po-1",
        vendorId: "v-1",
        invoiceNumber: "INV-OK",
        totalAmount: 500,
        matchStatus: "PENDING",
        lineItems: [
          {
            id: "li-1",
            poItemId: "po-item-1",
            description: "Concrete Bags",
            quantityInvoiced: 10,
            unitCostInvoiced: 50,
            totalInvoiced: 500,
          },
        ],
        purchaseOrder: {
          id: "po-1",
          poNumber: "PO-001",
          deletedAt: null,
          items: [
            {
              id: "po-item-1",
              description: "Concrete Bags",
              unitCost: 50,
              quantityReceived: 10,
            },
          ],
        },
      };

      vi.mocked(prisma.vendorInvoice.findFirst)
        .mockResolvedValueOnce(cleanInvoice as any)
        .mockResolvedValueOnce({
          ...cleanInvoice,
          matchStatus: "MATCHED",
        } as any);
      vi.mocked(prisma.vendorInvoice.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      const matched = await ThreeWayMatchService.performThreeWayMatch(
        "inv-3",
        tenantId,
        userId,
        "po-1",
      );

      expect("data" in matched && matched.data?.matchStatus).toBe("MATCHED");
      expect(ledgerService.recordEntry).toHaveBeenCalledTimes(1);
    });
  });

  describe("resolveDiscrepancy", () => {
    it("should update discrepancy status to RESOLVED, transition invoice to APPROVED_WITH_VARIANCE, and post ledger debit when 0 open remain", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst)
        .mockResolvedValueOnce({
          id: "disc-1",
          vendorInvoiceId: "inv-1",
          status: "OPEN",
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
      vi.mocked(prisma.vendorInvoice.findFirst).mockResolvedValueOnce({
        id: "inv-1",
        tenantId,
        projectId,
        purchaseOrderId: "po-1",
        invoiceNumber: "INV-1001",
        totalAmount: 650.5,
        purchaseOrder: { id: "po-1", poNumber: "PO-001" },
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

      if (!("data" in result) || !result.data) {
        throw new Error("Expected resolved discrepancy data");
      }
      expect(result.data.status).toBe("RESOLVED");
      expect(prisma.receivingDiscrepancy.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: "disc-1",
            tenantId,
            deletedAt: null,
            status: "OPEN",
          },
        }),
      );
      expect(prisma.vendorInvoice.updateMany).toHaveBeenCalledWith({
        where: {
          id: "inv-1",
          tenantId,
          deletedAt: null,
          matchStatus: "DISCREPANCY_FLAGGED",
        },
        data: { matchStatus: "APPROVED_WITH_VARIANCE" },
      });
      expect(prisma.vendorInvoice.findFirst).toHaveBeenCalledWith({
        where: { id: "inv-1", tenantId, deletedAt: null },
        include: {
          purchaseOrder: {
            select: { id: true, poNumber: true },
          },
        },
      });
      expect(ledgerService.recordEntry).toHaveBeenCalledTimes(1);
      expect(ledgerService.recordEntry).toHaveBeenCalledWith(
        {
          tenantId,
          projectId,
          amount: 650.5,
          entryType: "DEBIT",
          sourceCategory: "PURCHASE_ORDER",
          sourceId: "po-1",
          description:
            "3-Way Match Approved With Variance Vendor Invoice INV-1001 for PO #PO-001",
          metadata: {
            vendorInvoiceId: "inv-1",
            invoiceNumber: "INV-1001",
            matchStatus: "APPROVED_WITH_VARIANCE",
            resolvedDiscrepancyId: "disc-1",
            resolutionStatus: "RESOLVED",
          },
          recordedBy: userId,
        },
        prisma,
      );
    });

    it("posts ledger debit when the final discrepancy is WAIVED", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst)
        .mockResolvedValueOnce({
          id: "disc-2",
          vendorInvoiceId: "inv-2",
          status: "UNDER_REVIEW",
        } as any)
        .mockResolvedValueOnce({
          id: "disc-2",
          vendorInvoiceId: "inv-2",
          status: "WAIVED",
        } as any);

      vi.mocked(prisma.receivingDiscrepancy.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.receivingDiscrepancy.count).mockResolvedValue(0);
      vi.mocked(prisma.vendorInvoice.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.vendorInvoice.findFirst).mockResolvedValueOnce({
        id: "inv-2",
        tenantId,
        projectId,
        purchaseOrderId: "po-2",
        invoiceNumber: "INV-2002",
        totalAmount: { toNumber: () => 1250 },
        purchaseOrder: { id: "po-2", poNumber: "PO-002" },
      } as any);

      const result = await ThreeWayMatchService.resolveDiscrepancy(
        "disc-2",
        tenantId,
        userId,
        { status: "WAIVED", notes: "Minor freight variance waived" },
      );

      expect("data" in result && result.data?.status).toBe("WAIVED");
      expect(ledgerService.recordEntry).toHaveBeenCalledTimes(1);
      expect(ledgerService.recordEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId,
          projectId,
          amount: 1250,
          entryType: "DEBIT",
          sourceCategory: "PURCHASE_ORDER",
          sourceId: "po-2",
          metadata: expect.objectContaining({
            vendorInvoiceId: "inv-2",
            matchStatus: "APPROVED_WITH_VARIANCE",
            resolvedDiscrepancyId: "disc-2",
            resolutionStatus: "WAIVED",
          }),
          recordedBy: userId,
        }),
        prisma,
      );
    });

    it("does NOT update invoice or post ledger debit when other open discrepancies remain (FIN-02)", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst)
        .mockResolvedValueOnce({
          id: "disc-1",
          vendorInvoiceId: "inv-1",
          status: "OPEN",
        } as any)
        .mockResolvedValueOnce({
          id: "disc-1",
          vendorInvoiceId: "inv-1",
          status: "RESOLVED",
        } as any);

      vi.mocked(prisma.receivingDiscrepancy.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.receivingDiscrepancy.count).mockResolvedValue(1);

      const result = await ThreeWayMatchService.resolveDiscrepancy(
        "disc-1",
        tenantId,
        userId,
        { status: "RESOLVED" },
      );

      expect("data" in result && result.data?.status).toBe("RESOLVED");
      expect(prisma.vendorInvoice.updateMany).not.toHaveBeenCalled();
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
    });

    it("does NOT duplicate ledger debit if invoice was already transitioned concurrently (FIN-02)", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst)
        .mockResolvedValueOnce({
          id: "disc-1",
          vendorInvoiceId: "inv-1",
          status: "OPEN",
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
      // Concurrent tx already flipped DISCREPANCY_FLAGGED -> APPROVED_WITH_VARIANCE
      vi.mocked(prisma.vendorInvoice.updateMany).mockResolvedValue({
        count: 0,
      } as any);

      const result = await ThreeWayMatchService.resolveDiscrepancy(
        "disc-1",
        tenantId,
        userId,
        { status: "RESOLVED" },
      );

      expect("data" in result && result.data?.status).toBe("RESOLVED");
      expect(prisma.vendorInvoice.findFirst).not.toHaveBeenCalled();
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
    });

    it("resolves standalone receiving discrepancy without vendorInvoiceId without touching ledger (FIN-02)", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst)
        .mockResolvedValueOnce({
          id: "disc-standalone",
          vendorInvoiceId: null,
          status: "OPEN",
        } as any)
        .mockResolvedValueOnce({
          id: "disc-standalone",
          vendorInvoiceId: null,
          status: "RESOLVED",
        } as any);

      vi.mocked(prisma.receivingDiscrepancy.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      const result = await ThreeWayMatchService.resolveDiscrepancy(
        "disc-standalone",
        tenantId,
        userId,
        { status: "RESOLVED" },
      );

      expect("data" in result && result.data?.status).toBe("RESOLVED");
      expect(prisma.receivingDiscrepancy.count).not.toHaveBeenCalled();
      expect(prisma.vendorInvoice.updateMany).not.toHaveBeenCalled();
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
    });

    it("rejects already resolved discrepancy with INVALID_STATE", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst).mockResolvedValue({
        id: "disc-1",
        status: "WAIVED",
      } as any);

      const result = await ThreeWayMatchService.resolveDiscrepancy(
        "disc-1",
        tenantId,
        userId,
        { status: "RESOLVED" },
      );

      expect(result).toEqual({
        error: "INVALID_STATE",
        message: "Discrepancy is already in 'WAIVED' status",
      });
      expect(prisma.receivingDiscrepancy.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("paginated list queries", () => {
    it("paginates vendor invoices and discrepancies with tenant & deletedAt filters", async () => {
      vi.mocked(prisma.vendorInvoice.findMany).mockResolvedValue([
        { id: "inv-1" },
      ] as any);
      vi.mocked(prisma.vendorInvoice.count).mockResolvedValue(30);

      const invRes = await ThreeWayMatchService.getVendorInvoices(
        projectId,
        tenantId,
        { matchStatus: "PENDING", page: 2, limit: 10 },
      );
      expect(invRes.pagination).toEqual({
        total: 30,
        page: 2,
        limit: 10,
        totalPages: 3,
      });

      vi.mocked(prisma.receivingDiscrepancy.findMany).mockResolvedValue([]);
      vi.mocked(prisma.receivingDiscrepancy.count).mockResolvedValue(0);

      const discRes = await ThreeWayMatchService.getDiscrepancies(
        projectId,
        tenantId,
        { status: "OPEN", severity: "HIGH", page: 1, limit: 25 },
      );
      expect(discRes.pagination).toEqual({
        total: 0,
        page: 1,
        limit: 25,
        totalPages: 0,
      });
    });
  });
});
