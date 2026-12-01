import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createMaterial,
  updateMaterial,
  deleteMaterial,
  getProjectMaterials,
  getInventorySummary,
  CreateMaterialParams,
} from "@/modules/inventory/services/material.service.js";
import { logger } from "@/common/logger.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    materialItem: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    materialTransaction: {
      aggregate: vi.fn(),
    },
  },
  runInTransaction: vi.fn((fn) => fn({})),
}));

vi.mock("@/common/logger.js", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

import { prisma } from "@pillar/database";

type MaterialItemRecord = Awaited<
  ReturnType<typeof prisma.materialItem.create>
>;

describe("Material Service Unit Tests", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";
  const userId = "33333333-3333-3333-3333-333333333333";
  const materialId = "44444444-4444-4444-4444-444444444444";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createMaterial", () => {
    it("creates a material item with auto-generated qrCode if none provided", async () => {
      const input: CreateMaterialParams = {
        tenantId,
        createdBy: userId,
        projectId,
        sku: "STEEL-001",
        name: "Rebar #4",
        category: "steel",
        unitOfMeasure: "ton",
      };

      vi.mocked(prisma.materialItem.create).mockResolvedValue({
        id: materialId,
        ...input,
        qrCode: "mocked-uuid",
        isActive: true,
      } as unknown as MaterialItemRecord);

      const result = await createMaterial(input);

      expect(result.data).toBeDefined();
      expect(prisma.materialItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          createdBy: userId,
          projectId,
          sku: "STEEL-001",
          name: "Rebar #4",
          category: "steel",
          unitOfMeasure: "ton",
          qrCode: expect.any(String),
        }),
      });
    });

    it("uses custom qrCode when provided", async () => {
      const input: CreateMaterialParams = {
        tenantId,
        createdBy: userId,
        projectId,
        sku: "LUMBER-2X4",
        name: "Douglas Fir 2x4",
        category: "lumber",
        unitOfMeasure: "ea",
        qrCode: "CUSTOM-QR-12345",
      };

      vi.mocked(prisma.materialItem.create).mockResolvedValue({
        id: materialId,
        ...input,
        isActive: true,
      } as unknown as MaterialItemRecord);

      const result = await createMaterial(input);

      expect(result.data).toBeDefined();
      expect(prisma.materialItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          qrCode: "CUSTOM-QR-12345",
        }),
      });
    });
  });

  describe("updateMaterial", () => {
    it("updates material and logs info with userId audit context", async () => {
      vi.mocked(prisma.materialItem.findFirst).mockResolvedValue({
        id: materialId,
        tenantId,
        isActive: true,
      } as unknown as MaterialItemRecord);

      vi.mocked(prisma.materialItem.update).mockResolvedValue({
        id: materialId,
        storageLocation: "Bay 4",
      } as unknown as MaterialItemRecord);

      const result = await updateMaterial(
        materialId,
        tenantId,
        { storageLocation: "Bay 4" },
        userId,
      );

      expect(result.data).toBeDefined();
      expect(prisma.materialItem.update).toHaveBeenCalledWith({
        where: { id: materialId },
        data: { storageLocation: "Bay 4" },
      });
      expect(logger.info).toHaveBeenCalledWith(
        expect.objectContaining({
          materialId,
          tenantId,
          userId,
          changes: ["storageLocation"],
        }),
        "Material item updated",
      );
    });

    it("returns NOT_FOUND if material item does not exist or is inactive", async () => {
      vi.mocked(prisma.materialItem.findFirst).mockResolvedValue(null);

      const result = await updateMaterial(
        materialId,
        tenantId,
        { storageLocation: "Bay 4" },
        userId,
      );

      expect(result.error).toBe("NOT_FOUND");
      expect(prisma.materialItem.update).not.toHaveBeenCalled();
    });
  });

  describe("deleteMaterial", () => {
    it("soft-deletes material item and logs info with userId audit context", async () => {
      vi.mocked(prisma.materialItem.findFirst).mockResolvedValue({
        id: materialId,
        tenantId,
        isActive: true,
      } as unknown as MaterialItemRecord);

      vi.mocked(prisma.materialItem.update).mockResolvedValue({
        id: materialId,
        isActive: false,
      } as unknown as MaterialItemRecord);

      const result = await deleteMaterial(materialId, tenantId, userId);

      expect(result.data).toBe(true);
      expect(prisma.materialItem.update).toHaveBeenCalledWith({
        where: { id: materialId },
        data: { isActive: false },
      });
      expect(logger.info).toHaveBeenCalledWith(
        expect.objectContaining({
          materialId,
          tenantId,
          userId,
        }),
        "Material item soft-deleted",
      );
    });

    it("returns NOT_FOUND if material item does not exist", async () => {
      vi.mocked(prisma.materialItem.findFirst).mockResolvedValue(null);

      const result = await deleteMaterial(materialId, tenantId, userId);

      expect(result.error).toBe("NOT_FOUND");
      expect(prisma.materialItem.update).not.toHaveBeenCalled();
    });
  });

  describe("getProjectMaterials (Point 2.8)", () => {
    it("applies category and status filters cleanly to Prisma where input", async () => {
      vi.mocked(prisma.materialItem.findMany).mockResolvedValue([]);
      vi.mocked(prisma.materialItem.count).mockResolvedValue(0);

      await getProjectMaterials(projectId, tenantId, {
        category: "lumber",
        status: "in_stock",
        page: 1,
        limit: 10,
      });

      expect(prisma.materialItem.findMany).toHaveBeenCalledWith({
        where: {
          projectId,
          tenantId,
          isActive: true,
          category: "lumber",
          status: "in_stock",
        },
        orderBy: { name: "asc" },
        skip: 0,
        take: 10,
      });
    });

    it("ignores empty whitespace filter values", async () => {
      vi.mocked(prisma.materialItem.findMany).mockResolvedValue([]);
      vi.mocked(prisma.materialItem.count).mockResolvedValue(0);

      await getProjectMaterials(projectId, tenantId, {
        category: "   ",
        status: "",
      });

      expect(prisma.materialItem.findMany).toHaveBeenCalledWith({
        where: {
          projectId,
          tenantId,
          isActive: true,
        },
        orderBy: { name: "asc" },
        skip: 0,
        take: 20,
      });
    });
  });

  describe("getInventorySummary (P3-02)", () => {
    it("computes inventory totals and monthly waste via PostgreSQL aggregates without unbounded findMany", async () => {
      vi.mocked(prisma.materialItem.aggregate).mockResolvedValue({
        _count: { _all: 42 },
        _sum: { totalValue: 18750.5 },
      } as unknown as Awaited<
        ReturnType<typeof prisma.materialItem.aggregate>
      >);
      vi.mocked(prisma.materialItem.count).mockResolvedValue(6);
      vi.mocked(prisma.materialTransaction.aggregate)
        .mockResolvedValueOnce({
          _sum: { quantity: 15 },
        } as unknown as Awaited<
          ReturnType<typeof prisma.materialTransaction.aggregate>
        >)
        .mockResolvedValueOnce({
          _sum: { quantity: -4.5 },
        } as unknown as Awaited<
          ReturnType<typeof prisma.materialTransaction.aggregate>
        >);

      const result = await getInventorySummary(projectId, tenantId);

      expect(prisma.materialItem.findMany).not.toHaveBeenCalled();
      expect(prisma.materialItem.aggregate).toHaveBeenCalledWith({
        where: { projectId, tenantId, isActive: true, deletedAt: null },
        _count: { _all: true },
        _sum: { totalValue: true },
      });
      expect(prisma.materialItem.count).toHaveBeenCalledWith({
        where: {
          projectId,
          tenantId,
          isActive: true,
          deletedAt: null,
          status: { in: ["low_stock", "out_of_stock"] },
        },
      });
      expect(result).toEqual({
        data: {
          totalItems: 42,
          totalValue: 18750.5,
          lowStockCount: 6,
          wasteThisMonth: 19.5,
        },
      });
    });
  });
});
