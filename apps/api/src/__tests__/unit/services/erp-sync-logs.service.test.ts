/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as ErpConnectionService from "@/modules/erp/services/erp-connection.service.js";

const { mockPrisma } = vi.hoisted(() => {
  const mock: any = {
    erpConnection: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    erpSyncLog: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    erpEntityMapping: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    activityLog: {
      create: vi.fn(),
    },
  };
  mock.$transaction = vi.fn(async (arg: any) => {
    if (typeof arg === "function") {
      return arg(mock);
    }
    return Array.isArray(arg) ? Promise.all(arg) : arg;
  });
  return { mockPrisma: mock };
});

vi.mock("@pillar/database", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    generateListCacheKey: vi.fn().mockReturnValue("mock-cache-key"),
  },
}));

vi.mock("@/modules/erp/adapters/adapter-factory.js", () => ({
  createErpAdapter: vi.fn().mockReturnValue({
    testConnection: vi.fn().mockResolvedValue(true),
    getChartOfAccounts: vi.fn().mockResolvedValue([]),
  }),
}));

describe("ERP Sync Status & Connection Lifecycle Service (Phase 4.1)", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";
  const connectionId = "conn-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getSyncLogs", () => {
    it("should return NOT_FOUND error if connection does not exist for tenant", async () => {
      vi.mocked(mockPrisma.erpConnection.findFirst).mockResolvedValue(null);

      const res = await ErpConnectionService.getSyncLogs(
        connectionId,
        tenantId,
        {
          page: 1,
          limit: 10,
        },
      );

      expect(res).toEqual({ error: "NOT_FOUND" });
    });

    it("should return paginated sync logs when connection exists", async () => {
      vi.mocked(mockPrisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
      } as any);

      const logs = [
        { id: "log-1", status: "failed", errorMessage: "Rate limit exceeded" },
        { id: "log-2", status: "success", errorMessage: null },
      ];

      vi.mocked(mockPrisma.erpSyncLog.findMany).mockResolvedValue(logs as any);
      vi.mocked(mockPrisma.erpSyncLog.count).mockResolvedValue(2);

      const res = await ErpConnectionService.getSyncLogs(
        connectionId,
        tenantId,
        {
          status: "all",
          page: 1,
          limit: 10,
        },
      );

      expect(res).toEqual({
        data: {
          items: logs,
          meta: {
            page: 1,
            limit: 10,
            total: 2,
            totalPages: 1,
          },
        },
      });
    });
  });

  describe("getSyncLogById", () => {
    it("returns NOT_FOUND when sync log does not exist", async () => {
      vi.mocked(mockPrisma.erpSyncLog.findFirst).mockResolvedValue(null);

      const res = await ErpConnectionService.getSyncLogById(
        "non-existent",
        tenantId,
      );
      expect(res).toEqual({ error: "NOT_FOUND" });
    });

    it("returns sync log when found", async () => {
      const mockLog = { id: "log-1", tenantId, status: "conflict" };
      vi.mocked(mockPrisma.erpSyncLog.findFirst).mockResolvedValue(
        mockLog as any,
      );

      const res = await ErpConnectionService.getSyncLogById("log-1", tenantId);
      expect(res.data?.id).toBe("log-1");
    });
  });

  describe("retrySyncLog", () => {
    it("should return NOT_FOUND error if logId does not exist for tenant", async () => {
      vi.mocked(mockPrisma.erpSyncLog.findFirst).mockResolvedValue(null);

      const res = await ErpConnectionService.retrySyncLog(
        "invalid-log",
        tenantId,
        userId,
      );

      expect(res).toEqual({ error: "NOT_FOUND" });
    });

    it("should trigger engine sync and return updated log item on retry", async () => {
      const mockLog = {
        id: "log-1",
        tenantId,
        erpConnectionId: connectionId,
        status: "failed",
      };

      vi.mocked(mockPrisma.erpSyncLog.findFirst)
        .mockResolvedValueOnce(mockLog as any)
        .mockResolvedValueOnce({ ...mockLog, status: "success" } as any);

      vi.mocked(mockPrisma.erpConnection.findUnique).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "quickbooks_online",
      } as any);

      vi.mocked(mockPrisma.erpSyncLog.create).mockResolvedValue({
        id: "log-2",
      } as any);

      vi.mocked(mockPrisma.erpSyncLog.update).mockResolvedValue({} as any);
      vi.mocked(mockPrisma.erpConnection.update).mockResolvedValue({} as any);

      const res = await ErpConnectionService.retrySyncLog(
        "log-1",
        tenantId,
        userId,
      );

      expect(res.data).toBeDefined();
      expect(res.data?.status).toBe("success");
    });
  });

  describe("resolveSyncConflict", () => {
    it("returns NOT_FOUND if sync log does not exist", async () => {
      vi.mocked(mockPrisma.erpSyncLog.findFirst).mockResolvedValue(null);

      const res = await ErpConnectionService.resolveSyncConflict(
        "log-1",
        tenantId,
        userId,
        {
          resolutionAction: "manual_override",
          resolutionNotes: "Resolved",
        },
      );

      expect(res.error).toBe("NOT_FOUND");
    });

    it("returns NOT_A_CONFLICT if status is not conflict", async () => {
      vi.mocked(mockPrisma.erpSyncLog.findFirst).mockResolvedValue({
        id: "log-1",
        status: "success",
        tenantId,
      } as any);

      const res = await ErpConnectionService.resolveSyncConflict(
        "log-1",
        tenantId,
        userId,
        {
          resolutionAction: "manual_override",
          resolutionNotes: "Resolved",
        },
      );

      expect(res.error).toBe("NOT_A_CONFLICT");
    });

    it("resolves conflict and creates activity log", async () => {
      const mockLog = {
        id: "log-1",
        status: "conflict",
        tenantId,
        erpConnectionId: connectionId,
        entityType: "invoice",
      };

      vi.mocked(mockPrisma.erpSyncLog.findFirst).mockResolvedValue(
        mockLog as any,
      );
      vi.mocked(mockPrisma.erpSyncLog.update).mockResolvedValue({
        ...mockLog,
        status: "resolved",
      } as any);

      const res = await ErpConnectionService.resolveSyncConflict(
        "log-1",
        tenantId,
        userId,
        {
          resolutionAction: "use_pillar",
          resolutionNotes: "Pillar data takes precedence",
        },
      );

      expect(res.data?.status).toBe("resolved");
      expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "resolved_conflict",
            entityType: "erp_sync_log",
          }),
        }),
      );
    });
  });

  describe("Connection CRUD & Soft Deletion", () => {
    it("creates new connection when no duplicate exists", async () => {
      vi.mocked(mockPrisma.erpConnection.findFirst).mockResolvedValue(null);
      vi.mocked(mockPrisma.erpConnection.create).mockResolvedValue({
        id: connectionId,
        provider: "quickbooks_online",
        displayName: "QBO",
      } as any);

      const res = await ErpConnectionService.createConnection(
        tenantId,
        userId,
        {
          provider: "quickbooks_online",
          displayName: "QBO",
        },
      );

      expect(res.data?.id).toBe(connectionId);
    });

    it("reactivates connection if previously soft-deleted", async () => {
      vi.mocked(mockPrisma.erpConnection.findFirst).mockResolvedValue({
        id: "old-conn-1",
        provider: "quickbooks_online",
        deletedAt: new Date(),
      } as any);

      vi.mocked(mockPrisma.erpConnection.update).mockResolvedValue({
        id: "old-conn-1",
        provider: "quickbooks_online",
        displayName: "Reactivated QBO",
        deletedAt: null,
      } as any);

      const res = await ErpConnectionService.createConnection(
        tenantId,
        userId,
        {
          provider: "quickbooks_online",
          displayName: "Reactivated QBO",
        },
      );

      expect(res.data?.id).toBe("old-conn-1");
      expect(mockPrisma.erpConnection.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "old-conn-1" },
          data: expect.objectContaining({ deletedAt: null }),
        }),
      );
    });

    it("soft deletes connection transactionally", async () => {
      vi.mocked(mockPrisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "procore",
        displayName: "Procore Main",
        deletedAt: null,
      } as any);

      vi.mocked(mockPrisma.erpConnection.update).mockResolvedValue({
        id: connectionId,
        deletedAt: new Date(),
        status: "disconnected",
      } as any);

      const res = await ErpConnectionService.deleteConnection(
        connectionId,
        tenantId,
        userId,
      );

      expect(res.data).toBe(true);
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });
  });
});
