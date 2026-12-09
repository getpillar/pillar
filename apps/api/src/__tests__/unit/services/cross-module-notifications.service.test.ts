/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as DocumentVersionService from "@/modules/documents/services/document-version.service";
import * as ChangeOrderService from "@/modules/change-orders/services/change-order.service";
import * as SafetyIncidentService from "@/modules/field-ops/services/safety-incident.service";
import * as EquipmentService from "@/modules/equipment/services/equipment.service";
import { notifyUsers } from "@/common/integrations/notifications";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    document: { findFirst: vi.fn() },
    documentVersion: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    documentApproval: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    changeOrder: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      aggregate: vi.fn(),
    },
    changeOrderItem: { findMany: vi.fn() },
    tenantMembership: { findMany: vi.fn() },
    safetyIncident: {
      create: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    project: { findFirst: vi.fn() },
    equipment: { findFirst: vi.fn(), update: vi.fn() },
    activityLog: { create: vi.fn() },
    paymentApplication: { findMany: vi.fn(), update: vi.fn() },
  },
  runInTransaction: vi.fn((fn: any) => fn(prisma)),
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("SI-001"),
}));

vi.mock("@/common/integrations/notifications", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

describe("Cross-Module Notifications Wiring", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";
  const reviewerId = "user-reviewer";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Document Approvals Notifications", () => {
    it("should dispatch notification to reviewer when document approval is requested", async () => {
      vi.mocked(prisma.document.findFirst).mockResolvedValue({
        id: "doc-1",
        tenantId,
        projectId: "proj-1",
        name: "Architectural_Plan.pdf",
      } as any);

      vi.mocked(prisma.documentVersion.findFirst).mockResolvedValue({
        id: "ver-1",
        versionNumber: 2,
      } as any);

      vi.mocked(prisma.documentApproval.create).mockResolvedValue({
        id: "app-1",
        documentId: "doc-1",
        versionNumber: 2,
        reviewerId,
      } as any);

      await DocumentVersionService.requestApproval({
        tenantId,
        userId,
        documentId: "doc-1",
        versionNumber: 2,
        reviewerId,
      });

      expect(notifyUsers).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          tenantId,
          actorId: userId,
          userIds: [reviewerId],
          preferenceKey: "notifyDocumentApproval",
        }),
      );
    });
  });

  describe("Change Orders Notifications", () => {
    it("should dispatch notification to requester when change order is approved", async () => {
      vi.mocked(prisma.changeOrder.findFirst)
        .mockResolvedValueOnce({
          id: "co-1",
          tenantId,
          projectId: "proj-1",
          coNumber: "CO-001",
          title: "Foundation Revision",
          status: "submitted",
          estimatedCost: 15000,
          items: [],
        } as any)
        .mockResolvedValueOnce({
          id: "co-1",
          tenantId,
          projectId: "proj-1",
          coNumber: "CO-001",
          title: "Foundation Revision",
          status: "approved",
          requestedBy: "user-contractor",
        } as any);

      vi.mocked(prisma.changeOrder.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.changeOrder.aggregate).mockResolvedValue({
        _sum: { approvedCost: 15000 },
      } as any);
      vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue(
        [] as any,
      );

      await ChangeOrderService.approveChangeOrder("co-1", tenantId, userId, {
        approvedCost: 15000,
      });

      expect(notifyUsers).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          tenantId,
          actorId: userId,
          userIds: ["user-contractor"],
          type: "change_order_approved",
          preferenceKey: "notifyChangeOrder",
        }),
      );
    });
  });

  describe("Safety Incidents Notifications", () => {
    it("should dispatch urgent notification to admins for high/critical severity incidents", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: "proj-1",
        name: "Site Alpha",
      } as any);
      vi.mocked(prisma.safetyIncident.create).mockResolvedValue({
        id: "si-1",
        title: "Trench Collapse Risk",
        severity: "critical",
        projectId: "proj-1",
      } as any);
      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
        { userId: "owner-1" },
      ] as any);

      await SafetyIncidentService.createSafetyIncident({
        tenantId,
        userId,
        projectId: "proj-1",
        incidentDate: "2026-08-10",
        title: "Trench Collapse Risk",
        incidentType: "near_miss",
        severity: "critical",
      });

      expect(notifyUsers).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          tenantId,
          actorId: userId,
          userIds: ["admin-1", "owner-1"],
          priority: "urgent",
          preferenceKey: "notifySafetyIncident",
        }),
      );
    });
  });

  describe("Equipment Status Notifications", () => {
    it("should dispatch notification to admins when equipment status changes to maintenance", async () => {
      vi.mocked(prisma.equipment.findFirst).mockResolvedValue({
        id: "eq-1",
        tenantId,
        assetTag: "EQ-100",
        name: "Cat Excavator 320",
        status: "available",
      } as any);

      vi.mocked(prisma.equipment.update).mockResolvedValue({
        id: "eq-1",
        assetTag: "EQ-100",
        name: "Cat Excavator 320",
        status: "maintenance",
      } as any);

      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
      ] as any);

      await EquipmentService.updateEquipment("eq-1", tenantId, userId, {
        status: "maintenance",
      });

      expect(notifyUsers).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          tenantId,
          actorId: userId,
          userIds: ["admin-1"],
          preferenceKey: "notifyEquipmentStatus",
        }),
      );
    });
  });
});
