import { describe, it, expect, beforeEach, vi } from "vitest";
import { CrmService } from "@/modules/crm/services/crm.service.js";
import type { PrismaClient } from "@pillar/database";

describe("CrmService Unit Suite", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let mockPrisma: any;
  let crmService: CrmService;

  beforeEach(() => {
    mockPrisma = {
      lead: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "lead-1",
            tenantId: "tenant-101",
            name: "Alice Johnson",
            email: "alice@example.com",
            phone: "+15550001",
            status: "new",
            source: "website",
            notes: "Interested in 2BHK corner unit",
            assignedTo: { id: "user-1", name: "Agent Smith", avatarUrl: null },
            createdAt: new Date(),
          },
        ]),
        count: vi.fn().mockResolvedValue(15),
        create: vi.fn().mockImplementation((args) =>
          Promise.resolve({
            id: "lead-new-1",
            ...args.data,
            assignedTo: null,
          }),
        ),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: "lead-1",
          tenantId: "tenant-101",
          name: "Alice Johnson",
          activities: [],
          siteVisits: [],
          bookings: [],
        }),
        update: vi.fn().mockImplementation((args) =>
          Promise.resolve({
            id: args.where.id,
            tenantId: args.where.tenantId,
            ...args.data,
          }),
        ),
      },
      leadActivity: {
        create: vi.fn().mockImplementation((args) =>
          Promise.resolve({
            id: "act-1",
            ...args.data,
          }),
        ),
      },
    };

    crmService = new CrmService(mockPrisma as unknown as PrismaClient);
  });

  describe("getLeads Pagination & Filtering", () => {
    it("should return items and pagination metadata with default page/limit", async () => {
      const result = await crmService.getLeads("tenant-101");

      expect(result).toHaveProperty("items");
      expect(result).toHaveProperty("pagination");
      expect(result.pagination).toEqual({
        page: 1,
        limit: 50,
        total: 15,
        totalPages: 1,
      });

      expect(mockPrisma.lead.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-101", deletedAt: null },
          skip: 0,
          take: 50,
          orderBy: { createdAt: "desc" },
        }),
      );
      expect(mockPrisma.lead.count).toHaveBeenCalledWith({
        where: { tenantId: "tenant-101", deletedAt: null },
      });
    });

    it("should calculate correct skip and totalPages with custom pagination params", async () => {
      mockPrisma.lead.count.mockResolvedValue(45);

      const result = await crmService.getLeads("tenant-101", {
        page: 3,
        limit: 10,
      });

      expect(result.pagination).toEqual({
        page: 3,
        limit: 10,
        total: 45,
        totalPages: 5,
      });

      expect(mockPrisma.lead.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 10,
        }),
      );
    });

    it("should apply text search filter across name, email, phone, and notes", async () => {
      await crmService.getLeads("tenant-101", {
        search: "Alice",
      });

      expect(mockPrisma.lead.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-101",
            deletedAt: null,
            OR: [
              { name: { contains: "Alice", mode: "insensitive" } },
              { email: { contains: "Alice", mode: "insensitive" } },
              { phone: { contains: "Alice", mode: "insensitive" } },
              { notes: { contains: "Alice", mode: "insensitive" } },
            ],
          }),
        }),
      );
    });

    it("should filter by status, projectId, assignedToId, and source", async () => {
      await crmService.getLeads("tenant-101", {
        status: "qualified",
        projectId: "proj-101",
        assignedToId: "user-101",
        source: "referral",
      });

      expect(mockPrisma.lead.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-101",
            deletedAt: null,
            status: "qualified",
            projectId: "proj-101",
            assignedToId: "user-101",
            source: "referral",
          }),
        }),
      );
    });
  });

  describe("createLead", () => {
    it("should create lead with tenantId scoping", async () => {
      const result = await crmService.createLead("tenant-101", {
        name: "Bob Builder",
        email: "bob@example.com",
        source: "walk_in",
        status: "new",
      });

      expect(result.name).toBe("Bob Builder");
      expect(result.tenantId).toBe("tenant-101");
      expect(mockPrisma.lead.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: "tenant-101",
            name: "Bob Builder",
          }),
        }),
      );
    });
  });
});
