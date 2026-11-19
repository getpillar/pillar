/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { reconcileErpWebhook } from "@/modules/erp/services/erp-reconciliation.service.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      erpConnection: {
        findFirst: vi.fn(),
        updateMany: vi.fn(),
      },
      erpSyncLog: {
        create: vi.fn(),
      },
      erpEntityMapping: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      vendorInvoice: {
        findFirst: vi.fn(),
      },
      expense: {
        findFirst: vi.fn(),
      },
      purchaseOrder: {
        findFirst: vi.fn(),
      },
    },
  };
});

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    del: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("ERP Reconciliation Service (GAP-03: Real Entity Reconciliation & Truthful Status)", () => {
  const tenantId = "tenant-test-123";
  const connectionId = "conn-test-456";

  const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  } as any;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Connection Resolution", () => {
    it("skips reconciliation and returns skipped status when no connection exists", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue(null);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "invoice",
          externalId: "inv-1",
        },
        mockLogger,
      );

      expect(result.success).toBe(false);
      expect(result.status).toBe("skipped");
      expect(result.errorCode).toBe("CONNECTION_NOT_FOUND");
      expect(prisma.erpConnection.updateMany).not.toHaveBeenCalled();
      expect(prisma.erpSyncLog.create).not.toHaveBeenCalled();
    });
  });

  describe("Provider Adapter Capability Check", () => {
    it("flags PROVIDER_NOT_IMPLEMENTED and updates lastSyncStatus to failed when provider adapter is not implemented", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "sage_300",
        displayName: "Sage 300 ERP",
        status: "connected",
        lastSyncErrorCount: 2,
      } as any);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "sage_300",
          entityType: "invoice",
          externalId: "sage-inv-99",
        },
        mockLogger,
      );

      expect(result.success).toBe(false);
      expect(result.status).toBe("failed");
      expect(result.errorCode).toBe("PROVIDER_NOT_IMPLEMENTED");

      // Verifies sync log recorded the real failure with diagnostics
      expect(prisma.erpSyncLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          status: "failed",
          errorCode: "PROVIDER_NOT_IMPLEMENTED",
          errorMessage: expect.stringContaining(
            "sage_300 is not fully implemented yet",
          ),
        }),
      });

      // Verifies connection is marked as failed, NOT falsely reported as success
      expect(prisma.erpConnection.updateMany).toHaveBeenCalledWith({
        where: { id: connectionId, tenantId },
        data: expect.objectContaining({
          lastSyncStatus: "failed",
          lastSyncErrorCount: 3,
        }),
      });

      // Verifies caches invalidated
      expect(cacheService.del).toHaveBeenCalledWith(
        `erp-connection:${tenantId}:${connectionId}`,
      );
    });

    it("flags PROVIDER_NOT_IMPLEMENTED for Procore provider", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "procore",
        displayName: "Procore Financials",
        status: "connected",
        lastSyncErrorCount: 0,
      } as any);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "procore",
          entityType: "invoice",
          externalId: "procore-inv-1",
        },
        mockLogger,
      );

      expect(result.success).toBe(false);
      expect(result.status).toBe("failed");
      expect(result.errorCode).toBe("PROVIDER_NOT_IMPLEMENTED");
      expect(prisma.erpConnection.updateMany).toHaveBeenCalledWith({
        where: { id: connectionId, tenantId },
        data: expect.objectContaining({
          lastSyncStatus: "failed",
          lastSyncErrorCount: 1,
        }),
      });
    });
  });

  describe("Entity Type Support", () => {
    it("flags UNSUPPORTED_ENTITY_TYPE when an invalid entity type is provided", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "quickbooks_online",
        displayName: "QB Online",
        status: "connected",
        lastSyncErrorCount: 0,
      } as any);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "unsupported_entity_xyz",
          externalId: "ext-123",
        },
        mockLogger,
      );

      expect(result.success).toBe(false);
      expect(result.status).toBe("failed");
      expect(result.errorCode).toBe("UNSUPPORTED_ENTITY_TYPE");

      expect(prisma.erpSyncLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          status: "failed",
          errorCode: "UNSUPPORTED_ENTITY_TYPE",
        }),
      });

      expect(prisma.erpConnection.updateMany).toHaveBeenCalledWith({
        where: { id: connectionId, tenantId },
        data: expect.objectContaining({
          lastSyncStatus: "partial",
          lastSyncErrorCount: 1,
        }),
      });
    });
  });

  describe("Invoice Reconciliation", () => {
    beforeEach(() => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "quickbooks_online",
        displayName: "QB Online",
        status: "connected",
        lastSyncErrorCount: 0,
        lastSyncItemCount: 10,
      } as any);
    });

    it("successfully verifies existing entity mapping for invoice", async () => {
      vi.mocked(prisma.erpEntityMapping.findFirst).mockResolvedValue({
        id: "map-inv-1",
        tenantId,
        erpConnectionId: connectionId,
        entityType: "invoice",
        internalId: "internal-inv-uuid",
        externalId: "QB-INV-100",
      } as any);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "invoice",
          externalId: "QB-INV-100",
          eventCount: 1,
        },
        mockLogger,
      );

      expect(result.success).toBe(true);
      expect(result.status).toBe("success");
      expect(result.mappedEntityId).toBe("internal-inv-uuid");

      expect(prisma.erpEntityMapping.update).toHaveBeenCalledWith({
        where: { id: "map-inv-1" },
        data: expect.objectContaining({ lastSyncedAt: expect.any(Date) }),
      });

      expect(prisma.erpSyncLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          entityType: "invoice",
          entityId: "internal-inv-uuid",
          externalId: "QB-INV-100",
          status: "success",
        }),
      });

      expect(prisma.erpConnection.updateMany).toHaveBeenCalledWith({
        where: { id: connectionId, tenantId },
        data: expect.objectContaining({
          lastSyncStatus: "success",
          lastSyncItemCount: 1,
        }),
      });
    });

    it("auto-discovers unmapped invoice by invoiceNumber and creates mapping", async () => {
      vi.mocked(prisma.erpEntityMapping.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.vendorInvoice.findFirst).mockResolvedValue({
        id: "newly-discovered-inv",
        tenantId,
        invoiceNumber: "INV-2026-001",
      } as any);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "invoice",
          externalId: "INV-2026-001",
          eventCount: 1,
        },
        mockLogger,
      );

      expect(result.success).toBe(true);
      expect(result.status).toBe("success");
      expect(result.mappedEntityId).toBe("newly-discovered-inv");

      expect(prisma.erpEntityMapping.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          entityType: "invoice",
          internalId: "newly-discovered-inv",
          externalId: "INV-2026-001",
          externalRef: "INV-2026-001",
        }),
      });

      expect(prisma.erpSyncLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          status: "success",
          entityId: "newly-discovered-inv",
        }),
      });
    });

    it("flags conflict with missing_mapping when invoice cannot be found in Pillar", async () => {
      vi.mocked(prisma.erpEntityMapping.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.vendorInvoice.findFirst).mockResolvedValue(null);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "invoice",
          externalId: "UNKNOWN-INV-999",
        },
        mockLogger,
      );

      expect(result.success).toBe(false);
      expect(result.status).toBe("partial");
      expect(result.errorCode).toBe("MISSING_MAPPING");

      expect(prisma.erpSyncLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          entityType: "invoice",
          status: "conflict",
          conflictType: "missing_mapping",
          conflictDetails: expect.objectContaining({
            externalId: "UNKNOWN-INV-999",
            entityType: "invoice",
          }),
        }),
      });

      expect(prisma.erpConnection.updateMany).toHaveBeenCalledWith({
        where: { id: connectionId, tenantId },
        data: expect.objectContaining({
          lastSyncStatus: "partial",
          lastSyncErrorCount: 1,
        }),
      });
    });
  });

  describe("Expense & PO Reconciliation", () => {
    beforeEach(() => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "quickbooks_online",
        displayName: "QB Online",
        status: "connected",
        lastSyncErrorCount: 0,
      } as any);
    });

    it("auto-discovers unmapped purchase order by poNumber", async () => {
      vi.mocked(prisma.erpEntityMapping.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-uuid-1",
        tenantId,
        poNumber: "PO-500",
      } as any);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "purchase_order",
          externalId: "PO-500",
        },
        mockLogger,
      );

      expect(result.success).toBe(true);
      expect(result.status).toBe("success");
      expect(result.mappedEntityId).toBe("po-uuid-1");

      expect(prisma.erpEntityMapping.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          entityType: "purchase_order",
          internalId: "po-uuid-1",
          externalId: "PO-500",
        }),
      });
    });

    it("auto-discovers unmapped expense by id", async () => {
      vi.mocked(prisma.erpEntityMapping.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: "exp-uuid-1",
        tenantId,
        vendor: "Home Depot",
      } as any);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "expense",
          externalId: "exp-uuid-1",
        },
        mockLogger,
      );

      expect(result.success).toBe(true);
      expect(result.status).toBe("success");
      expect(result.mappedEntityId).toBe("exp-uuid-1");
    });
  });

  describe("Chart of Accounts Reconciliation", () => {
    it("reconciles chart of accounts successfully", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "quickbooks_online",
        displayName: "QB Online",
        status: "connected",
        lastSyncErrorCount: 0,
      } as any);

      const result = await reconcileErpWebhook(
        {
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "account",
        },
        mockLogger,
      );

      expect(result.success).toBe(true);
      expect(result.status).toBe("success");
      expect(result.message).toContain("accounts verified");
      expect(prisma.erpSyncLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          entityType: "account",
          status: "success",
        }),
      });
    });
  });
});
