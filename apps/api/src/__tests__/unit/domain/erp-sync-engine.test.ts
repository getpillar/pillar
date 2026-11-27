/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ErpSyncEngine } from "@/modules/erp/domain/sync.engine.js";
import { createErpAdapter } from "@/modules/erp/adapters/adapter-factory.js";

vi.mock("@/modules/erp/adapters/adapter-factory.js", () => ({
  createErpAdapter: vi.fn(),
  UnsupportedErpProviderError: class extends Error {},
}));

describe("ErpSyncEngine Unit Tests", () => {
  const mockTenantId = "tenant-1";
  const mockConnectionId = "conn-1";

  let mockPrisma: any;
  let mockAdapter: any;
  let baseConnection: any;

  beforeEach(() => {
    vi.clearAllMocks();

    baseConnection = {
      id: mockConnectionId,
      tenantId: mockTenantId,
      provider: "quickbooks_online",
      displayName: "QBO Prod",
      status: "connected",
      syncConfig: {
        syncExpenses: true,
        syncPurchaseOrders: true,
        syncDirection: "bidirectional",
      },
      lastSyncAt: new Date("2026-05-01"),
      lastSyncStatus: "success",
      lastSyncItemCount: 10,
      lastSyncErrorCount: 0,
      deletedAt: null,
    };

    mockAdapter = {
      testConnection: vi.fn().mockResolvedValue(true),
      refreshAuth: vi.fn().mockResolvedValue(undefined),
      getChartOfAccounts: vi.fn().mockResolvedValue([
        { id: "101", name: "Checking", type: "Bank" },
        { id: "501", name: "Materials", type: "Expense" },
      ]),
      pushExpense: vi.fn().mockResolvedValue("qb-exp-123"),
      pullExpenses: vi
        .fn()
        .mockResolvedValue([
          { id: "qb-exp-pulled-1", amount: 150, category: "Tools" },
        ]),
      pushPurchaseOrder: vi.fn().mockResolvedValue("qb-po-456"),
      pullPurchaseOrders: vi
        .fn()
        .mockResolvedValue([
          { id: "qb-po-pulled-1", total: 1200, status: "Open" },
        ]),
      pushBudgetItem: vi.fn().mockResolvedValue("qb-acc-789"),
    };

    vi.mocked(createErpAdapter).mockReturnValue(mockAdapter);

    mockPrisma = {
      erpConnection: {
        findFirst: vi.fn().mockResolvedValue(baseConnection),
        update: vi.fn().mockResolvedValue(baseConnection),
      },
      erpSyncLog: {
        create: vi
          .fn()
          .mockResolvedValue({ id: "log-1", status: "in_progress" }),
        update: vi.fn().mockResolvedValue({ id: "log-1", status: "success" }),
      },
      erpEntityMapping: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: "map-1" }),
      },
      expense: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "exp-1",
            amount: 500,
            vendor: "Acme Lumber",
            description: "Framing lumber",
            expenseDate: new Date(),
          },
        ]),
      },
      purchaseOrder: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "po-1",
            poNumber: "PO-001",
            totalAmount: 3500,
            vendorName: "Steel Pro",
            orderDate: new Date(),
          },
        ]),
      },
    };
  });

  it("throws error when connection is not found", async () => {
    vi.mocked(mockPrisma.erpConnection.findFirst).mockResolvedValue(null);
    const engine = new ErpSyncEngine(mockPrisma);

    await expect(
      engine.syncConnection("missing-conn", mockTenantId),
    ).rejects.toThrow("Connection missing-conn not found");
  });

  it("executes full bidirectional sync pipeline successfully", async () => {
    const engine = new ErpSyncEngine(mockPrisma);
    const result = await engine.syncConnection(mockConnectionId, mockTenantId);

    expect(result.success).toBe(true);
    expect(result.errorCount).toBe(0);
    // Synced: 1 accounts stage + 1 pushed expense + 1 pulled expense + 1 pushed PO + 1 pulled PO = 5 items
    expect(result.itemCount).toBe(5);

    expect(mockAdapter.refreshAuth).toHaveBeenCalled();
    expect(mockAdapter.testConnection).toHaveBeenCalled();
    expect(mockAdapter.getChartOfAccounts).toHaveBeenCalled();

    // Verify Expense push & mapping
    expect(mockAdapter.pushExpense).toHaveBeenCalledWith(
      expect.objectContaining({ id: "exp-1" }),
    );
    expect(mockPrisma.erpEntityMapping.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: mockTenantId,
        erpConnectionId: mockConnectionId,
        entityType: "expense",
        internalId: "exp-1",
        externalId: "qb-exp-123",
      }),
    });

    // Verify PO push & mapping
    expect(mockAdapter.pushPurchaseOrder).toHaveBeenCalledWith(
      expect.objectContaining({ id: "po-1" }),
    );
    expect(mockPrisma.erpEntityMapping.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: mockTenantId,
        erpConnectionId: mockConnectionId,
        entityType: "purchase_order",
        internalId: "po-1",
        externalId: "qb-po-456",
      }),
    });

    // Verify Sync Log update
    expect(mockPrisma.erpSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "log-1" },
        data: expect.objectContaining({
          status: "success",
          completedAt: expect.any(Date),
        }),
      }),
    );

    // Verify Connection update
    expect(mockPrisma.erpConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: mockConnectionId },
        data: expect.objectContaining({
          status: "connected",
          lastSyncStatus: "success",
          lastSyncItemCount: 5,
          lastSyncErrorCount: 0,
        }),
      }),
    );
  });

  it("handles connectivity failure by failing log and updating connection error count", async () => {
    mockAdapter.testConnection.mockResolvedValue(false);
    const engine = new ErpSyncEngine(mockPrisma);

    await expect(
      engine.syncConnection(mockConnectionId, mockTenantId),
    ).rejects.toThrow("ERP provider connection test returned false");

    expect(mockPrisma.erpSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "log-1" },
        data: expect.objectContaining({
          status: "failed",
          errorMessage: expect.stringContaining("test returned false"),
        }),
      }),
    );

    expect(mockPrisma.erpConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: mockConnectionId },
        data: expect.objectContaining({
          lastSyncStatus: "failed",
          lastSyncErrorCount: 1,
        }),
      }),
    );
  });

  it("handles partial failure gracefully when an expense push fails", async () => {
    mockAdapter.pushExpense.mockRejectedValue(
      new Error("Intuit validation error: Account does not exist"),
    );

    const engine = new ErpSyncEngine(mockPrisma);
    const result = await engine.syncConnection(mockConnectionId, mockTenantId);

    expect(result.success).toBe(true); // Partial sync is considered non-fatal
    expect(result.errorCount).toBe(1);
    expect(result.itemCount).toBe(4); // Other 4 synced items succeeded
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("Account does not exist");

    expect(mockPrisma.erpSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "log-1" },
        data: expect.objectContaining({
          status: "partial",
          errorMessage: expect.stringContaining("Account does not exist"),
        }),
      }),
    );

    expect(mockPrisma.erpConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: mockConnectionId },
        data: expect.objectContaining({
          lastSyncStatus: "partial",
          lastSyncErrorCount: 1,
        }),
      }),
    );
  });

  describe("Sync configuration and direction filtering", () => {
    it("respects direction: 'pull' by skipping push operations", async () => {
      const engine = new ErpSyncEngine(mockPrisma);
      await engine.syncConnection(mockConnectionId, mockTenantId, {
        direction: "pull",
      });

      expect(mockAdapter.pushExpense).not.toHaveBeenCalled();
      expect(mockAdapter.pushPurchaseOrder).not.toHaveBeenCalled();
      expect(mockAdapter.pullExpenses).toHaveBeenCalled();
      expect(mockAdapter.pullPurchaseOrders).toHaveBeenCalled();
    });

    it("respects direction: 'push' by skipping pull operations", async () => {
      const engine = new ErpSyncEngine(mockPrisma);
      await engine.syncConnection(mockConnectionId, mockTenantId, {
        direction: "push",
      });

      expect(mockAdapter.pushExpense).toHaveBeenCalled();
      expect(mockAdapter.pushPurchaseOrder).toHaveBeenCalled();
      expect(mockAdapter.pullExpenses).not.toHaveBeenCalled();
      expect(mockAdapter.pullPurchaseOrders).not.toHaveBeenCalled();
    });

    it("respects syncExpenses: false by skipping expense sync completely", async () => {
      const engine = new ErpSyncEngine(mockPrisma);
      await engine.syncConnection(mockConnectionId, mockTenantId, {
        syncExpenses: false,
      });

      expect(mockAdapter.pushExpense).not.toHaveBeenCalled();
      expect(mockAdapter.pullExpenses).not.toHaveBeenCalled();
      expect(mockAdapter.pushPurchaseOrder).toHaveBeenCalled();
      expect(mockAdapter.pullPurchaseOrders).toHaveBeenCalled();
    });

    it("respects syncPurchaseOrders: false by skipping PO sync completely", async () => {
      const engine = new ErpSyncEngine(mockPrisma);
      await engine.syncConnection(mockConnectionId, mockTenantId, {
        syncPurchaseOrders: false,
      });

      expect(mockAdapter.pushExpense).toHaveBeenCalled();
      expect(mockAdapter.pullExpenses).toHaveBeenCalled();
      expect(mockAdapter.pushPurchaseOrder).not.toHaveBeenCalled();
      expect(mockAdapter.pullPurchaseOrders).not.toHaveBeenCalled();
    });
  });
});
