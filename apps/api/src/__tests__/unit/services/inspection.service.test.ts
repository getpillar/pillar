import { describe, it, expect, vi, beforeEach } from "vitest";
import * as InspectionService from "../../../modules/field-ops/services/inspection.service.js";
import * as PunchListService from "../../../modules/field-ops/services/punch-list.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    inspection: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    punchListItem: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    permit: {
      findMany: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
  },
  runInTransaction: vi.fn((fn) => fn(prisma)),
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("INS-001"),
}));

describe("Inspection & Corrective Actions Service Unit Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("completeInspection Photo Enforcement", () => {
    it("should reject completion with PHOTOS_REQUIRED when requirePhotoEvidence is true and no photos attached", async () => {
      const mockInspection = {
        id: "ins-100",
        tenantId: "tenant-1",
        projectId: "proj-1",
        status: "scheduled",
        photoUrls: [],
      };

      vi.mocked(prisma.inspection.findFirst).mockResolvedValue(
        mockInspection as unknown as Awaited<
          ReturnType<typeof prisma.inspection.findFirst>
        >,
      );

      const result = await InspectionService.completeInspection(
        "ins-100",
        "tenant-1",
        {
          result: "pass",
          requirePhotoEvidence: true,
          photoUrls: [],
        },
      );

      expect(result).toEqual({
        error: "PHOTOS_REQUIRED",
        message:
          "At least one photo evidence is required for passing inspection",
      });
      expect(prisma.inspection.updateMany).not.toHaveBeenCalled();
    });

    it("should allow inspection completion when photo evidence is provided", async () => {
      const mockInspection = {
        id: "ins-100",
        tenantId: "tenant-1",
        projectId: "proj-1",
        status: "scheduled",
        photoUrls: [],
      };

      vi.mocked(prisma.inspection.findFirst).mockResolvedValue(
        mockInspection as unknown as Awaited<
          ReturnType<typeof prisma.inspection.findFirst>
        >,
      );
      vi.mocked(prisma.inspection.updateMany).mockResolvedValue({
        count: 1,
      });

      const result = await InspectionService.completeInspection(
        "ins-100",
        "tenant-1",
        {
          result: "pass",
          requirePhotoEvidence: true,
          photoUrls: ["https://example.com/photo1.jpg"],
        },
      );

      expect(result.data).toBeDefined();
      expect(prisma.inspection.updateMany).toHaveBeenCalled();
    });
  });

  describe("createInspectionFromTemplate", () => {
    it("should create inspection pre-populated from standard template", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: "proj-1",
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.inspection.create).mockResolvedValue({
        id: "ins-tpl-1",
        title: "Foundation & Rebar Pre-Pour Inspection",
      } as unknown as Awaited<ReturnType<typeof prisma.inspection.create>>);

      const result = await InspectionService.createInspectionFromTemplate({
        tenantId: "tenant-1",
        userId: "user-1",
        projectId: "proj-1",
        templateId: "tpl-foundation-rebar",
        scheduledDate: "2026-09-01",
      });

      expect(result.data).toBeDefined();
      expect(prisma.inspection.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: "Foundation & Rebar Pre-Pour Inspection",
            inspectionType: "foundation",
          }),
        }),
      );
    });
  });

  describe("Punch List Resolution Auto Re-Inspection", () => {
    it("should auto-schedule re-inspection when deficiency punch list item is resolved", async () => {
      const mockPunchItem = {
        id: "pl-50",
        tenantId: "tenant-1",
        projectId: "proj-1",
        itemNumber: "PL-050",
        title: "Deficiency from Structural Inspection (INS-001)",
        status: "resolved",
      };

      vi.mocked(prisma.punchListItem.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.punchListItem.findFirst).mockResolvedValue(
        mockPunchItem as unknown as Awaited<
          ReturnType<typeof prisma.punchListItem.findFirst>
        >,
      );
      vi.mocked(prisma.inspection.findFirst).mockResolvedValue({
        id: "ins-001",
        inspectionNumber: "INS-001",
        status: "failed",
      } as unknown as Awaited<ReturnType<typeof prisma.inspection.findFirst>>);

      await PunchListService.resolvePunchListItem(
        "pl-50",
        "tenant-1",
        "Fixed rebar spacing",
      );

      expect(prisma.inspection.update).toHaveBeenCalledWith({
        where: { id: "ins-001" },
        data: expect.objectContaining({
          status: "scheduled",
          result: null,
        }),
      });
    });
  });
});
