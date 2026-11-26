/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import * as CostCodeService from "@/modules/budget/services/cost-code.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    costCode: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    budgetItem: {
      count: vi.fn(),
    },
  },
}));

describe("CostCodeService - Hardening, Update & Soft Delete (Point 2.10)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const costCodeId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getCostCodes", () => {
    it("returns active cost codes ordered by division and code", async () => {
      const mockCodes = [
        { id: "1", code: "01-1000", division: "General Requirements" },
      ];
      vi.mocked(prisma.costCode.findMany).mockResolvedValueOnce(
        mockCodes as any,
      );

      const result = await CostCodeService.getCostCodes(tenantId);

      expect(result.data).toEqual(mockCodes);
      expect(prisma.costCode.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId, deletedAt: null },
          orderBy: [{ division: "asc" }, { code: "asc" }],
        }),
      );
    });
  });

  describe("createCostCode", () => {
    it("creates a new cost code when code does not already exist", async () => {
      vi.mocked(prisma.costCode.findUnique).mockResolvedValueOnce(null);
      vi.mocked(prisma.costCode.create).mockResolvedValueOnce({
        id: costCodeId,
        code: "03-3000",
        division: "Concrete",
        description: "Cast-in-Place Concrete",
      } as any);

      const result = await CostCodeService.createCostCode({
        tenantId,
        code: "03-3000",
        division: "Concrete",
        description: "Cast-in-Place Concrete",
      });

      expect(result.data?.id).toBe(costCodeId);
      expect(prisma.costCode.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId,
            code: "03-3000",
          }),
        }),
      );
    });

    it("returns CODE_EXISTS when code is already taken", async () => {
      vi.mocked(prisma.costCode.findUnique).mockResolvedValueOnce({
        id: "existing-id",
      } as any);

      const result = await CostCodeService.createCostCode({
        tenantId,
        code: "03-3000",
        division: "Concrete",
        description: "Cast-in-Place Concrete",
      });

      expect(result.error).toBe("CODE_EXISTS");
      expect(prisma.costCode.create).not.toHaveBeenCalled();
    });
  });

  describe("updateCostCode", () => {
    it("returns NOT_FOUND if cost code does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.costCode.findFirst).mockResolvedValueOnce(null);

      const result = await CostCodeService.updateCostCode(
        costCodeId,
        tenantId,
        { description: "New description" },
      );

      expect(result.error).toBe("NOT_FOUND");
      expect(prisma.costCode.update).not.toHaveBeenCalled();
    });

    it("returns CODE_EXISTS when updating to a code already used by another record", async () => {
      vi.mocked(prisma.costCode.findFirst)
        .mockResolvedValueOnce({
          id: costCodeId,
          code: "03-3000",
        } as any)
        .mockResolvedValueOnce({
          id: "another-id",
          code: "03-3100",
        } as any);

      const result = await CostCodeService.updateCostCode(
        costCodeId,
        tenantId,
        { code: "03-3100" },
      );

      expect(result.error).toBe("CODE_EXISTS");
      expect(prisma.costCode.update).not.toHaveBeenCalled();
    });

    it("returns INVALID_PARENT if parentCostCodeId equals the record id", async () => {
      vi.mocked(prisma.costCode.findFirst).mockResolvedValueOnce({
        id: costCodeId,
        code: "03-3000",
      } as any);

      const result = await CostCodeService.updateCostCode(
        costCodeId,
        tenantId,
        { parentCostCodeId: costCodeId },
      );

      expect(result.error).toBe("INVALID_PARENT");
      expect(prisma.costCode.update).not.toHaveBeenCalled();
    });

    it("successfully updates cost code with sanitized allowlist fields", async () => {
      vi.mocked(prisma.costCode.findFirst).mockResolvedValueOnce({
        id: costCodeId,
        code: "03-3000",
      } as any);
      vi.mocked(prisma.costCode.update).mockResolvedValueOnce({
        id: costCodeId,
        code: "03-3000",
        description: "Updated description",
      } as any);

      const result = await CostCodeService.updateCostCode(
        costCodeId,
        tenantId,
        {
          description: "Updated description",
          division: "Concrete Works",
        },
      );

      expect(result.data?.id).toBe(costCodeId);
      expect(prisma.costCode.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: costCodeId, tenantId },
          data: {
            description: "Updated description",
            division: "Concrete Works",
          },
        }),
      );
    });
  });

  describe("deleteCostCode", () => {
    it("returns NOT_FOUND if cost code does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.costCode.findFirst).mockResolvedValueOnce(null);

      const result = await CostCodeService.deleteCostCode(costCodeId, tenantId);

      expect(result.error).toBe("NOT_FOUND");
      expect(prisma.costCode.update).not.toHaveBeenCalled();
    });

    it("returns IN_USE when active budget items are assigned to this cost code", async () => {
      vi.mocked(prisma.costCode.findFirst).mockResolvedValueOnce({
        id: costCodeId,
      } as any);
      vi.mocked(prisma.budgetItem.count).mockResolvedValueOnce(3);

      const result = await CostCodeService.deleteCostCode(costCodeId, tenantId);

      expect(result.error).toBe("IN_USE");
      expect(result.message).toContain("assigned to active budget line items");
      expect(prisma.costCode.update).not.toHaveBeenCalled();
    });

    it("returns HAS_CHILDREN when active child cost codes exist", async () => {
      vi.mocked(prisma.costCode.findFirst).mockResolvedValueOnce({
        id: costCodeId,
      } as any);
      vi.mocked(prisma.budgetItem.count).mockResolvedValueOnce(0);
      vi.mocked(prisma.costCode.count).mockResolvedValueOnce(2);

      const result = await CostCodeService.deleteCostCode(costCodeId, tenantId);

      expect(result.error).toBe("HAS_CHILDREN");
      expect(result.message).toContain("active child cost codes");
      expect(prisma.costCode.update).not.toHaveBeenCalled();
    });

    it("soft-deletes cost code by setting deletedAt when not in use", async () => {
      vi.mocked(prisma.costCode.findFirst).mockResolvedValueOnce({
        id: costCodeId,
      } as any);
      vi.mocked(prisma.budgetItem.count).mockResolvedValueOnce(0);
      vi.mocked(prisma.costCode.count).mockResolvedValueOnce(0);
      vi.mocked(prisma.costCode.update).mockResolvedValueOnce({
        id: costCodeId,
        deletedAt: new Date(),
      } as any);

      const result = await CostCodeService.deleteCostCode(costCodeId, tenantId);

      expect(result.data).toBeNull();
      expect(prisma.costCode.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: costCodeId, tenantId },
          data: expect.objectContaining({
            deletedAt: expect.any(Date),
          }),
        }),
      );
    });
  });
});
