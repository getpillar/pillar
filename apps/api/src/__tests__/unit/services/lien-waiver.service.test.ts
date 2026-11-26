/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as LienWaiverService from "@/modules/finance/services/lien-waiver.service.js";
import { prisma } from "@pillar/database";
import { reportsQueue } from "@/common/queues.js";
import { notifyUsers } from "@/common/integrations/notifications.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    lienWaiver: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
    vendor: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    tenantMembership: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-1" }),
  },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(true),
}));

describe("Lien Waiver Service & Lifecycle (Phase 2)", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProjectLienWaivers", () => {
    it("should list active project lien waivers and attach vendor metadata", async () => {
      vi.mocked(prisma.lienWaiver.findMany).mockResolvedValue([
        {
          id: "lw-1",
          tenantId,
          projectId,
          vendorId: "vendor-1",
          type: "CONDITIONAL",
          status: "PENDING_SIGNATURE",
          amount: 5000,
          documentUrl: "http://s3.local/lw-1.pdf",
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
          project: { id: projectId, name: "Project Alpha" },
        },
      ] as any);

      vi.mocked(prisma.vendor.findMany).mockResolvedValue([
        {
          id: "vendor-1",
          companyName: "Acme Concrete",
          email: "billing@acme.com",
        },
      ] as any);

      const res = await LienWaiverService.getProjectLienWaivers(
        projectId,
        tenantId,
        { status: "PENDING_SIGNATURE" },
      );

      expect(res.data).toHaveLength(1);
      expect(res.data[0]?.vendor?.name).toBe("Acme Concrete");
      expect(res.data[0]?.amount).toBe(5000);
      expect(prisma.lienWaiver.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            projectId,
            deletedAt: null,
            status: "PENDING_SIGNATURE",
          }),
        }),
      );
    });
  });

  describe("getLienWaiverById", () => {
    it("should return NOT_FOUND if waiver does not exist or is deleted", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue(null);

      const res = await LienWaiverService.getLienWaiverById(
        "lw-missing",
        tenantId,
      );
      expect(res).toEqual({ error: "NOT_FOUND" });
    });

    it("should return waiver details with enriched vendor metadata", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-1",
        tenantId,
        projectId,
        vendorId: "vendor-1",
        type: "UNCONDITIONAL",
        status: "SIGNED",
        amount: 12000,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
        id: "vendor-1",
        companyName: "Steel Pros",
        email: "contact@steelpros.com",
      } as any);

      const res = await LienWaiverService.getLienWaiverById("lw-1", tenantId);
      expect(res.data).toBeDefined();
      expect(res.data?.vendor?.name).toBe("Steel Pros");
      expect(res.data?.amount).toBe(12000);
    });
  });

  describe("createLienWaiver", () => {
    it("should return PROJECT_NOT_FOUND if project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await LienWaiverService.createLienWaiver({
        tenantId,
        projectId: "proj-missing",
        type: "CONDITIONAL",
        amount: 3000,
      });

      expect(res).toEqual({ error: "PROJECT_NOT_FOUND" });
    });

    it("should return VENDOR_NOT_FOUND if specified vendor does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as any);
      vi.mocked(prisma.vendor.findFirst).mockResolvedValue(null);

      const res = await LienWaiverService.createLienWaiver({
        tenantId,
        projectId,
        vendorId: "vendor-missing",
        type: "CONDITIONAL",
        amount: 3000,
      });

      expect(res).toEqual({ error: "VENDOR_NOT_FOUND" });
    });

    it("should create draft waiver and enqueue BullMQ PDF generation job", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        name: "Project Alpha",
      } as any);

      vi.mocked(prisma.lienWaiver.create).mockResolvedValue({
        id: "lw-new",
        tenantId,
        projectId,
        type: "CONDITIONAL",
        status: "DRAFT",
        amount: 3000,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      const res = await LienWaiverService.createLienWaiver({
        tenantId,
        projectId,
        type: "CONDITIONAL",
        amount: 3000,
      });

      expect(res.data).toBeDefined();
      expect(res.data?.id).toBe("lw-new");
      expect(reportsQueue.add).toHaveBeenCalledWith(
        "generate-lien-waiver",
        expect.objectContaining({
          tenantId,
          projectId,
          waiverId: "lw-new",
          type: "CONDITIONAL",
          amount: 3000,
        }),
      );
    });
  });

  describe("requestLienWaiverSignature", () => {
    it("should return NOT_FOUND if waiver does not exist", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue(null);

      const res = await LienWaiverService.requestLienWaiverSignature(
        "lw-missing",
        tenantId,
        userId,
      );
      expect(res).toEqual({ error: "NOT_FOUND" });
    });

    it("should return ALREADY_SIGNED if waiver is already signed", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-1",
        status: "SIGNED",
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      const res = await LienWaiverService.requestLienWaiverSignature(
        "lw-1",
        tenantId,
        userId,
      );
      expect(res).toEqual({ error: "ALREADY_SIGNED" });
    });

    it("should transition status to PENDING_SIGNATURE and dispatch notifications", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-1",
        status: "DRAFT",
        type: "CONDITIONAL",
        amount: 4500,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.lienWaiver.update).mockResolvedValue({
        id: "lw-1",
        projectId,
        status: "PENDING_SIGNATURE",
        type: "CONDITIONAL",
        amount: 4500,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
      ] as any);

      const res = await LienWaiverService.requestLienWaiverSignature(
        "lw-1",
        tenantId,
        userId,
      );

      expect(res.data?.status).toBe("PENDING_SIGNATURE");
      expect(notifyUsers).toHaveBeenCalled();
    });
  });

  describe("signLienWaiver", () => {
    it("should transition waiver to SIGNED and notify stakeholders", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-1",
        status: "PENDING_SIGNATURE",
        type: "CONDITIONAL",
        amount: 7500,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.lienWaiver.update).mockResolvedValue({
        id: "lw-1",
        projectId,
        status: "SIGNED",
        type: "CONDITIONAL",
        amount: 7500,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
      ] as any);

      const res = await LienWaiverService.signLienWaiver(
        "lw-1",
        tenantId,
        userId,
        {
          signerName: "John Contractor",
          signerTitle: "Vice President",
        },
      );

      expect(res.data?.status).toBe("SIGNED");
      expect(prisma.lienWaiver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "SIGNED" }),
        }),
      );
      expect(notifyUsers).toHaveBeenCalled();
    });
  });

  describe("convertLienWaiverToUnconditional", () => {
    it("should return ALREADY_UNCONDITIONAL if waiver is already unconditional", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-1",
        type: "UNCONDITIONAL",
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      const res = await LienWaiverService.convertLienWaiverToUnconditional(
        "lw-1",
        tenantId,
        userId,
      );
      expect(res).toEqual({ error: "ALREADY_UNCONDITIONAL" });
    });

    it("should progress CONDITIONAL waiver to UNCONDITIONAL and trigger new PDF generation", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-1",
        type: "CONDITIONAL",
        status: "SIGNED",
        amount: 9000,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.lienWaiver.update).mockResolvedValue({
        id: "lw-1",
        projectId,
        type: "UNCONDITIONAL",
        status: "SIGNED",
        amount: 9000,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
      ] as any);

      const res = await LienWaiverService.convertLienWaiverToUnconditional(
        "lw-1",
        tenantId,
        userId,
      );

      expect(res.data?.type).toBe("UNCONDITIONAL");
      expect(reportsQueue.add).toHaveBeenCalledWith(
        "generate-lien-waiver",
        expect.objectContaining({
          type: "UNCONDITIONAL",
          waiverId: "lw-1",
        }),
      );
      expect(notifyUsers).toHaveBeenCalled();
    });
  });

  describe("rejectLienWaiver", () => {
    it("should transition waiver to REJECTED with reason", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-1",
        status: "PENDING_SIGNATURE",
        amount: 2000,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.lienWaiver.update).mockResolvedValue({
        id: "lw-1",
        status: "REJECTED",
        amount: 2000,
        project: { id: projectId, name: "Project Alpha" },
      } as any);

      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
      ] as any);

      const res = await LienWaiverService.rejectLienWaiver(
        "lw-1",
        tenantId,
        userId,
        { reason: "Amount does not match invoice" },
      );

      expect(res.data?.status).toBe("REJECTED");
      expect(prisma.lienWaiver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "REJECTED" }),
        }),
      );
      expect(notifyUsers).toHaveBeenCalled();
    });
  });

  describe("deleteLienWaiver", () => {
    it("should soft delete waiver with deletedAt timestamp", async () => {
      vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
        id: "lw-1",
        deletedAt: null,
      } as any);

      const res = await LienWaiverService.deleteLienWaiver("lw-1", tenantId);
      expect(res).toEqual({ success: true });
      expect(prisma.lienWaiver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "lw-1", tenantId },
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
        }),
      );
    });
  });
});
