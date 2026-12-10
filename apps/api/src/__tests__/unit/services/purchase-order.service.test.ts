import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import { reportsQueue } from "@/common/queues.js";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { recalculateBudgetItemCommittedCost } from "@/modules/budget/services/budget-recalc.service.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service.js";

const mockTx = vi.hoisted(() => ({}));

vi.mock("@pillar/database", () => {
  const db = {
    project: { findFirst: vi.fn() },
    vendor: { findFirst: vi.fn() },
    budgetItem: { findFirst: vi.fn() },
    changeOrder: { findFirst: vi.fn() },
    purchaseOrder: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    purchaseOrderItem: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    purchaseOrderStatusHistory: { create: vi.fn() },
    retainageRecord: { create: vi.fn() },
    lienWaiver: { create: vi.fn() },
  };
  Object.assign(mockTx, db);
  return {
    prisma: db,
    runInTransaction: vi.fn(async (cb: (tx: typeof db) => unknown) => cb(db)),
  };
});

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("PO-001"),
}));

vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {
    recordEntry: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/modules/budget/services/budget-recalc.service.js", () => ({
  recalculateBudgetItemCommittedCost: vi.fn().mockResolvedValue(undefined),
}));

describe("PurchaseOrderService (Hardened)", () => {
  const tenantId = "tenant-1";
  const projectId = "proj-1";
  const userId = "user-1";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(generateSequence).mockResolvedValue("PO-001");
  });

  describe("getPurchaseOrders", () => {
    it("applies tenant/project filters, search, vendorId, and clamped pagination metadata", async () => {
      vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([
        { id: "po-1", poNumber: "PO-001" },
      ] as never);
      vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(51 as never);

      const res = await PurchaseOrderService.getPurchaseOrders(
        projectId,
        tenantId,
        {
          status: "draft",
          vendorId: "vendor-1",
          search: "Steel",
          page: 2,
          limit: 500,
        },
      );

      expect(prisma.purchaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tenantId,
            projectId,
            deletedAt: null,
            status: "draft",
            vendorId: "vendor-1",
            OR: [
              { poNumber: { contains: "Steel", mode: "insensitive" } },
              { title: { contains: "Steel", mode: "insensitive" } },
              { vendorName: { contains: "Steel", mode: "insensitive" } },
            ],
          },
          skip: 100,
          take: 100,
        }),
      );
      expect(res.pagination).toEqual({
        total: 51,
        page: 2,
        limit: 100,
        totalPages: 1,
      });
    });
  });

  describe("getPurchaseOrderById", () => {
    it("returns NOT_FOUND when PO is missing or deleted", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue(null);

      const res = await PurchaseOrderService.getPurchaseOrderById(
        "po-missing",
        tenantId,
      );

      expect(res).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("createPurchaseOrder", () => {
    it("rejects cross-tenant project reference with BAD_REQUEST", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await PurchaseOrderService.createPurchaseOrder({
        tenantId,
        userId,
        projectId,
        title: "Steel Order",
        taxRate: 0,
        shippingCost: 0,
        currency: "USD",
        items: [],
      });

      expect(res).toEqual({
        error: "BAD_REQUEST",
        message: "Referenced project was not found in this tenant",
      });
      expect(prisma.purchaseOrder.create).not.toHaveBeenCalled();
    });

    it("rejects cross-tenant vendor or cross-project budgetItem", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as never);
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
        id: "v-1",
        companyName: "Acme Supply",
        email: "ap@acme.com",
        phone: "555-0100",
        paymentTerms: "net_45",
      } as never);
      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValue(null);

      const res = await PurchaseOrderService.createPurchaseOrder({
        tenantId,
        userId,
        projectId,
        vendorId: "v-1",
        budgetItemId: "budget-other-proj",
        title: "Steel Order",
        taxRate: 0,
        shippingCost: 0,
        currency: "USD",
        items: [],
      });

      expect(res).toEqual({
        error: "BAD_REQUEST",
        message: "Referenced budget item does not belong to this project",
      });
      expect(prisma.purchaseOrder.create).not.toHaveBeenCalled();
    });

    it("computes authoritative totals, whitelists fields, and enforces draft status", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as never);
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
        id: "v-1",
        companyName: "Acme Steel",
        email: "sales@acme.com",
        phone: null,
        paymentTerms: "net_30",
      } as never);
      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValue({
        id: "budget-1",
      } as never);
      vi.mocked(prisma.purchaseOrder.create).mockResolvedValue({
        id: "po-1",
        poNumber: "PO-001",
        status: "draft",
        budgetItemId: "budget-1",
        subtotal: 201,
        taxAmount: 20.1,
        totalAmount: 246.1,
        items: [],
      } as never);

      const spoofedPayload = {
        tenantId,
        userId,
        projectId,
        vendorId: "v-1",
        budgetItemId: "budget-1",
        title: "Structural Steel",
        taxRate: 0.1,
        shippingCost: 25,
        paymentTerms: "net_30",
        status: "approved",
        subtotal: 1,
        totalAmount: 1,
        items: [
          {
            description: "I-Beam",
            category: "Structural",
            quantity: 2,
            unit: "ea",
            unitCost: 100.5,
            sortOrder: 0,
          },
        ],
      };

      const res = await PurchaseOrderService.createPurchaseOrder(
        spoofedPayload as never,
      );

      expect("data" in res).toBe(true);
      expect(prisma.purchaseOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId,
            projectId,
            requestedBy: userId,
            vendorName: "Acme Steel",
            status: "draft",
            subtotal: 201,
            taxAmount: 20.1,
            totalAmount: 246.1,
          }),
        }),
      );
      expect(prisma.purchaseOrderStatusHistory.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          purchaseOrderId: "po-1",
          fromStatus: "",
          toStatus: "draft",
          changedBy: userId,
        }),
      });
      expect(recalculateBudgetItemCommittedCost).toHaveBeenCalledWith(
        mockTx,
        "budget-1",
        tenantId,
      );
    });
  });

  describe("updatePurchaseOrder", () => {
    it("blocks updates on approved purchase orders with INVALID_STATE", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        tenantId,
        projectId,
        status: "approved",
      } as never);

      const res = await PurchaseOrderService.updatePurchaseOrder(
        "po-1",
        tenantId,
        { title: "Updated Title" },
      );

      expect(res).toEqual({
        error: "INVALID_STATE",
        message: "Purchase order in 'approved' status cannot be edited",
      });
    });

    it("recalculates totals from live non-deleted DB items and checks concurrent update conflict", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst)
        .mockResolvedValueOnce({
          id: "po-1",
          tenantId,
          projectId,
          status: "draft",
          taxRate: 0.1,
          shippingCost: 10,
          budgetItemId: "b-old",
        } as never)
        .mockResolvedValueOnce({
          id: "po-1",
          tenantId,
          projectId,
          status: "draft",
          budgetItemId: "b-new",
          subtotal: 300,
          taxAmount: 15,
          totalAmount: 335,
          items: [],
        } as never);
      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValue({
        id: "b-new",
      } as never);
      vi.mocked(prisma.purchaseOrderItem.findMany).mockResolvedValue([
        { quantity: 3, unitCost: 100 },
      ] as never);
      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 1,
      });

      const res = await PurchaseOrderService.updatePurchaseOrder(
        "po-1",
        tenantId,
        {
          taxRate: 0.05,
          shippingCost: 20,
          budgetItemId: "b-new",
        },
      );

      expect(prisma.purchaseOrder.updateMany).toHaveBeenCalledWith({
        where: {
          id: "po-1",
          tenantId,
          deletedAt: null,
          status: "draft",
        },
        data: expect.objectContaining({
          taxRate: 0.05,
          shippingCost: 20,
          budgetItemId: "b-new",
          subtotal: 300,
          taxAmount: 15,
          totalAmount: 335,
        }),
      });
      expect(recalculateBudgetItemCommittedCost).toHaveBeenCalledWith(
        mockTx,
        "b-old",
        tenantId,
      );
      expect(recalculateBudgetItemCommittedCost).toHaveBeenCalledWith(
        mockTx,
        "b-new",
        tenantId,
      );
      expect("data" in res).toBe(true);
    });
  });

  describe("deletePurchaseOrder", () => {
    it("rejects deleting submitted PO with INVALID_STATE", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        status: "submitted",
      } as never);

      const res = await PurchaseOrderService.deletePurchaseOrder(
        "po-1",
        tenantId,
      );

      expect(res).toEqual({
        error: "INVALID_STATE",
        message: "Purchase order in 'submitted' status cannot be deleted",
      });
    });

    it("soft-deletes PO and cascades deletedAt to line items", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        status: "draft",
        budgetItemId: "budget-1",
      } as never);
      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.purchaseOrderItem.updateMany).mockResolvedValue({
        count: 2,
      });

      const res = await PurchaseOrderService.deletePurchaseOrder(
        "po-1",
        tenantId,
      );

      expect(res).toEqual({ data: true });
      expect(prisma.purchaseOrder.updateMany).toHaveBeenCalledWith({
        where: { id: "po-1", tenantId, deletedAt: null, status: "draft" },
        data: { deletedAt: expect.any(Date) },
      });
      expect(prisma.purchaseOrderItem.updateMany).toHaveBeenCalledWith({
        where: { purchaseOrderId: "po-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(recalculateBudgetItemCommittedCost).toHaveBeenCalledWith(
        mockTx,
        "budget-1",
        tenantId,
      );
    });
  });

  describe("line item mutations", () => {
    it("addPurchaseOrderItem locks non-editable PO and recalculates totals from live items", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        status: "draft",
        taxRate: 0.1,
        shippingCost: 5,
        budgetItemId: null,
      } as never);
      vi.mocked(prisma.purchaseOrderItem.create).mockResolvedValue({
        id: "item-2",
        totalCost: 200,
      } as never);
      vi.mocked(prisma.purchaseOrderItem.findMany).mockResolvedValue([
        { quantity: 1, unitCost: 100 },
        { quantity: 2, unitCost: 100 },
      ] as never);
      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 1,
      });

      const res = await PurchaseOrderService.addPurchaseOrderItem(
        "po-1",
        tenantId,
        {
          description: "Bolts",
          category: "Hardware",
          quantity: 2,
          unit: "box",
          unitCost: 100,
          sortOrder: 1,
        },
      );

      expect("data" in res).toBe(true);
      expect(prisma.purchaseOrder.updateMany).toHaveBeenCalledWith({
        where: { id: "po-1", tenantId, deletedAt: null, status: "draft" },
        data: {
          subtotal: 300,
          taxAmount: 30,
          withholdingAmount: 0,
          netPayable: 335,
          totalAmount: 335,
        },
      });
    });

    it("updatePurchaseOrderItem scopes update by tenantId and deletedAt: null", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        status: "submitted",
        taxRate: 0,
        shippingCost: 0,
        budgetItemId: null,
      } as never);
      vi.mocked(prisma.purchaseOrderItem.findFirst)
        .mockResolvedValueOnce({
          id: "item-1",
          quantity: 2,
          unitCost: 50,
        } as never)
        .mockResolvedValueOnce({
          id: "item-1",
          quantity: 4,
          unitCost: 50,
          totalCost: 200,
        } as never);
      vi.mocked(prisma.purchaseOrderItem.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.purchaseOrderItem.findMany).mockResolvedValue([
        { quantity: 4, unitCost: 50 },
      ] as never);
      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 1,
      });

      const res = await PurchaseOrderService.updatePurchaseOrderItem(
        "po-1",
        "item-1",
        tenantId,
        { quantity: 4 },
      );

      expect("data" in res).toBe(true);
      expect(prisma.purchaseOrderItem.updateMany).toHaveBeenCalledWith({
        where: {
          id: "item-1",
          purchaseOrderId: "po-1",
          tenantId,
          deletedAt: null,
        },
        data: { quantity: 4, totalCost: 200 },
      });
    });

    it("deletePurchaseOrderItem soft-deletes item with tenantId scope", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        status: "draft",
        taxRate: 0,
        shippingCost: 0,
        budgetItemId: null,
      } as never);
      vi.mocked(prisma.purchaseOrderItem.findFirst).mockResolvedValue({
        id: "item-1",
        totalCost: 100,
      } as never);
      vi.mocked(prisma.purchaseOrderItem.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.purchaseOrderItem.findMany).mockResolvedValue([]);
      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 1,
      });

      const res = await PurchaseOrderService.deletePurchaseOrderItem(
        "po-1",
        "item-1",
        tenantId,
      );

      expect(res).toEqual({ data: true });
      expect(prisma.purchaseOrderItem.updateMany).toHaveBeenCalledWith({
        where: {
          id: "item-1",
          purchaseOrderId: "po-1",
          tenantId,
          deletedAt: null,
        },
        data: { deletedAt: expect.any(Date) },
      });
    });
  });

  describe("changePurchaseOrderStatus", () => {
    it("rejects direct draft -> approved shortcut and duplicate same-status transition", async () => {
      vi.mocked(prisma.purchaseOrder.findUnique).mockResolvedValue({
        id: "po-1",
        tenantId,
        status: "draft",
        deletedAt: null,
      } as never);

      const invalidTransition =
        await PurchaseOrderService.changePurchaseOrderStatus(
          "po-1",
          tenantId,
          userId,
          { status: "approved" },
        );
      expect(invalidTransition.error).toBe("INVALID_STATE");

      const duplicateStatus =
        await PurchaseOrderService.changePurchaseOrderStatus(
          "po-1",
          tenantId,
          userId,
          { status: "draft" },
        );
      expect(duplicateStatus.error).toBe("INVALID_STATE");
    });

    it("returns CONFLICT when concurrent approval wins the atomic update", async () => {
      vi.mocked(prisma.purchaseOrder.findUnique).mockResolvedValue({
        id: "po-1",
        tenantId,
        projectId,
        poNumber: "PO-001",
        status: "submitted",
        totalAmount: 1000,
        deletedAt: null,
      } as never);
      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 0,
      });

      const res = await PurchaseOrderService.changePurchaseOrderStatus(
        "po-1",
        tenantId,
        userId,
        { status: "approved" },
      );

      expect(res).toEqual({
        error: "CONFLICT",
        message: "Purchase order status was modified concurrently",
      });
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
      expect(reportsQueue.add).not.toHaveBeenCalled();
    });

    it("executes submitted -> approved side effects once and enqueues waiver job", async () => {
      vi.mocked(prisma.purchaseOrder.findUnique).mockResolvedValue({
        id: "po-1",
        tenantId,
        projectId,
        vendorId: "v-1",
        poNumber: "PO-001",
        status: "submitted",
        totalAmount: 2000,
        budgetItemId: "budget-1",
        deletedAt: null,
      } as never);
      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        tenantId,
        projectId,
        status: "approved",
        totalAmount: 2000,
        budgetItemId: "budget-1",
      } as never);
      vi.mocked(prisma.lienWaiver.create).mockResolvedValue({
        id: "waiver-1",
      } as never);

      const res = await PurchaseOrderService.changePurchaseOrderStatus(
        "po-1",
        tenantId,
        userId,
        { status: "approved", notes: "LGTM" },
      );

      expect("data" in res).toBe(true);
      expect(prisma.purchaseOrder.updateMany).toHaveBeenCalledWith({
        where: {
          id: "po-1",
          tenantId,
          deletedAt: null,
          status: "submitted",
        },
        data: expect.objectContaining({
          status: "approved",
          approvedById: userId,
        }),
      });
      expect(ledgerService.recordEntry).toHaveBeenCalledTimes(1);
      expect(prisma.retainageRecord.create).toHaveBeenCalledTimes(1);
      expect(reportsQueue.add).toHaveBeenCalledWith("generate-lien-waiver", {
        tenantId,
        projectId,
        waiverId: "waiver-1",
        type: "CONDITIONAL",
        amount: 2000,
      });
    });
  });

  describe("receivePurchaseOrderItems", () => {
    it("rejects receiving against unknown itemId or over-receiving", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        tenantId,
        projectId,
        status: "sent",
        items: [
          {
            id: "item-1",
            description: "Pipe",
            quantity: 10,
            quantityReceived: 6,
            notes: null,
          },
        ],
      } as never);

      const unknownItem = await PurchaseOrderService.receivePurchaseOrderItems(
        "po-1",
        tenantId,
        userId,
        [{ itemId: "item-missing", quantityReceived: 1 }],
      );
      expect(unknownItem.error).toBe("ITEM_NOT_FOUND");

      const duplicateOverReceive =
        await PurchaseOrderService.receivePurchaseOrderItems(
          "po-1",
          tenantId,
          userId,
          [
            { itemId: "item-1", quantityReceived: 3 },
            { itemId: "item-1", quantityReceived: 2 },
          ],
        );
      expect(duplicateOverReceive.error).toBe("BAD_REQUEST");
      expect(prisma.purchaseOrderItem.updateMany).not.toHaveBeenCalled();
    });

    it("merges duplicate itemId payloads and transitions sent -> received when fully delivered", async () => {
      vi.mocked(prisma.purchaseOrder.findFirst)
        .mockResolvedValueOnce({
          id: "po-1",
          tenantId,
          projectId,
          status: "sent",
          budgetItemId: "budget-1",
          items: [
            {
              id: "item-1",
              description: "Pipe",
              quantity: 10,
              quantityReceived: 2,
              notes: null,
            },
          ],
        } as never)
        .mockResolvedValueOnce({
          id: "po-1",
          status: "received",
          items: [{ id: "item-1", quantity: 10, quantityReceived: 10 }],
          statusHistory: [],
        } as never);
      vi.mocked(prisma.purchaseOrderItem.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 1,
      });

      const res = await PurchaseOrderService.receivePurchaseOrderItems(
        "po-1",
        tenantId,
        userId,
        [
          { itemId: "item-1", quantityReceived: 3, notes: "Pallet A" },
          { itemId: "item-1", quantityReceived: 5, notes: "Pallet B" },
        ],
      );

      expect("data" in res).toBe(true);
      expect(prisma.purchaseOrderItem.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.purchaseOrderItem.updateMany).toHaveBeenCalledWith({
        where: {
          id: "item-1",
          purchaseOrderId: "po-1",
          tenantId,
          deletedAt: null,
        },
        data: expect.objectContaining({
          quantityReceived: 10,
        }),
      });
      expect(prisma.purchaseOrder.updateMany).toHaveBeenCalledWith({
        where: { id: "po-1", tenantId, deletedAt: null, status: "sent" },
        data: expect.objectContaining({
          status: "received",
        }),
      });
    });
  });
});
