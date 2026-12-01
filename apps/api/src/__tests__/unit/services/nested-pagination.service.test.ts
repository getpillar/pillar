/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { prisma } from "@pillar/database";
import * as ChangeOrderService from "@/modules/change-orders/services/change-order.service.js";
import { CrmService } from "@/modules/crm/services/crm.service.js";
import * as RFIService from "@/modules/rfis/services/rfi.service.js";
import * as DirectoryService from "@/modules/projects/services/directory.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    changeOrder: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    changeOrderItem: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    lead: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    leadActivity: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    rFI: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    rFIResponse: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
    projectContact: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    subcontractor: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    tenantMembership: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    projectMember: {
      findMany: vi.fn(),
      count: vi.fn(),
      upsert: vi.fn(),
    },
    activityLog: {
      create: vi.fn(),
    },
  },
  runInTransaction: vi.fn(),
}));

describe("Nested Includes Pagination & Child Collection Endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Change Order Items Pagination", () => {
    it("getChangeOrderById applies default take: 50 to items", async () => {
      (prisma.changeOrder.findFirst as any).mockResolvedValue({
        id: "co-1",
        title: "Test CO",
        items: [{ id: "item-1", description: "Framing", totalCost: "500" }],
        _count: { items: 1 },
      });

      const result = await ChangeOrderService.getChangeOrderById(
        "co-1",
        "tenant-1",
      );

      expect(prisma.changeOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "co-1", tenantId: "tenant-1", deletedAt: null },
          include: expect.objectContaining({
            items: expect.objectContaining({
              skip: 0,
              take: 50,
            }),
            _count: {
              select: { items: { where: { deletedAt: null } } },
            },
          }),
        }),
      );
      expect(result.data).toBeDefined();
    });

    it("getChangeOrderById accepts custom itemPage and itemLimit", async () => {
      (prisma.changeOrder.findFirst as any).mockResolvedValue({
        id: "co-1",
        items: [],
      });

      await ChangeOrderService.getChangeOrderById("co-1", "tenant-1", {
        itemPage: 3,
        itemLimit: 25,
      });

      expect(prisma.changeOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            items: expect.objectContaining({
              skip: 50, // (3 - 1) * 25
              take: 25,
            }),
          }),
        }),
      );
    });

    it("getChangeOrderItems returns paginated child collection", async () => {
      (prisma.changeOrder.findFirst as any).mockResolvedValue({ id: "co-1" });
      (prisma.changeOrderItem.findMany as any).mockResolvedValue([
        { id: "item-1", description: "Drywall", totalCost: "150" },
      ]);
      (prisma.changeOrderItem.count as any).mockResolvedValue(12);

      const result = await ChangeOrderService.getChangeOrderItems(
        "co-1",
        "tenant-1",
        {
          page: 2,
          limit: 5,
        },
      );

      expect(result.data).toEqual({
        items: [{ id: "item-1", description: "Drywall", totalCost: "150" }],
        pagination: {
          page: 2,
          limit: 5,
          total: 12,
          totalPages: 3,
        },
      });
      expect(prisma.changeOrderItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            changeOrderId: "co-1",
            tenantId: "tenant-1",
            deletedAt: null,
          },
          skip: 5,
          take: 5,
        }),
      );
    });

    it("getChangeOrderItems returns NOT_FOUND if change order does not exist", async () => {
      (prisma.changeOrder.findFirst as any).mockResolvedValue(null);

      const result = await ChangeOrderService.getChangeOrderItems(
        "non-existent",
        "tenant-1",
      );

      expect(result.error).toBe("NOT_FOUND");
    });
  });

  describe("CRM Lead Activities Pagination", () => {
    let crmService: CrmService;

    beforeEach(() => {
      crmService = new CrmService(prisma as any);
    });

    it("getLeadById bounds activities with default take: 50 and provides _count", async () => {
      (prisma.lead.findFirst as any).mockResolvedValue({
        id: "lead-1",
        name: "Alice",
        activities: [{ id: "act-1", summary: "Called client" }],
        _count: { activities: 1, siteVisits: 0, bookings: 0 },
      });

      const lead = await crmService.getLeadById("tenant-1", "lead-1");

      expect(prisma.lead.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "lead-1", tenantId: "tenant-1", deletedAt: null },
          include: expect.objectContaining({
            activities: expect.objectContaining({
              skip: 0,
              take: 50,
            }),
            siteVisits: expect.objectContaining({ take: 50 }),
            bookings: expect.objectContaining({ take: 50 }),
            _count: {
              select: { activities: true, siteVisits: true, bookings: true },
            },
          }),
        }),
      );
      expect(lead).toBeDefined();
    });

    it("getLeadById supports custom activityPage and activityLimit", async () => {
      (prisma.lead.findFirst as any).mockResolvedValue({ id: "lead-1" });

      await crmService.getLeadById("tenant-1", "lead-1", {
        activityPage: 2,
        activityLimit: 20,
      });

      expect(prisma.lead.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            activities: expect.objectContaining({
              skip: 20,
              take: 20,
            }),
          }),
        }),
      );
    });

    it("getLeadActivities returns paginated activity collection", async () => {
      (prisma.lead.findFirst as any).mockResolvedValue({ id: "lead-1" });
      (prisma.leadActivity.findMany as any).mockResolvedValue([
        { id: "act-1", summary: "Site visit follow-up" },
      ]);
      (prisma.leadActivity.count as any).mockResolvedValue(45);

      const result = await crmService.getLeadActivities("tenant-1", "lead-1", {
        page: 1,
        limit: 10,
      });

      expect(result.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 45,
        totalPages: 5,
      });
      expect(prisma.leadActivity.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { leadId: "lead-1", tenantId: "tenant-1" },
          skip: 0,
          take: 10,
        }),
      );
    });
  });

  describe("RFI Responses Pagination", () => {
    it("getRFIById bounds responses, attachments, and distributions to take: 50", async () => {
      (prisma.rFI.findFirst as any).mockResolvedValue({
        id: "rfi-1",
        dateRequired: new Date(Date.now() + 86400000).toISOString(),
        status: "open",
        responses: [{ id: "resp-1", response: "Approved" }],
        attachments: [],
        distributions: [],
        _count: { responses: 1, attachments: 0, distributions: 0 },
      });

      const result = await RFIService.getRFIById("rfi-1", "tenant-1");

      expect(prisma.rFI.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "rfi-1", tenantId: "tenant-1", deletedAt: null },
          include: expect.objectContaining({
            responses: expect.objectContaining({
              skip: 0,
              take: 50,
            }),
            attachments: expect.objectContaining({
              take: 50,
            }),
            distributions: expect.objectContaining({
              take: 50,
            }),
            _count: expect.objectContaining({
              select: {
                responses: { where: { deletedAt: null } },
                attachments: { where: { deletedAt: null } },
                distributions: { where: { deletedAt: null } },
              },
            }),
          }),
        }),
      );
      expect(result.data).toBeDefined();
    });

    it("getRFIResponses returns paginated child collection", async () => {
      (prisma.rFI.findFirst as any).mockResolvedValue({ id: "rfi-1" });
      (prisma.rFIResponse.findMany as any).mockResolvedValue([
        {
          id: "resp-1",
          response: "Clarification provided",
          responder: { id: "u-1", name: "Architect" },
        },
      ]);
      (prisma.rFIResponse.count as any).mockResolvedValue(8);

      const result = await RFIService.getRFIResponses("rfi-1", "tenant-1", {
        page: 1,
        limit: 5,
      });

      expect(result.data).toEqual({
        items: [
          {
            id: "resp-1",
            response: "Clarification provided",
            responder: { id: "u-1", name: "Architect" },
          },
        ],
        pagination: {
          page: 1,
          limit: 5,
          total: 8,
          totalPages: 2,
        },
      });
      expect(prisma.rFIResponse.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { rfiId: "rfi-1", tenantId: "tenant-1", deletedAt: null },
          skip: 0,
          take: 5,
        }),
      );
    });

    it("getRFIResponses returns NOT_FOUND if RFI does not exist", async () => {
      (prisma.rFI.findFirst as any).mockResolvedValue(null);

      const result = await RFIService.getRFIResponses(
        "missing-rfi",
        "tenant-1",
      );

      expect(result.error).toBe("NOT_FOUND");
    });
  });

  describe("Project Directory & Members Pagination", () => {
    it("getProjectDirectory returns paginated result with pagination metadata", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({ id: "proj-1" });
      (prisma.projectContact.count as any).mockResolvedValue(1);
      (prisma.subcontractor.count as any).mockResolvedValue(0);
      (prisma.projectMember.count as any).mockResolvedValue(1);
      (prisma.projectContact.findMany as any).mockResolvedValue([
        {
          id: "c-1",
          name: "Jane Doe",
          company: "AIA",
          role: "Architect",
          isPrimary: true,
        },
      ]);
      (prisma.subcontractor.findMany as any).mockResolvedValue([]);
      (prisma.projectMember.findMany as any).mockResolvedValue([
        {
          userId: "u-1",
          role: "manager",
          user: { name: "John", email: "j@example.com" },
        },
      ]);

      const result = await DirectoryService.getProjectDirectory(
        "proj-1",
        "tenant-1",
        {
          page: 1,
          limit: 10,
          type: "all",
        },
      );

      expect(result.data).toHaveLength(2);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 2,
        totalPages: 1,
      });
    });

    it("getProjectMembers returns paginated team members", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({ id: "proj-1" });
      (prisma.projectMember.findMany as any).mockResolvedValue([
        {
          id: "m-1",
          userId: "u-1",
          role: "manager",
          createdAt: new Date(),
          user: { id: "u-1", name: "Alice", email: "a@example.com" },
        },
      ]);
      (prisma.projectMember.count as any).mockResolvedValue(22);

      const result = await DirectoryService.getProjectMembers(
        "proj-1",
        "tenant-1",
        {
          page: 2,
          limit: 10,
        },
      );

      expect(result.data).toEqual({
        items: expect.arrayContaining([
          expect.objectContaining({ userId: "u-1", role: "manager" }),
        ]),
        pagination: {
          page: 2,
          limit: 10,
          total: 22,
          totalPages: 3,
        },
      });
      expect(prisma.projectMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { projectId: "proj-1", tenantId: "tenant-1", deletedAt: null },
          skip: 10,
          take: 10,
        }),
      );
    });

    it("getProjectMembers returns NOT_FOUND if project does not exist", async () => {
      (prisma.project.findFirst as any).mockResolvedValue(null);

      const result = await DirectoryService.getProjectMembers(
        "missing-proj",
        "tenant-1",
      );

      expect(result.error).toBe("NOT_FOUND");
    });
  });
});
