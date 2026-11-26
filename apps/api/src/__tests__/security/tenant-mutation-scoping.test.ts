/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createBimModel,
  updateBimModel,
  deleteBimModel,
  updateBimClash,
  deleteBimClash,
} from "@/modules/bim/services/bim.service.js";
import { CrmService } from "@/modules/crm/services/crm.service.js";
import * as EquipmentService from "@/modules/equipment/services/equipment.service.js";
import { concretePourService } from "@/modules/field-ops/services/concrete-pour.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    bimModel: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    bimClash: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    activityLog: {
      create: vi.fn(),
    },
    lead: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    leadActivity: {
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
    },
    equipment: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    equipmentAssignment: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    equipmentMaintenance: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    equipmentDocument: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    concretePour: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    budgetItem: {
      findFirst: vi.fn(),
    },
    tenantMembership: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    $transaction: vi.fn((callbacks) =>
      Array.isArray(callbacks) ? Promise.all(callbacks) : callbacks(prisma),
    ),
  },
  dbEventEmitter: {
    emit: vi.fn(),
  },
  runInTransaction: vi.fn((cb) => cb(prisma)),
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("P0-05: Tenant Mutation Scoping & Anti-Hijacking Security Tests", () => {
  const tenantA = "tenant-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const userA = "user-1111-1111-1111-111111111111";
  const projectA = "project-aaaa";
  const projectB = "project-bbbb";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("BIM Service Tenant Scoping", () => {
    it("should reject createBimModel if projectId belongs to another tenant or does not exist", async () => {
      // Mock project findFirst returning null (not found in tenantA)
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await createBimModel(
        projectB, // Project belonging to tenantB
        tenantA, // Attacker is tenantA
        userA,
        {
          name: "Hijacked Model",
          fileUrl: "https://example.com/model.ifc",
          version: 1,
        },
      );

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectB, tenantId: tenantA, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.bimModel.create).not.toHaveBeenCalled();
    });

    it("should enforce where: { id, tenantId } on updateBimModel", async () => {
      const modelId = "bim-model-1";
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: modelId,
        projectId: projectA,
        name: "Existing Model",
      } as any);
      vi.mocked(prisma.bimModel.update).mockResolvedValue({
        id: modelId,
        name: "Updated Model",
      } as any);

      await updateBimModel(modelId, tenantA, userA, { name: "Updated Model" });

      expect(prisma.bimModel.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: modelId, tenantId: tenantA },
          data: { name: "Updated Model" },
        }),
      );
    });

    it("should enforce where: { id, tenantId } on deleteBimModel", async () => {
      const modelId = "bim-model-1";
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: modelId,
        projectId: projectA,
        name: "Existing Model",
      } as any);
      vi.mocked(prisma.bimModel.update).mockResolvedValue({} as any);

      await deleteBimModel(modelId, tenantA, userA);

      expect(prisma.bimModel.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: modelId, tenantId: tenantA },
          data: { deletedAt: expect.any(Date) },
        }),
      );
    });

    it("should enforce where: { id: clashId, tenantId } on updateBimClash and deleteBimClash", async () => {
      const modelId = "bim-model-1";
      const clashId = "clash-1";

      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: modelId,
        projectId: projectA,
      } as any);
      vi.mocked(prisma.bimClash.findFirst).mockResolvedValue({
        id: clashId,
        title: "Clash",
      } as any);
      vi.mocked(prisma.bimClash.update).mockResolvedValue({
        id: clashId,
        title: "Resolved",
      } as any);

      await updateBimClash(modelId, clashId, tenantA, userA, {
        status: "resolved",
      });

      expect(prisma.bimClash.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: clashId, tenantId: tenantA },
        }),
      );

      await deleteBimClash(modelId, clashId, tenantA, userA);

      expect(prisma.bimClash.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: clashId, tenantId: tenantA },
          data: { deletedAt: expect.any(Date) },
        }),
      );
    });
  });

  describe("CRM Service Tenant Scoping", () => {
    const crmService = new CrmService(prisma as any);

    it("should reject createLead if projectId does not belong to tenant", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await crmService.createLead(tenantA, {
        name: "Target Lead",
        email: "target@example.com",
        source: "walk_in",
        status: "new",
        projectId: projectB, // belongs to tenantB
      });

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectB, tenantId: tenantA, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ error: "PROJECT_NOT_FOUND" });
      expect(prisma.lead.create).not.toHaveBeenCalled();
    });

    it("should enforce where: { id, tenantId } on updateLead and deleteLead", async () => {
      const leadId = "lead-1";
      vi.mocked(prisma.lead.findFirst).mockResolvedValue({ id: leadId } as any);
      vi.mocked(prisma.lead.update).mockResolvedValue({
        id: leadId,
        name: "New Name",
      } as any);

      await crmService.updateLead(tenantA, leadId, { name: "New Name" });

      expect(prisma.lead.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: leadId, tenantId: tenantA },
        }),
      );

      await crmService.deleteLead(tenantA, leadId);

      expect(prisma.lead.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: leadId, tenantId: tenantA },
          data: { deletedAt: expect.any(Date) },
        }),
      );
    });

    it("should enforce deleteMany with id, leadId, and tenantId on deleteLeadActivity", async () => {
      const leadId = "lead-1";
      const activityId = "act-1";

      vi.mocked(prisma.lead.findFirst).mockResolvedValue({ id: leadId } as any);
      vi.mocked(prisma.leadActivity.findFirst).mockResolvedValue({
        id: activityId,
      } as any);
      vi.mocked(prisma.leadActivity.deleteMany).mockResolvedValue({ count: 1 });

      const result = await crmService.deleteLeadActivity(
        tenantA,
        leadId,
        activityId,
      );

      expect(prisma.leadActivity.deleteMany).toHaveBeenCalledWith({
        where: { id: activityId, leadId, tenantId: tenantA },
      });
      expect(result).toEqual({ data: { success: true, id: activityId } });
    });
  });

  describe("Equipment Service Tenant Scoping", () => {
    it("should enforce where: { id, tenantId } on updateEquipment and deleteEquipment", async () => {
      const equipId = "equip-1";
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue({
        id: equipId,
        assetTag: "EQ-1",
        name: "Forklift",
      } as any);
      vi.mocked(prisma.equipment.update).mockResolvedValue({
        id: equipId,
        name: "Updated",
      } as any);

      await EquipmentService.updateEquipment(equipId, tenantA, userA, {
        name: "Updated",
      });

      expect(prisma.equipment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: equipId, tenantId: tenantA },
        }),
      );

      await EquipmentService.deleteEquipment(equipId, tenantA, userA);

      expect(prisma.equipment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: equipId, tenantId: tenantA },
          data: expect.objectContaining({
            deletedAt: expect.any(Date),
            status: "retired",
          }),
        }),
      );
    });

    it("should reject checkoutEquipment if body.projectId does not belong to tenant", async () => {
      const equipId = "equip-1";
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue({
        id: equipId,
        status: "available",
      } as any);
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await EquipmentService.checkoutEquipment(
        equipId,
        tenantA,
        userA,
        {
          assignedToId: userA,
          conditionOut: "good",
          projectId: projectB,
        },
      );

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectB, tenantId: tenantA, deletedAt: null },
      });
      expect(result).toEqual({
        error: "NOT_FOUND",
        message: "Project not found in this tenant",
      });
      expect(prisma.equipmentAssignment.create).not.toHaveBeenCalled();
    });

    it("should enforce where: { id, tenantId } on checkinEquipment", async () => {
      const equipId = "equip-1";
      const assignmentId = "assign-1";

      vi.mocked(prisma.equipment.findFirst).mockResolvedValue({
        id: equipId,
        status: "checked_out",
      } as any);
      vi.mocked(prisma.equipmentAssignment.findFirst).mockResolvedValue({
        id: assignmentId,
      } as any);
      vi.mocked(prisma.equipmentAssignment.update).mockResolvedValue({
        id: assignmentId,
      } as any);
      vi.mocked(prisma.equipment.update).mockResolvedValue({
        id: equipId,
      } as any);

      await EquipmentService.checkinEquipment(equipId, tenantA, userA, {
        conditionIn: "good",
      });

      expect(prisma.equipmentAssignment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: assignmentId, tenantId: tenantA },
        }),
      );
      expect(prisma.equipment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: equipId, tenantId: tenantA },
        }),
      );
    });
  });

  describe("Concrete Pour Service Tenant Scoping", () => {
    it("should throw error if projectId does not belong to tenant", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      await expect(
        concretePourService.createPour(tenantA, projectB, userA, {
          ticketNumber: "T-100",
          supplier: "ReadyMix",
          mixDesign: "C30",
          volume: 20,
        }),
      ).rejects.toThrow("Project not found in this tenant");

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectB, tenantId: tenantA, deletedAt: null },
        select: { id: true },
      });
      expect(prisma.concretePour.create).not.toHaveBeenCalled();
    });

    it("should scope budgetItemId to tenantId and projectId", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectA,
      } as any);
      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValue(null);

      await expect(
        concretePourService.createPour(tenantA, projectA, userA, {
          ticketNumber: "T-100",
          supplier: "ReadyMix",
          mixDesign: "C30",
          volume: 20,
          budgetItemId: "budget-999",
        }),
      ).rejects.toThrow("Budget item not found");

      expect(prisma.budgetItem.findFirst).toHaveBeenCalledWith({
        where: {
          id: "budget-999",
          tenantId: tenantA,
          projectId: projectA,
          deletedAt: null,
        },
      });
    });

    it("should enforce where: { id, tenantId } on deletePour", async () => {
      const pourId = "pour-1";
      vi.mocked(prisma.concretePour.findFirst).mockResolvedValue({
        id: pourId,
      } as any);
      vi.mocked(prisma.concretePour.update).mockResolvedValue({
        id: pourId,
      } as any);

      await concretePourService.deletePour(pourId, tenantA);

      expect(prisma.concretePour.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: pourId, tenantId: tenantA },
          data: { deletedAt: expect.any(Date) },
        }),
      );
    });
  });
});
