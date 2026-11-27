/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as InspectionService from "@/modules/field-ops/services/inspection.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      inspection: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      permit: {
        findMany: vi.fn(),
      },
      punchListItem: {
        findMany: vi.fn(),
        create: vi.fn(),
      },
    },
    runInTransaction: vi.fn((fn) => fn(prisma)),
  };
});

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("PL-001"),
}));

describe("Inspection & CO Readiness Lifecycle Service", () => {
  const tenantId = "tenant-1";
  const projectId = "proj-1";
  const userId = "user-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("completeInspection & Auto Punch List Creation", () => {
    it("should auto-create a Punch List item when inspection fails", async () => {
      const mockInspection = {
        id: "ins-1",
        tenantId,
        projectId,
        title: "Electrical Rough-in",
        inspectionNumber: "INS-001",
        inspectionType: "electrical",
        createdBy: userId,
        location: "Level 2",
      };

      vi.mocked(prisma.inspection.findFirst).mockResolvedValue(
        mockInspection as any,
      );
      vi.mocked(prisma.inspection.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.punchListItem.create).mockResolvedValue({
        id: "pl-1",
      } as any);

      const result = await InspectionService.completeInspection(
        "ins-1",
        tenantId,
        {
          result: "fail",
          deficiencies: "Exposed wiring on wall B",
        },
      );

      expect(result.data).toBeDefined();
      expect(prisma.punchListItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          projectId,
          category: "electrical",
          priority: "high",
          title: expect.stringContaining("Deficiency from Electrical Rough-in"),
        }),
      });
    });
  });

  describe("requestReinspection", () => {
    it("should reschedule a failed inspection for re-inspection", async () => {
      const mockInspection = {
        id: "ins-1",
        tenantId,
        status: "failed",
        findings: "Previous failure notes",
      };

      vi.mocked(prisma.inspection.findFirst).mockResolvedValue(
        mockInspection as any,
      );
      vi.mocked(prisma.inspection.update).mockResolvedValue({
        ...mockInspection,
        status: "scheduled",
      } as any);

      const result = await InspectionService.requestReinspection(
        "ins-1",
        tenantId,
        userId,
        {
          scheduledDate: "2026-08-15",
          notes: "Rewiring completed",
        },
      );

      expect(result.data?.status).toBe("scheduled");
      expect(prisma.inspection.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "ins-1", tenantId },
          data: expect.objectContaining({
            status: "scheduled",
          }),
        }),
      );
    });
  });

  describe("getProjectCOReadiness", () => {
    it("should calculate weighted Certificate of Occupancy readiness score", async () => {
      vi.mocked(prisma.permit.findMany).mockResolvedValue([
        { id: "p1", status: "approved" },
        { id: "p2", status: "approved" },
      ] as any);

      vi.mocked(prisma.inspection.findMany).mockResolvedValue([
        { id: "i1", status: "passed" },
        { id: "i2", status: "passed" },
      ] as any);

      vi.mocked(prisma.punchListItem.findMany).mockResolvedValue([
        { id: "pl1", status: "resolved" },
      ] as any);

      vi.mocked(prisma.inspection.findFirst).mockResolvedValue({
        id: "i-final",
        inspectionType: "final",
        status: "passed",
      } as any);

      const result = await InspectionService.getProjectCOReadiness(
        projectId,
        tenantId,
      );

      expect(result.data.score).toBe(100);
      expect(result.data.breakdown.permits.score).toBe(100);
      expect(result.data.breakdown.inspections.score).toBe(100);
      expect(result.data.breakdown.finalInspectionPassed).toBe(true);
      expect(result.data.blockers.length).toBe(0);
    });
  });
});
