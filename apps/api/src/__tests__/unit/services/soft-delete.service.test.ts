/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  deleteRFI,
  getRFIs,
  getRFIById,
} from "@/modules/rfis/services/rfi.service.js";
import {
  deleteFuelLog,
  getEquipmentFuelLogs,
  getProjectFuelLogs,
  getEquipmentFuelSummary,
} from "@/modules/equipment/services/fuel-log.service.js";
import {
  deleteMileageLog,
  getEquipmentMileageLogs,
  getProjectMileageLogs,
  getYearlyMileageSummary,
} from "@/modules/equipment/services/mileage-log.service.js";
import {
  deleteVersion,
  getVersions,
} from "@/modules/documents/services/document-version.service.js";
import {
  deleteDocument,
  getDocuments,
} from "@/modules/documents/services/document.service.js";
import { cacheService } from "@/plugins/cache.plugin.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    rFI: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    fuelLog: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    mileageLog: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    document: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    documentVersion: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    activityLog: {
      create: vi.fn(),
    },
  },
  runInTransaction: vi
    .fn()
    .mockImplementation(async (callback: (tx: any) => Promise<unknown>) => {
      return callback(prisma);
    }),
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    generateListCacheKey: vi.fn().mockReturnValue("cache-key"),
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("Soft-Delete Verification Suite (Rank 3 — Auditable Construction Records)", () => {
  const tenantId = "tenant-soft-delete-123";
  const projectId = "proj-456";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("RFI Soft Delete & Filtering", () => {
    it("soft-deletes a draft RFI by setting deletedAt timestamp instead of hard deleting", async () => {
      vi.mocked(prisma.rFI.findFirst).mockResolvedValue({
        id: "rfi-1",
        tenantId,
        status: "draft",
        deletedAt: null,
      } as any);

      vi.mocked(prisma.rFI.updateMany).mockResolvedValue({ count: 1 });

      const result = await deleteRFI("rfi-1", tenantId);
      expect(result).toEqual({ data: true });

      expect(prisma.rFI.updateMany).toHaveBeenCalledWith({
        where: { id: "rfi-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it("filters out soft-deleted records when listing RFIs", async () => {
      vi.mocked(prisma.rFI.findMany).mockResolvedValue([]);

      await getRFIs({ projectId, tenantId });

      expect(prisma.rFI.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
          }),
        }),
      );
    });

    it("filters out soft-deleted records when fetching RFI by ID", async () => {
      vi.mocked(prisma.rFI.findFirst).mockResolvedValue(null);

      const result = await getRFIById("rfi-1", tenantId);
      expect(result).toEqual({ error: "NOT_FOUND" });

      expect(prisma.rFI.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "rfi-1", tenantId, deletedAt: null },
        }),
      );
    });
  });

  describe("FuelLog Soft Delete & Filtering", () => {
    it("soft-deletes a fuel log by setting deletedAt timestamp", async () => {
      vi.mocked(prisma.fuelLog.updateMany).mockResolvedValue({ count: 1 });

      const result = await deleteFuelLog("fuel-1", tenantId);
      expect(result).toEqual({ data: true });

      expect(prisma.fuelLog.updateMany).toHaveBeenCalledWith({
        where: { id: "fuel-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it("filters out soft-deleted fuel logs in equipment list and count", async () => {
      vi.mocked(prisma.fuelLog.findMany).mockResolvedValue([]);
      vi.mocked(prisma.fuelLog.count).mockResolvedValue(0);

      await getEquipmentFuelLogs("equip-1", tenantId, { page: 1, limit: 20 });

      expect(prisma.fuelLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            equipmentId: "equip-1",
            tenantId,
            deletedAt: null,
          }),
        }),
      );
      expect(prisma.fuelLog.count).toHaveBeenCalledWith({
        where: expect.objectContaining({
          equipmentId: "equip-1",
          tenantId,
          deletedAt: null,
        }),
      });
    });

    it("filters out soft-deleted fuel logs in project fuel logs", async () => {
      vi.mocked(prisma.fuelLog.findMany).mockResolvedValue([]);
      vi.mocked(prisma.fuelLog.count).mockResolvedValue(0);

      await getProjectFuelLogs("proj-1", tenantId, { page: 1, limit: 20 });

      expect(prisma.fuelLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId,
            deletedAt: null,
          }),
        }),
      );
    });

    it("filters out soft-deleted fuel logs in summary calculations", async () => {
      vi.mocked(prisma.fuelLog.findMany).mockResolvedValue([]);

      await getEquipmentFuelSummary("equip-1", tenantId);

      expect(prisma.fuelLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { equipmentId: "equip-1", tenantId, deletedAt: null },
        }),
      );
    });
  });

  describe("MileageLog Soft Delete & Filtering", () => {
    it("soft-deletes a mileage log by setting deletedAt timestamp", async () => {
      vi.mocked(prisma.mileageLog.updateMany).mockResolvedValue({ count: 1 });

      const result = await deleteMileageLog("mileage-1", tenantId);
      expect(result).toEqual({ data: true });

      expect(prisma.mileageLog.updateMany).toHaveBeenCalledWith({
        where: { id: "mileage-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it("filters out soft-deleted mileage logs in equipment list and count", async () => {
      vi.mocked(prisma.mileageLog.findMany).mockResolvedValue([]);
      vi.mocked(prisma.mileageLog.count).mockResolvedValue(0);

      await getEquipmentMileageLogs("equip-1", tenantId, {
        page: 1,
        limit: 20,
      });

      expect(prisma.mileageLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            equipmentId: "equip-1",
            tenantId,
            deletedAt: null,
          }),
        }),
      );
      expect(prisma.mileageLog.count).toHaveBeenCalledWith({
        where: expect.objectContaining({
          equipmentId: "equip-1",
          tenantId,
          deletedAt: null,
        }),
      });
    });

    it("filters out soft-deleted mileage logs in project mileage logs", async () => {
      vi.mocked(prisma.mileageLog.findMany).mockResolvedValue([]);
      vi.mocked(prisma.mileageLog.count).mockResolvedValue(0);

      await getProjectMileageLogs("proj-1", tenantId, { page: 1, limit: 20 });

      expect(prisma.mileageLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId,
            deletedAt: null,
          }),
        }),
      );
    });

    it("filters out soft-deleted mileage logs in yearly IRS summary", async () => {
      vi.mocked(prisma.mileageLog.findMany).mockResolvedValue([]);

      await getYearlyMileageSummary(2026, tenantId);

      expect(prisma.mileageLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("DocumentVersion Soft Delete & Filtering", () => {
    it("soft-deletes a document version by setting deletedAt timestamp", async () => {
      vi.mocked(prisma.documentVersion.findFirst).mockResolvedValue({
        id: "ver-1",
        tenantId,
        deletedAt: null,
      } as any);

      vi.mocked(prisma.documentVersion.updateMany).mockResolvedValue({
        count: 1,
      });

      const result = await deleteVersion("ver-1", tenantId);
      expect(result).toEqual({ data: true });

      expect(prisma.documentVersion.updateMany).toHaveBeenCalledWith({
        where: { id: "ver-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it("filters out soft-deleted document versions when fetching versions list", async () => {
      vi.mocked(prisma.document.findFirst).mockResolvedValue({
        id: "doc-1",
        tenantId,
        deletedAt: null,
      } as any);
      vi.mocked(prisma.documentVersion.findMany).mockResolvedValue([]);

      await getVersions("doc-1", tenantId);

      expect(prisma.documentVersion.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { documentId: "doc-1", tenantId, deletedAt: null },
        }),
      );
    });
  });

  describe("Document Soft Delete & Filtering", () => {
    it("soft-deletes a document by setting deletedAt timestamp", async () => {
      vi.mocked(prisma.document.findFirst).mockResolvedValue({
        id: "doc-1",
        tenantId,
        deletedAt: null,
      } as any);

      vi.mocked(prisma.document.updateMany).mockResolvedValue({ count: 1 });

      const result = await deleteDocument("doc-1", tenantId);
      expect(result).toEqual({ data: true });

      expect(prisma.document.updateMany).toHaveBeenCalledWith({
        where: { id: "doc-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it("filters out soft-deleted documents when listing documents in project and caches for 300s", async () => {
      vi.mocked(prisma.document.findMany).mockResolvedValue([]);

      await getDocuments({ projectId, tenantId });

      expect(prisma.document.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
          }),
        }),
      );
      expect(cacheService.set).toHaveBeenCalledWith(
        "cache-key",
        expect.anything(),
        300,
      );
    });
  });
});
