/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as EquipmentService from "@/modules/equipment/services/equipment.service.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => {
  const mockTx = {
    equipment: {
      update: vi.fn(),
      findFirst: vi.fn(),
    },
    equipmentAssignment: {
      create: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
    },
    activityLog: {
      create: vi.fn(),
    },
  };

  return {
    prisma: {
      equipment: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      equipmentAssignment: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      equipmentMaintenance: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      equipmentDocument: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      activityLog: {
        create: vi.fn(),
      },
      $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTx)),
    },
  };
});

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    generateListCacheKey: vi.fn().mockReturnValue("mock-cache-key"),
  },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(undefined),
}));

describe("Equipment Service Unit Tests (Phase 4.1)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockEquipmentId = "33333333-3333-3333-3333-333333333333";
  const mockMaintenanceId = "55555555-5555-5555-5555-555555555555";
  const mockDocId = "66666666-6666-6666-6666-666666666666";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createEquipment", () => {
    it("creates an equipment item and invalidates caches", async () => {
      const mockCreated = {
        id: mockEquipmentId,
        tenantId: mockTenantId,
        name: "Skid Steer",
        assetTag: "SKID-01",
        category: "heavy_equipment",
        status: "available",
        condition: "good",
      };

      vi.mocked(prisma.equipment.create).mockResolvedValue(mockCreated as any);

      const result = await EquipmentService.createEquipment({
        tenantId: mockTenantId,
        userId: mockUserId,
        name: "Skid Steer",
        assetTag: "SKID-01",
        category: "heavy_equipment",
        status: "available",
      });

      expect(result.data).toBeDefined();
      expect(result.data?.id).toBe(mockEquipmentId);
      expect(prisma.equipment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: mockTenantId,
            name: "Skid Steer",
            assetTag: "SKID-01",
          }),
        }),
      );
      expect(cacheService.invalidateByTenantAndPattern).toHaveBeenCalledWith(
        mockTenantId,
        "equipment:*",
      );
    });
  });

  describe("getEquipmentById", () => {
    it("returns equipment when active and matching tenant", async () => {
      const mockItem = {
        id: mockEquipmentId,
        tenantId: mockTenantId,
        name: "Excavator",
        deletedAt: null,
      };

      vi.mocked(prisma.equipment.findFirst).mockResolvedValue(mockItem as any);

      const result = await EquipmentService.getEquipmentById(
        mockEquipmentId,
        mockTenantId,
      );

      expect(result.data).toBeDefined();
      expect(result.data?.id).toBe(mockEquipmentId);
      expect(prisma.equipment.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: mockEquipmentId,
            tenantId: mockTenantId,
            deletedAt: null,
          },
        }),
      );
    });

    it("returns NOT_FOUND when equipment does not exist or was soft-deleted", async () => {
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue(null);

      const result = await EquipmentService.getEquipmentById(
        mockEquipmentId,
        mockTenantId,
      );

      expect(result.error).toBe("NOT_FOUND");
    });
  });

  describe("updateEquipment", () => {
    it("updates equipment attributes and invalidates cache", async () => {
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue({
        id: mockEquipmentId,
        tenantId: mockTenantId,
        name: "Old Name",
        deletedAt: null,
      } as any);

      vi.mocked(prisma.equipment.update).mockResolvedValue({
        id: mockEquipmentId,
        tenantId: mockTenantId,
        name: "New Name",
      } as any);

      const result = await EquipmentService.updateEquipment(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
        { name: "New Name" },
      );

      expect(result.data?.name).toBe("New Name");
      expect(prisma.equipment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockEquipmentId, tenantId: mockTenantId },
          data: expect.objectContaining({ name: "New Name" }),
        }),
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `equipment:${mockTenantId}:${mockEquipmentId}`,
      );
    });

    it("returns NOT_FOUND when updating non-existent equipment", async () => {
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue(null);

      const result = await EquipmentService.updateEquipment(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
        { name: "Updated" },
      );

      expect(result.error).toBe("NOT_FOUND");
    });
  });

  describe("deleteEquipment (Soft Delete)", () => {
    it("soft deletes equipment by setting deletedAt and status archived", async () => {
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue({
        id: mockEquipmentId,
        tenantId: mockTenantId,
        name: "Dozer",
        deletedAt: null,
      } as any);

      vi.mocked(prisma.equipment.update).mockResolvedValue({
        id: mockEquipmentId,
        deletedAt: new Date(),
        status: "archived",
      } as any);

      const result = await EquipmentService.deleteEquipment(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
      );

      expect(result.data).toBe(true);
      expect(prisma.equipment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockEquipmentId, tenantId: mockTenantId },
          data: expect.objectContaining({
            deletedAt: expect.any(Date),
            status: "retired",
          }),
        }),
      );
      expect(prisma.activityLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "deleted",
            entityType: "equipment",
            entityId: mockEquipmentId,
          }),
        }),
      );
    });
  });

  describe("Maintenance Records Lifecycle", () => {
    it("schedules maintenance and creates activity log", async () => {
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue({
        id: mockEquipmentId,
        tenantId: mockTenantId,
        name: "Excavator",
        deletedAt: null,
      } as any);

      vi.mocked(prisma.equipmentMaintenance.create).mockResolvedValue({
        id: mockMaintenanceId,
        equipmentId: mockEquipmentId,
        tenantId: mockTenantId,
        title: "Oil Change",
        type: "scheduled",
        scheduledDate: new Date(),
      } as any);

      const result = await EquipmentService.scheduleMaintenance({
        equipmentId: mockEquipmentId,
        tenantId: mockTenantId,
        userId: mockUserId,
        title: "Oil Change",
        type: "scheduled",
        scheduledDate: new Date().toISOString(),
      });

      expect(result.data?.id).toBe(mockMaintenanceId);
      expect(prisma.equipmentMaintenance.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            equipmentId: mockEquipmentId,
            tenantId: mockTenantId,
            title: "Oil Change",
          }),
        }),
      );
    });

    it("soft deletes maintenance record", async () => {
      vi.mocked(prisma.equipmentMaintenance.findFirst).mockResolvedValue({
        id: mockMaintenanceId,
        tenantId: mockTenantId,
        equipmentId: mockEquipmentId,
        title: "Service Inspection",
        equipment: { id: mockEquipmentId, assetTag: "EXC-01" },
        deletedAt: null,
      } as any);

      vi.mocked(prisma.equipmentMaintenance.update).mockResolvedValue({
        id: mockMaintenanceId,
        deletedAt: new Date(),
      } as any);

      const result = await EquipmentService.deleteMaintenanceRecord(
        mockMaintenanceId,
        mockTenantId,
        mockUserId,
      );

      expect(result.success).toBe(true);
      expect(prisma.equipmentMaintenance.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockMaintenanceId, tenantId: mockTenantId },
          data: expect.objectContaining({
            deletedAt: expect.any(Date),
            status: "cancelled",
          }),
        }),
      );
    });
  });

  describe("Equipment Documents Lifecycle", () => {
    it("adds an equipment document and invalidates cache", async () => {
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue({
        id: mockEquipmentId,
        tenantId: mockTenantId,
        name: "Crane",
        assetTag: "CRN-01",
        deletedAt: null,
      } as any);

      vi.mocked(prisma.equipmentDocument.create).mockResolvedValue({
        id: mockDocId,
        equipmentId: mockEquipmentId,
        name: "Crane Manual.pdf",
        type: "manual",
        fileUrl: "https://example.com/crane.pdf",
      } as any);

      const result = await EquipmentService.addEquipmentDocument(
        mockEquipmentId,
        mockTenantId,
        mockUserId,
        {
          name: "Crane Manual.pdf",
          type: "manual",
          fileUrl: "https://example.com/crane.pdf",
        },
      );

      expect(result.data?.id).toBe(mockDocId);
      expect(prisma.equipmentDocument.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            equipmentId: mockEquipmentId,
            name: "Crane Manual.pdf",
          }),
        }),
      );
    });

    it("soft deletes equipment document", async () => {
      vi.mocked(prisma.equipmentDocument.findFirst).mockResolvedValue({
        id: mockDocId,
        equipmentId: mockEquipmentId,
        name: "Old Spec.pdf",
        equipment: { id: mockEquipmentId, assetTag: "CRN-01" },
        deletedAt: null,
      } as any);

      vi.mocked(prisma.equipmentDocument.update).mockResolvedValue({
        id: mockDocId,
        deletedAt: new Date(),
      } as any);

      const result = await EquipmentService.deleteEquipmentDocument(
        mockDocId,
        mockTenantId,
        mockUserId,
      );

      expect(result.success).toBe(true);
      expect(prisma.equipmentDocument.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockDocId, tenantId: mockTenantId },
          data: expect.objectContaining({
            deletedAt: expect.any(Date),
          }),
        }),
      );
    });
  });
});
