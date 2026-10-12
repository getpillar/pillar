/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getBimModelById,
  createBimClash,
} from "@/modules/bim/services/bim.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    bimModel: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
    bimClash: {
      create: vi.fn(),
    },
  },
}));

describe("BimService — Tenant Scoping & Security", () => {
  const mockTenantId = "tenant-111";
  const otherTenantId = "tenant-999";
  const mockUserId = "user-222";
  const mockModelId = "model-333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getBimModelById (Point 1.1)", () => {
    it("queries findFirst with id, tenantId, and deletedAt: null", async () => {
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

    it("returns NOT_FOUND if model does not belong to tenant", async () => {
      vi.mocked(prisma.bimModel.findFirst).mockResolvedValue(null);

      const result = await getBimModelById(mockModelId, otherTenantId);

      expect(prisma.bimModel.findFirst).toHaveBeenCalledWith({
        where: { id: mockModelId, tenantId: otherTenantId, deletedAt: null },
        include: expect.any(Object),
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("createBimClash (Point 1.2)", () => {
    const clashPayload = {
      title: "HVAC clash with girder",
      description: "Severe clash on Floor 3",
      status: "open",
      x: 12.5,
      y: 4.2,
      z: 100.0,
    };

    it("verifies target BIM model belongs to tenant before creating clash", async () => {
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
      expect(prisma.bimClash.create).toHaveBeenCalledWith({
        data: {
          ...clashPayload,
          bimModelId: mockModelId,
          reportedBy: mockUserId,
        },
        include: {
          reporter: {
            select: { id: true, name: true, avatarUrl: true },
          },
        },
      });
      expect(result).toEqual({ data: createdClash });
    });

    it("returns NOT_FOUND and does NOT create clash if target model belongs to another tenant", async () => {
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
});
