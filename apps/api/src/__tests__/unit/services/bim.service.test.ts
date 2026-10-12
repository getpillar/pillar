/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getProjectBimModels,
  getBimModelById,
  createBimClash,
  updateBimModel,
  deleteBimModel,
  updateBimClash,
  deleteBimClash,
} from "@/modules/bim/services/bim.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    bimModel: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    bimClash: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

describe("BimService — Tenant Scoping, Soft Deletion & Lifecycle", () => {
  const mockTenantId = "tenant-111";
  const otherTenantId = "tenant-999";
  const mockProjectId = "proj-111";
  const mockUserId = "user-222";
  const mockModelId = "model-333";
  const mockClashId = "clash-444";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProjectBimModels (Point 1.6 - Soft Delete Filter)", () => {
    it("filters by deletedAt: null on both models and clashes count", async () => {
      const mockModels = [
        { id: "model-1", name: "Model 1", deletedAt: null },
        { id: "model-2", name: "Model 2", deletedAt: null },
      ];
      vi.mocked(prisma.bimModel.findMany).mockResolvedValue(mockModels as any);
      vi.mocked(prisma.bimModel.count).mockResolvedValue(2);

      const result = await getProjectBimModels(mockProjectId, mockTenantId, {
        page: 1,
        limit: 20,
      });

      expect(prisma.bimModel.findMany).toHaveBeenCalledWith({
        where: {
          projectId: mockProjectId,
          tenantId: mockTenantId,
          deletedAt: null,
        },
        include: {
          uploader: {
            select: { id: true, name: true, avatarUrl: true },
          },
          _count: {
            select: { clashes: { where: { deletedAt: null } } },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: 0,
        take: 20,
      });
      expect(prisma.bimModel.count).toHaveBeenCalledWith({
        where: {
          projectId: mockProjectId,
          tenantId: mockTenantId,
          deletedAt: null,
        },
      });
      expect(result.data).toEqual(mockModels);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 2,
        totalPages: 1,
      });
    });
  });

  describe("getBimModelById (Point 1.7 - Soft Delete Filter)", () => {
    it("filters by deletedAt: null for both model and its clashes", async () => {
      const mockModel = {
        id: mockModelId,
        tenantId: mockTenantId,
        name: "Structural Model",
        deletedAt: null,
      };
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue(mockModel as any);

      const result = await getBimModelById(mockModelId, mockTenantId);

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: mockTenantId, deletedAt: null },
        include: {
          uploader: {
            select: { id: true, name: true, avatarUrl: true },
          },
          clashes: {
            include: {
              reporter: {
                select: { id: true, name: true, avatarUrl: true },
              },
            },
            orderBy: { createdAt: "desc" },
            where: { deletedAt: null },
          },
        },
      });
      expect(result).toEqual({ data: mockModel });
    });

    it("returns NOT_FOUND if model is soft-deleted or does not belong to tenant", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue(null);

      const result = await getBimModelById(mockModelId, otherTenantId);

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: otherTenantId, deletedAt: null },
        include: expect.any(Object),
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("createBimClash (Tenant Ownership Check)", () => {
    const clashPayload = {
      title: "HVAC clash with girder",
      description: "Severe clash on Floor 3",
      status: "open",
      x: 12.5,
      y: 4.2,
      z: 100.0,
    };

    it("verifies target BIM model belongs to tenant and is active before creating clash", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: mockModelId,
      } as any);

      const createdClash = {
        id: "clash-555",
        bimModelId: mockModelId,
        reportedBy: mockUserId,
        ...clashPayload,
      };
      vi.mocked(prisma.bimClash.create).mockResolvedValue(createdClash as any);

      const result = await createBimClash(
        mockModelId,
        mockTenantId,
        mockUserId,
        clashPayload,
      );

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: mockTenantId, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ data: createdClash });
    });

    it("returns NOT_FOUND and does not create clash if target model is soft-deleted or belongs to another tenant", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue(null);

      const result = await createBimClash(
        mockModelId,
        otherTenantId,
        mockUserId,
        clashPayload,
      );

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: otherTenantId, deletedAt: null },
        select: { id: true },
      });
      expect(prisma.bimClash.create).not.toHaveBeenCalled();
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("updateBimModel", () => {
    it("updates model if tenant matches and model is active", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: mockModelId,
      } as any);
      const updated = { id: mockModelId, name: "Renamed Model" };
      vi.mocked(prisma.bimModel.update).mockResolvedValue(updated as any);

      const result = await updateBimModel(mockModelId, mockTenantId, {
        name: "Renamed Model",
      });

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: mockTenantId, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ data: updated });
    });

    it("returns NOT_FOUND if model is soft-deleted", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue(null);

      const result = await updateBimModel(mockModelId, mockTenantId, {
        name: "Renamed Model",
      });

      expect(prisma.bimModel.update).not.toHaveBeenCalled();
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("deleteBimModel", () => {
    it("soft deletes model by setting deletedAt", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: mockModelId,
      } as any);
      vi.mocked(prisma.bimModel.update).mockResolvedValue({} as any);

      const result = await deleteBimModel(mockModelId, mockTenantId);

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: mockTenantId, deletedAt: null },
        select: { id: true },
      });
      expect(prisma.bimModel.update).toHaveBeenCalledWith({
        where: { id: mockModelId },
        data: { deletedAt: expect.any(Date) },
      });
      expect(result).toEqual({ data: true });
    });

    it("returns NOT_FOUND if model is already soft-deleted or does not exist", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue(null);

      const result = await deleteBimModel(mockModelId, mockTenantId);

      expect(prisma.bimModel.update).not.toHaveBeenCalled();
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("updateBimClash", () => {
    it("updates clash if parent model and clash are active and belong to tenant", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: mockModelId,
      } as any);
      vi.mocked(prisma.bimClash.findFirst).mockResolvedValue({
        id: mockClashId,
      } as any);
      const updatedClash = { id: mockClashId, status: "resolved" };
      vi.mocked(prisma.bimClash.update).mockResolvedValue(updatedClash as any);

      const result = await updateBimClash(
        mockModelId,
        mockClashId,
        mockTenantId,
        { status: "resolved" },
      );

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: mockTenantId, deletedAt: null },
        select: { id: true },
      });
      expect(prisma.bimClash.findFirst).toHaveBeenCalledWith({
        where: { id: mockClashId, bimModelId: mockModelId, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ data: updatedClash });
    });

    it("returns NOT_FOUND if parent model is soft-deleted", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue(null);

      const result = await updateBimClash(
        mockModelId,
        mockClashId,
        mockTenantId,
        { status: "resolved" },
      );

      expect(prisma.bimClash.findFirst).not.toHaveBeenCalled();
      expect(prisma.bimClash.update).not.toHaveBeenCalled();
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("deleteBimClash", () => {
    it("soft deletes clash if parent model and clash are active", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue({
        id: mockModelId,
      } as any);
      vi.mocked(prisma.bimClash.findFirst).mockResolvedValue({
        id: mockClashId,
      } as any);
      vi.mocked(prisma.bimClash.update).mockResolvedValue({} as any);

      const result = await deleteBimClash(
        mockModelId,
        mockClashId,
        mockTenantId,
      );

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: mockTenantId, deletedAt: null },
        select: { id: true },
      });
      expect(prisma.bimClash.findFirst).toHaveBeenCalledWith({
        where: { id: mockClashId, bimModelId: mockModelId, deletedAt: null },
        select: { id: true },
      });
      expect(prisma.bimClash.update).toHaveBeenCalledWith({
        where: { id: mockClashId },
        data: { deletedAt: expect.any(Date) },
      });
      expect(result).toEqual({ data: true });
    });

    it("returns NOT_FOUND if parent model is soft-deleted", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue(null);

      const result = await deleteBimClash(
        mockModelId,
        mockClashId,
        mockTenantId,
      );

      expect(prisma.bimClash.findFirst).not.toHaveBeenCalled();
      expect(prisma.bimClash.update).not.toHaveBeenCalled();
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });
});
