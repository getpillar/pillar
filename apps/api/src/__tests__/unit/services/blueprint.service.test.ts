/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getApprovedBlueprints,
  getBlueprintPins,
  createBlueprintPin,
  updateBlueprintPin,
  deleteBlueprintPin,
} from "@/modules/documents/services/blueprint.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    documentVersion: {
      findMany: vi.fn(),
    },
    blueprintPin: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

describe("BlueprintService Unit Suite (DOC-5)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const documentVersionId = "44444444-4444-4444-4444-444444444444";
  const pinId = "55555555-5555-5555-5555-555555555555";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getApprovedBlueprints", () => {
    it("fetches approved blueprint versions for project", async () => {
      vi.mocked(prisma.documentVersion.findMany).mockResolvedValueOnce([
        {
          id: "ver-1",
          documentId: "doc-1",
          versionNumber: 1,
          fileName: "plans.pdf",
          storagePath: "/path/to/plans.pdf",
          mimeType: "application/pdf",
          sizeBytes: BigInt(1024),
          document: {
            project: { name: "Project Alpha" },
            approvals: [
              {
                stampLabel: "Approved for Construction",
                reviewedAt: new Date(),
              },
            ],
          },
        } as any,
      ]);

      const result = await getApprovedBlueprints(projectId, tenantId);

      expect(result.data).toHaveLength(1);
      expect(result.data[0]?.fileName).toBe("plans.pdf");
      expect(result.data[0]?.sizeBytes).toBe(1024);
      expect(prisma.documentVersion.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            deletedAt: null,
            document: expect.objectContaining({
              projectId,
              deletedAt: null,
            }),
          }),
        }),
      );
    });
  });

  describe("getBlueprintPins", () => {
    it("fetches non-deleted pins for document version and tenant", async () => {
      vi.mocked(prisma.blueprintPin.findMany).mockResolvedValueOnce([
        {
          id: pinId,
          tenantId,
          documentVersionId,
          pageNumber: 1,
          xPercent: 25.5,
          yPercent: 40.2,
          label: "Column A",
          deletedAt: null,
        } as any,
      ]);

      const result = await getBlueprintPins(documentVersionId, tenantId);

      expect(result.data).toHaveLength(1);
      expect(prisma.blueprintPin.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tenantId,
            documentVersionId,
            deletedAt: null,
          },
        }),
      );
    });
  });

  describe("createBlueprintPin", () => {
    it("creates a new blueprint pin with tenant scoping", async () => {
      vi.mocked(prisma.blueprintPin.create).mockResolvedValueOnce({
        id: pinId,
        tenantId,
        createdBy: userId,
        documentVersionId,
        pageNumber: 1,
        xPercent: 10,
        yPercent: 20,
        label: "Inspection point",
      } as any);

      const result = await createBlueprintPin({
        tenantId,
        userId,
        documentVersionId,
        pageNumber: 1,
        xPercent: 10,
        yPercent: 20,
        label: "Inspection point",
      });

      expect(result.data.id).toBe(pinId);
      expect(prisma.blueprintPin.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          createdBy: userId,
          documentVersionId,
          pageNumber: 1,
          label: "Inspection point",
        }),
      });
    });
  });

  describe("updateBlueprintPin (DOC-5)", () => {
    it("successfully updates pin when it exists and belongs to tenant", async () => {
      vi.mocked(prisma.blueprintPin.findFirst).mockResolvedValueOnce({
        id: pinId,
        tenantId,
        deletedAt: null,
      } as any);
      vi.mocked(prisma.blueprintPin.update).mockResolvedValueOnce({
        id: pinId,
        tenantId,
        label: "Updated Label",
        xPercent: 15,
        yPercent: 25,
      } as any);

      const result = await updateBlueprintPin(pinId, tenantId, {
        label: "Updated Label",
        xPercent: 15,
        yPercent: 25,
      });

      if ("error" in result) {
        throw new Error(`Unexpected error: ${result.error}`);
      }

      expect(result.data.label).toBe("Updated Label");
      expect(prisma.blueprintPin.findFirst).toHaveBeenCalledWith({
        where: { id: pinId, tenantId, deletedAt: null },
      });
      expect(prisma.blueprintPin.update).toHaveBeenCalledWith({
        where: { id: pinId, tenantId },
        data: {
          label: "Updated Label",
          xPercent: 15,
          yPercent: 25,
        },
      });
    });

    it("returns NOT_FOUND when pin does not exist or belongs to another tenant", async () => {
      vi.mocked(prisma.blueprintPin.findFirst).mockResolvedValueOnce(null);

      const result = await updateBlueprintPin(pinId, tenantId, {
        label: "Updated Label",
      });

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.blueprintPin.update).not.toHaveBeenCalled();
    });
  });

  describe("deleteBlueprintPin (DOC-5)", () => {
    it("successfully soft-deletes pin when it exists and belongs to tenant", async () => {
      vi.mocked(prisma.blueprintPin.findFirst).mockResolvedValueOnce({
        id: pinId,
        tenantId,
        deletedAt: null,
      } as any);
      vi.mocked(prisma.blueprintPin.update).mockResolvedValueOnce({
        id: pinId,
        deletedAt: new Date(),
      } as any);

      const result = await deleteBlueprintPin(pinId, tenantId);

      expect(result).toEqual({ data: true });
      expect(prisma.blueprintPin.findFirst).toHaveBeenCalledWith({
        where: { id: pinId, tenantId, deletedAt: null },
      });
      expect(prisma.blueprintPin.update).toHaveBeenCalledWith({
        where: { id: pinId, tenantId },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it("returns NOT_FOUND when pin does not exist or belongs to another tenant", async () => {
      vi.mocked(prisma.blueprintPin.findFirst).mockResolvedValueOnce(null);

      const result = await deleteBlueprintPin(pinId, tenantId);

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.blueprintPin.update).not.toHaveBeenCalled();
    });
  });
});
