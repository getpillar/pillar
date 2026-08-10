/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as ErpConnectionService from "@/modules/erp/services/erp-connection.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    erpConnection: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    erpSyncLog: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/modules/erp/adapters/adapter-factory.js", () => ({
  createErpAdapter: vi.fn().mockReturnValue({
    testConnection: vi.fn().mockResolvedValue(true),
    getChartOfAccounts: vi.fn().mockResolvedValue([]),
  }),
}));

describe("ERP Sync Status & Log Retry Service", () => {
  const tenantId = "tenant-1";
  const connectionId = "conn-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getSyncLogs", () => {
    it("should return NOT_FOUND error if connection does not exist for tenant", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue(null);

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
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
      } as any);

      const logs = [
        { id: "log-1", status: "failed", errorMessage: "Rate limit exceeded" },
        { id: "log-2", status: "success", errorMessage: null },
      ];

      vi.mocked(prisma.erpSyncLog.findMany).mockResolvedValue(logs as any);
      vi.mocked(prisma.erpSyncLog.count).mockResolvedValue(2);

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

  describe("retrySyncLog", () => {
    it("should return NOT_FOUND error if logId does not exist for tenant", async () => {
      vi.mocked(prisma.erpSyncLog.findFirst).mockResolvedValue(null);

      const res = await ErpConnectionService.retrySyncLog(
        "invalid-log",
        tenantId,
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

      vi.mocked(prisma.erpSyncLog.findFirst)
        .mockResolvedValueOnce(mockLog as any)
        .mockResolvedValueOnce({ ...mockLog, status: "success" } as any);

      vi.mocked(prisma.erpConnection.findUnique).mockResolvedValue({
        id: connectionId,
        tenantId,
        provider: "quickbooks_online",
      } as any);

      vi.mocked(prisma.erpSyncLog.create).mockResolvedValue({
        id: "log-2",
      } as any);

      vi.mocked(prisma.erpSyncLog.update).mockResolvedValue({} as any);
      vi.mocked(prisma.erpConnection.update).mockResolvedValue({} as any);

      const res = await ErpConnectionService.retrySyncLog("log-1", tenantId);

      expect(res.data).toBeDefined();
      expect(res.data?.status).toBe("success");
    });
  });
});
