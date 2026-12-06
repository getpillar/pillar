import { describe, it, expect, vi, beforeEach } from "vitest";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { AuditArchivalService } from "../../../modules/audit/services/audit-archival.service.js";
import { storageService } from "../../../common/services/storage.service.js";
import type { PrismaClient } from "@pillar/database";

const gunzip = promisify(zlib.gunzip);

describe("AuditArchivalService (STG-1)", () => {
  let mockPrisma: {
    systemAuditLog: {
      findMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    tenant: {
      findMany: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockPrisma = {
      systemAuditLog: {
        findMany: vi.fn(),
        count: vi.fn(),
        deleteMany: vi.fn(),
      },
      tenant: {
        findMany: vi.fn(),
      },
    };

    vi.spyOn(storageService, "saveArchiveBuffer").mockResolvedValue({
      storagePath: "archives/audit/tenant-1/2026/09/audit_test.json.gz",
      sizeBytes: 1024,
    });
    vi.spyOn(storageService, "fileExists").mockResolvedValue(true);
  });

  describe("archiveTenantAuditLogs", () => {
    it("should return zero counts when no audit records are older than cutoff date", async () => {
      mockPrisma.systemAuditLog.findMany.mockResolvedValue([]);

      const result = await AuditArchivalService.archiveTenantAuditLogs(
        "tenant-1",
        { retentionDays: 90 },
        mockPrisma as unknown as PrismaClient,
      );

      expect(result.archivedCount).toBe(0);
      expect(result.prunedCount).toBe(0);
      expect(result.archiveFiles).toHaveLength(0);
      expect(storageService.saveArchiveBuffer).not.toHaveBeenCalled();
      expect(mockPrisma.systemAuditLog.deleteMany).not.toHaveBeenCalled();
    });

    it("should archive and prune records older than retention threshold", async () => {
      const oldDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000); // 100 days old
      const mockLogs = [
        {
          id: "log-1",
          tenantId: "tenant-1",
          userId: "user-1",
          action: "update",
          model: "Expense",
          recordId: "exp-1",
          oldData: { amount: 100 },
          newData: { amount: 150 },
          createdAt: oldDate,
        },
        {
          id: "log-2",
          tenantId: "tenant-1",
          userId: "user-2",
          action: "delete",
          model: "Task",
          recordId: "task-5",
          oldData: { name: "Excavation" },
          newData: null,
          createdAt: oldDate,
        },
      ];

      // First call returns logs, second call returns empty (batch finished)
      mockPrisma.systemAuditLog.findMany
        .mockResolvedValueOnce(mockLogs)
        .mockResolvedValueOnce([]);

      mockPrisma.systemAuditLog.deleteMany.mockResolvedValue({ count: 2 });

      let capturedBuffer: Buffer | null = null;
      vi.spyOn(storageService, "saveArchiveBuffer").mockImplementation(
        async (storagePath, buffer) => {
          capturedBuffer = buffer;
          return { storagePath, sizeBytes: buffer.length };
        },
      );

      const result = await AuditArchivalService.archiveTenantAuditLogs(
        "tenant-1",
        { retentionDays: 90 },
        mockPrisma as unknown as PrismaClient,
      );

      expect(result.archivedCount).toBe(2);
      expect(result.prunedCount).toBe(2);
      expect(result.archiveFiles).toHaveLength(1);
      expect(storageService.saveArchiveBuffer).toHaveBeenCalledTimes(1);

      // Verify deletion was strictly scoped to exact IDs and tenant
      expect(mockPrisma.systemAuditLog.deleteMany).toHaveBeenCalledWith({
        where: {
          id: { in: ["log-1", "log-2"] },
          tenantId: "tenant-1",
        },
      });

      // Decompress and verify content integrity
      expect(capturedBuffer).not.toBeNull();
      const decompressed = await gunzip(capturedBuffer!);
      const parsed = JSON.parse(decompressed.toString("utf8"));
      expect(parsed.version).toBe("1.1");
      expect(parsed.tenantId).toBe("tenant-1");
      expect(parsed.records).toHaveLength(2);
      expect(parsed.records[0].id).toBe("log-1");
      expect(parsed.records[0].model).toBe("Expense");
      expect(parsed.records[1].id).toBe("log-2");
    });

    it("should enforce S3 WORM Object Lock options, package chainRange, and authorize trigger-guarded deletion in tx (SEC-09)", async () => {
      const oldDate = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);
      const mockTxExecuteRaw = vi.fn().mockResolvedValue(1);
      const mockTxDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
      const txDb = {
        ...mockPrisma,
        $transaction: vi.fn(
          async (
            cb: (tx: {
              $executeRaw: typeof mockTxExecuteRaw;
              systemAuditLog: { deleteMany: typeof mockTxDeleteMany };
            }) => Promise<unknown>,
          ) =>
            cb({
              $executeRaw: mockTxExecuteRaw,
              systemAuditLog: { deleteMany: mockTxDeleteMany },
            }),
        ),
      };

      mockPrisma.systemAuditLog.findMany.mockResolvedValueOnce([
        {
          id: "log-worm-1",
          tenantId: "tenant-1",
          userId: "user-1",
          action: "create",
          model: "PaymentApplication",
          recordId: "pa-1",
          oldData: null,
          newData: { total: 50000 },
          prevHash: "0".repeat(64),
          entryHash: "a".repeat(64),
          createdAt: oldDate,
        },
      ]);

      let capturedBuffer: Buffer | null = null;
      let capturedOptions: Record<string, unknown> | undefined;
      vi.spyOn(storageService, "saveArchiveBuffer").mockImplementation(
        async (storagePath, buffer, _mime, opts) => {
          capturedBuffer = buffer;
          capturedOptions = opts as Record<string, unknown>;
          return {
            storagePath,
            sizeBytes: buffer.length,
            wormLocked: true,
          };
        },
      );

      const result = await AuditArchivalService.archiveTenantAuditLogs(
        "tenant-1",
        {
          retentionDays: 90,
          wormEnabled: true,
          wormLockMode: "COMPLIANCE",
          wormRetentionDays: 2555,
        },
        txDb as unknown as PrismaClient,
      );

      expect(result.wormEnabled).toBe(true);
      expect(result.wormLockMode).toBe("COMPLIANCE");
      expect(result.wormRetainUntilDate).toBeInstanceOf(Date);
      expect(capturedOptions?.objectLockMode).toBe("COMPLIANCE");
      expect(capturedOptions?.objectLockRetainUntilDate).toBeInstanceOf(Date);
      expect(typeof capturedOptions?.sha256Base64).toBe("string");

      // Verify transaction authorized PostgreSQL immutability trigger before deleteMany
      expect(txDb.$transaction).toHaveBeenCalledTimes(1);
      expect(mockTxExecuteRaw).toHaveBeenCalledTimes(1);
      expect(mockTxDeleteMany).toHaveBeenCalledWith({
        where: { id: { in: ["log-worm-1"] }, tenantId: "tenant-1" },
      });

      const parsed = JSON.parse(
        (await gunzip(capturedBuffer!)).toString("utf8"),
      );
      expect(parsed.chainRange).toEqual({
        startPrevHash: "0".repeat(64),
        endEntryHash: "a".repeat(64),
      });
      expect(parsed.wormPolicy.mode).toBe("COMPLIANCE");
      expect(parsed.wormPolicy.retentionDays).toBe(2555);
      expect(parsed.records[0].entryHash).toBe("a".repeat(64));
    });

    it("should abort deletion if storage verification fails", async () => {
      const oldDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
      mockPrisma.systemAuditLog.findMany.mockResolvedValueOnce([
        {
          id: "log-critical",
          tenantId: "tenant-1",
          userId: "user-1",
          action: "create",
          model: "Payment",
          recordId: "pay-1",
          oldData: null,
          newData: { amount: 5000 },
          createdAt: oldDate,
        },
      ]);

      // Storage reports file not found after save
      vi.spyOn(storageService, "fileExists").mockResolvedValue(false);

      await expect(
        AuditArchivalService.archiveTenantAuditLogs(
          "tenant-1",
          { retentionDays: 90 },
          mockPrisma as unknown as PrismaClient,
        ),
      ).rejects.toThrow("ARCHIVAL_STORAGE_VERIFICATION_FAILED");

      // Verify records were NEVER deleted from DB
      expect(mockPrisma.systemAuditLog.deleteMany).not.toHaveBeenCalled();
    });

    it("should support dryRun mode without modifying DB or writing files", async () => {
      const oldDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
      mockPrisma.systemAuditLog.findMany.mockResolvedValueOnce([
        {
          id: "log-preview",
          tenantId: "tenant-1",
          createdAt: oldDate,
        },
      ]);
      mockPrisma.systemAuditLog.count.mockResolvedValue(42);

      const result = await AuditArchivalService.archiveTenantAuditLogs(
        "tenant-1",
        { retentionDays: 90, dryRun: true },
        mockPrisma as unknown as PrismaClient,
      );

      expect(result.dryRun).toBe(true);
      expect(result.archivedCount).toBe(42);
      expect(result.prunedCount).toBe(42);
      expect(storageService.saveArchiveBuffer).not.toHaveBeenCalled();
      expect(mockPrisma.systemAuditLog.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe("archiveAllTenantsAuditLogs", () => {
    it("should iterate across all tenants with error isolation", async () => {
      mockPrisma.tenant.findMany.mockResolvedValue([
        { id: "tenant-a" },
        { id: "tenant-b" },
      ]);

      const oldDate = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);

      // tenant-a has 1 log (1 < batchSize, so loop breaks after 1 call)
      mockPrisma.systemAuditLog.findMany
        .mockResolvedValueOnce([
          {
            id: "log-a1",
            tenantId: "tenant-a",
            createdAt: oldDate,
          },
        ])
        // tenant-b throws an unexpected error
        .mockRejectedValueOnce(new Error("Database connection glitch"));

      mockPrisma.systemAuditLog.deleteMany.mockResolvedValue({ count: 1 });

      const summary = await AuditArchivalService.archiveAllTenantsAuditLogs(
        mockPrisma as unknown as PrismaClient,
        { retentionDays: 90 },
      );

      expect(summary.totalTenants).toBe(2);
      expect(summary.processedTenants).toBe(1);
      expect(summary.failedTenants).toBe(1);
      expect(summary.totalArchived).toBe(1);
      expect(summary.totalPruned).toBe(1);
      expect(summary.results).toHaveLength(1);
      expect(summary.results[0]?.tenantId).toBe("tenant-a");
    });

    it("should respect bounded concurrency option and aggregate metrics across multiple tenants", async () => {
      mockPrisma.tenant.findMany.mockResolvedValue([
        { id: "tenant-1" },
        { id: "tenant-2" },
        { id: "tenant-3" },
      ]);

      const oldDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
      mockPrisma.systemAuditLog.findMany.mockResolvedValue([
        { id: "log-1", tenantId: "tenant-1", createdAt: oldDate },
      ]);
      mockPrisma.systemAuditLog.deleteMany.mockResolvedValue({ count: 1 });

      const summary = await AuditArchivalService.archiveAllTenantsAuditLogs(
        mockPrisma as unknown as PrismaClient,
        { retentionDays: 90, concurrency: 2 },
      );

      expect(summary.totalTenants).toBe(3);
      expect(summary.processedTenants).toBe(3);
      expect(summary.failedTenants).toBe(0);
      expect(summary.totalArchived).toBe(3);
      expect(summary.totalPruned).toBe(3);
      expect(summary.results).toHaveLength(3);
    });
  });
});
