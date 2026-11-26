/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { CrmService } from "@/modules/crm/services/crm.service.js";
import type { PrismaClient } from "@pillar/database";

const { mockTx } = vi.hoisted(() => {
  return {
    mockTx: {
      lead: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      unit: {
        findFirst: vi.fn(),
        updateMany: vi.fn(),
      },
      booking: {
        create: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
      },
      leadActivity: {
        create: vi.fn(),
        findFirst: vi.fn(),
        delete: vi.fn(),
        deleteMany: vi.fn(),
      },
      siteVisit: {
        create: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
      },
      user: {
        findFirst: vi.fn(),
      },
    },
  };
});

vi.mock("@pillar/database", async () => {
  const actual = await vi.importActual<any>("@pillar/database");
  return {
    ...actual,
    runInTransaction: vi.fn((cb) => cb(mockTx)),
  };
});

describe("CrmService Unit Suite", () => {
  let mockPrisma: any;
  let crmService: CrmService;

  beforeEach(() => {
    vi.clearAllMocks();

    mockPrisma = mockTx;

    mockPrisma.lead.findMany.mockResolvedValue([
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
    ]);
    mockPrisma.lead.count.mockResolvedValue(15);
    mockPrisma.lead.create.mockImplementation((args: any) =>
      Promise.resolve({
        id: "lead-new-1",
        ...args.data,
        assignedTo: null,
      }),
    );
    mockPrisma.lead.findFirst.mockResolvedValue({
      id: "lead-101",
      tenantId: "tenant-101",
      name: "Alice Johnson",
      activities: [],
      siteVisits: [],
      bookings: [],
    });
    mockPrisma.lead.update.mockImplementation((args: any) =>
      Promise.resolve({
        id: args.where.id,
        name: args.data.name,
      }),
    );
    mockPrisma.lead.updateMany.mockResolvedValue({ count: 1 });

    mockPrisma.unit.findFirst.mockResolvedValue({
      id: "unit-201",
      tenantId: "tenant-101",
      status: "available",
      deletedAt: null,
    });
    mockPrisma.unit.updateMany.mockResolvedValue({ count: 1 });

    mockPrisma.booking.create.mockImplementation((args: any) =>
      Promise.resolve({
        id: "booking-301",
        ...args.data,
      }),
    );
    mockPrisma.booking.findMany.mockResolvedValue([
      {
        id: "booking-301",
        tenantId: "tenant-101",
        leadId: "lead-101",
        unitId: "unit-201",
        agreementValue: 500000,
        bookingAmount: 50000,
        status: "booked",
        createdAt: new Date(),
        lead: { id: "lead-101", name: "Alice Johnson" },
        unit: { id: "unit-201", unitNumber: "A-101" },
      },
    ]);
    mockPrisma.booking.count.mockResolvedValue(1);
    mockPrisma.booking.findFirst.mockResolvedValue({
      id: "booking-301",
      tenantId: "tenant-101",
      leadId: "lead-101",
      unitId: "unit-201",
      agreementValue: 500000,
      bookingAmount: 50000,
      status: "booked",
      createdAt: new Date(),
      lead: { id: "lead-101", name: "Alice Johnson" },
      unit: { id: "unit-201", unitNumber: "A-101" },
    });

    mockPrisma.leadActivity.create.mockImplementation((args: any) =>
      Promise.resolve({
        id: "act-1",
        ...args.data,
      }),
    );

    crmService = new CrmService(mockPrisma as unknown as PrismaClient);
  });

  describe("getLeads Pagination & Filtering", () => {
    it("should return items and pagination metadata with default page/limit", async () => {
      const result = await crmService.getLeads("tenant-101");

      expect(result).toHaveProperty("items");
      expect(result).toHaveProperty("pagination");
      expect((result as any).meta).toBeUndefined();
      expect((result.data as any).meta).toBeUndefined();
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

      expect("error" in result).toBe(false);
      if ("error" in result) throw new Error("Unexpected error");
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

  describe("getLeadById & updateLead", () => {
    it("should return NOT_FOUND error when lead is not found in tenant", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue(null);

      const result = await crmService.getLeadById(
        "tenant-101",
        "non-existent-lead",
      );
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("should return NOT_FOUND error when updating lead that is not in tenant", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue(null);

      const result = await crmService.updateLead(
        "tenant-101",
        "non-existent-lead",
        { name: "New Name" },
      );
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("should return NOT_FOUND error when fetching activities for non-existent lead", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue(null);

      const result = await crmService.getLeadActivities(
        "tenant-101",
        "non-existent-lead",
      );
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("should return NOT_FOUND error when creating activity for non-existent lead", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue(null);

      const result = await crmService.createLeadActivity(
        "tenant-101",
        "non-existent-lead",
        "user-1",
        { type: "call", summary: "intro" },
      );
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("should update lead when found in tenant", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue({
        id: "lead-1",
        tenantId: "tenant-101",
        name: "Alice Johnson",
      });

      const updated = await crmService.updateLead("tenant-101", "lead-1", {
        name: "Alice J. Smith",
      });

      expect("data" in updated).toBe(true);
      if (!("data" in updated)) throw new Error("Expected data");
      expect(updated.data.name).toBe("Alice J. Smith");
      expect(mockPrisma.lead.update).toHaveBeenCalledWith({
        where: { id: "lead-1", tenantId: "tenant-101" },
        data: { name: "Alice J. Smith" },
      });
    });
  });

  describe("createBooking Tenant & State Validation", () => {
    it("should successfully create a booking when lead and unit are valid and available", async () => {
      const bookingData = {
        leadId: "lead-101",
        unitId: "unit-201",
        agreementValue: 500000,
        bookingAmount: 50000,
      };

      const result = await crmService.createBooking("tenant-101", bookingData);

      expect("data" in result).toBe(true);
      if (!("data" in result)) throw new Error("Expected data");
      expect(result.data.status).toBe("booked");
      expect(result.data.tenantId).toBe("tenant-101");
      expect(mockPrisma.booking.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: "tenant-101",
          leadId: "lead-101",
          unitId: "unit-201",
          status: "booked",
        }),
      });
      expect(mockPrisma.unit.updateMany).toHaveBeenCalledWith({
        where: {
          id: "unit-201",
          tenantId: "tenant-101",
          status: "available",
          deletedAt: null,
        },
        data: { status: "booked" },
      });
      expect(mockPrisma.lead.updateMany).toHaveBeenCalledWith({
        where: {
          id: "lead-101",
          tenantId: "tenant-101",
          deletedAt: null,
        },
        data: { status: "booked" },
      });
    });

    it("should reject booking if lead does not belong to tenant", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue(null);

      const result = await crmService.createBooking("tenant-101", {
        leadId: "cross-tenant-lead",
        unitId: "unit-201",
        agreementValue: 500000,
        bookingAmount: 50000,
      });

      expect(result.error).toBe("LEAD_NOT_FOUND");
    });

    it("should reject booking if unit does not belong to tenant", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue({
        id: "lead-101",
        tenantId: "tenant-101",
      });
      mockPrisma.unit.findFirst.mockResolvedValue(null);

      const result = await crmService.createBooking("tenant-101", {
        leadId: "lead-101",
        unitId: "cross-tenant-unit",
        agreementValue: 500000,
        bookingAmount: 50000,
      });

      expect(result.error).toBe("UNIT_NOT_FOUND");
    });

    it("should reject booking if unit is not in available status", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue({
        id: "lead-101",
        tenantId: "tenant-101",
      });
      mockPrisma.unit.findFirst.mockResolvedValue({
        id: "unit-201",
        tenantId: "tenant-101",
        status: "booked", // Already booked!
      });

      const result = await crmService.createBooking("tenant-101", {
        leadId: "lead-101",
        unitId: "unit-201",
        agreementValue: 500000,
        bookingAmount: 50000,
      });

      expect(result.error).toBe("UNIT_NOT_AVAILABLE");
    });

    it("should reject booking on race condition where unit becomes unavailable during update", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue({
        id: "lead-101",
        tenantId: "tenant-101",
      });
      mockPrisma.unit.findFirst.mockResolvedValue({
        id: "unit-201",
        tenantId: "tenant-101",
        status: "available",
      });
      mockPrisma.unit.updateMany.mockResolvedValue({ count: 0 }); // Concurrent transaction took it!

      const result = await crmService.createBooking("tenant-101", {
        leadId: "lead-101",
        unitId: "unit-201",
        agreementValue: 500000,
        bookingAmount: 50000,
      });

      expect(result.error).toBe("CONFLICT");
    });
  });

  describe("deleteLead (Soft Delete)", () => {
    it("should soft delete a lead by setting deletedAt", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue({
        id: "lead-1",
        tenantId: "tenant-101",
        name: "Alice Johnson",
        deletedAt: null,
      });
      mockPrisma.lead.update.mockResolvedValue({
        id: "lead-1",
        tenantId: "tenant-101",
        name: "Alice Johnson",
        deletedAt: new Date(),
      });

      const result = await crmService.deleteLead("tenant-101", "lead-1");

      expect("data" in result).toBe(true);
      if (!("data" in result)) throw new Error("Expected data");
      expect(result.data.id).toBe("lead-1");
      expect(mockPrisma.lead.update).toHaveBeenCalledWith({
        where: { id: "lead-1", tenantId: "tenant-101" },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it("should return NOT_FOUND if lead does not exist in tenant or is already deleted", async () => {
      mockPrisma.lead.findFirst.mockResolvedValue(null);

      const result = await crmService.deleteLead("tenant-101", "non-existent");

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(mockPrisma.lead.update).not.toHaveBeenCalled();
    });
  });

  describe("getBookings (Listing & Filtering)", () => {
    it("should return bookings and pagination metadata", async () => {
      const result = await crmService.getBookings("tenant-101");

      expect("data" in result).toBe(true);
      if (!("data" in result)) throw new Error("Expected data");
      expect(result.data.items).toHaveLength(1);
      expect(result.data.pagination).toEqual({
        page: 1,
        limit: 50,
        total: 1,
        totalPages: 1,
      });

      expect(mockPrisma.booking.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-101", deletedAt: null },
          skip: 0,
          take: 50,
          orderBy: { createdAt: "desc" },
        }),
      );
    });

    it("should filter bookings by status, leadId, and unitId", async () => {
      await crmService.getBookings("tenant-101", {
        status: "booked",
        leadId: "lead-101",
        unitId: "unit-201",
      });

      expect(mockPrisma.booking.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-101",
            deletedAt: null,
            status: "booked",
            leadId: "lead-101",
            unitId: "unit-201",
          }),
        }),
      );
    });

    it("should filter bookings by projectId and search string", async () => {
      await crmService.getBookings("tenant-101", {
        projectId: "proj-101",
        search: "Alice",
      });

      expect(mockPrisma.booking.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-101",
            deletedAt: null,
            AND: expect.arrayContaining([
              {
                OR: [
                  { lead: { projectId: "proj-101" } },
                  { unit: { floor: { tower: { projectId: "proj-101" } } } },
                ],
              },
              {
                OR: [
                  {
                    lead: { name: { contains: "Alice", mode: "insensitive" } },
                  },
                  {
                    lead: { email: { contains: "Alice", mode: "insensitive" } },
                  },
                  {
                    lead: { phone: { contains: "Alice", mode: "insensitive" } },
                  },
                  {
                    unit: {
                      unitNumber: { contains: "Alice", mode: "insensitive" },
                    },
                  },
                ],
              },
            ]),
          }),
        }),
      );
    });
  });

  describe("getBookingById", () => {
    it("should return booking by ID when found in tenant", async () => {
      const result = await crmService.getBookingById(
        "tenant-101",
        "booking-301",
      );

      expect("data" in result).toBe(true);
      if (!("data" in result)) throw new Error("Expected data");
      expect(result.data.id).toBe("booking-301");
      expect(mockPrisma.booking.findFirst).toHaveBeenCalledWith({
        where: { id: "booking-301", tenantId: "tenant-101", deletedAt: null },
        include: expect.objectContaining({
          lead: expect.any(Object),
          unit: expect.any(Object),
          customerBooking: true,
        }),
      });
    });

    it("should return NOT_FOUND error when booking does not exist in tenant", async () => {
      mockPrisma.booking.findFirst.mockResolvedValue(null);

      const result = await crmService.getBookingById(
        "tenant-101",
        "missing-id",
      );

      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("deleteLeadActivity", () => {
    it("should successfully delete activity when lead and activity exist in tenant", async () => {
      mockPrisma.lead.findFirst.mockResolvedValueOnce({
        id: "lead-101",
        tenantId: "tenant-101",
      });
      mockPrisma.leadActivity.findFirst.mockResolvedValueOnce({
        id: "act-101",
        leadId: "lead-101",
        tenantId: "tenant-101",
      });
      mockPrisma.leadActivity.deleteMany.mockResolvedValueOnce({
        count: 1,
      });

      const result = await crmService.deleteLeadActivity(
        "tenant-101",
        "lead-101",
        "act-101",
      );

      expect(result).toEqual({ data: { success: true, id: "act-101" } });
      expect(mockPrisma.lead.findFirst).toHaveBeenCalledWith({
        where: { id: "lead-101", tenantId: "tenant-101", deletedAt: null },
      });
      expect(mockPrisma.leadActivity.findFirst).toHaveBeenCalledWith({
        where: { id: "act-101", leadId: "lead-101", tenantId: "tenant-101" },
      });
      expect(mockPrisma.leadActivity.deleteMany).toHaveBeenCalledWith({
        where: { id: "act-101", leadId: "lead-101", tenantId: "tenant-101" },
      });
    });

    it("should return LEAD_NOT_FOUND when lead does not exist in tenant", async () => {
      mockPrisma.lead.findFirst.mockResolvedValueOnce(null);

      const result = await crmService.deleteLeadActivity(
        "tenant-101",
        "missing-lead",
        "act-101",
      );

      expect(result).toEqual({ error: "LEAD_NOT_FOUND" });
      expect(mockPrisma.leadActivity.delete).not.toHaveBeenCalled();
    });

    it("should return NOT_FOUND when activity does not exist or belongs to another lead/tenant", async () => {
      mockPrisma.lead.findFirst.mockResolvedValueOnce({
        id: "lead-101",
        tenantId: "tenant-101",
      });
      mockPrisma.leadActivity.findFirst.mockResolvedValueOnce(null);

      const result = await crmService.deleteLeadActivity(
        "tenant-101",
        "lead-101",
        "missing-act",
      );

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(mockPrisma.leadActivity.delete).not.toHaveBeenCalled();
    });
  });

  describe("createSiteVisit", () => {
    it("should successfully schedule a site visit when lead and assigned user exist", async () => {
      mockPrisma.lead.findFirst.mockResolvedValueOnce({
        id: "lead-101",
        tenantId: "tenant-101",
      });
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: "user-101",
        name: "Agent Smith",
      });
      const scheduledAt = new Date().toISOString();
      mockPrisma.siteVisit.create.mockResolvedValueOnce({
        id: "visit-101",
        tenantId: "tenant-101",
        leadId: "lead-101",
        assignedToId: "user-101",
        scheduledAt: new Date(scheduledAt),
        unitIds: ["unit-201"],
        status: "scheduled",
        assignedTo: {
          id: "user-101",
          name: "Agent Smith",
          email: "agent@example.com",
          phone: "+15550000",
          avatarUrl: null,
        },
      });

      const result = await crmService.createSiteVisit(
        "tenant-101",
        "lead-101",
        {
          assignedToId: "user-101",
          scheduledAt,
          unitIds: ["unit-201"],
        },
      );

      if ("error" in result) {
        throw new Error(`Unexpected error: ${result.error}`);
      }
      expect(result.id).toBe("visit-101");
      expect(mockPrisma.lead.findFirst).toHaveBeenCalledWith({
        where: { id: "lead-101", tenantId: "tenant-101", deletedAt: null },
      });
      expect(mockPrisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: "user-101" },
      });
      expect(mockPrisma.siteVisit.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: "tenant-101",
            leadId: "lead-101",
            assignedToId: "user-101",
            unitIds: ["unit-201"],
            status: "scheduled",
          }),
        }),
      );
    });

    it("should return LEAD_NOT_FOUND when lead does not exist", async () => {
      mockPrisma.lead.findFirst.mockResolvedValueOnce(null);

      const result = await crmService.createSiteVisit(
        "tenant-101",
        "missing-lead",
        {
          assignedToId: "user-101",
          scheduledAt: new Date().toISOString(),
          unitIds: [],
        },
      );

      expect(result).toEqual({ error: "LEAD_NOT_FOUND" });
      expect(mockPrisma.siteVisit.create).not.toHaveBeenCalled();
    });

    it("should return USER_NOT_FOUND when assigned user does not exist", async () => {
      mockPrisma.lead.findFirst.mockResolvedValueOnce({
        id: "lead-101",
        tenantId: "tenant-101",
      });
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);

      const result = await crmService.createSiteVisit(
        "tenant-101",
        "lead-101",
        {
          assignedToId: "missing-user",
          scheduledAt: new Date().toISOString(),
          unitIds: [],
        },
      );

      expect(result).toEqual({ error: "USER_NOT_FOUND" });
      expect(mockPrisma.siteVisit.create).not.toHaveBeenCalled();
    });
  });

  describe("getLeadSiteVisits (CRM-10)", () => {
    it("should return paginated site visits for a lead", async () => {
      mockPrisma.lead.findFirst.mockResolvedValueOnce({ id: "lead-101" });
      mockPrisma.siteVisit.findMany.mockResolvedValueOnce([
        {
          id: "visit-101",
          tenantId: "tenant-101",
          leadId: "lead-101",
          status: "scheduled",
          assignedTo: { id: "user-101", name: "Agent Smith" },
        },
      ]);
      mockPrisma.siteVisit.count.mockResolvedValueOnce(1);

      const result = await crmService.getLeadSiteVisits(
        "tenant-101",
        "lead-101",
        { page: 1, limit: 10, status: "scheduled" },
      );

      if ("error" in result) {
        throw new Error(`Unexpected error: ${result.error}`);
      }
      expect(result.data.items).toHaveLength(1);
      expect(result.data.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      });
      expect(mockPrisma.siteVisit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            leadId: "lead-101",
            tenantId: "tenant-101",
            deletedAt: null,
            status: "scheduled",
          },
          skip: 0,
          take: 10,
        }),
      );
    });

    it("should return LEAD_NOT_FOUND when lead does not exist", async () => {
      mockPrisma.lead.findFirst.mockResolvedValueOnce(null);

      const result = await crmService.getLeadSiteVisits(
        "tenant-101",
        "missing-lead",
      );

      expect(result).toEqual({ error: "LEAD_NOT_FOUND" });
      expect(mockPrisma.siteVisit.findMany).not.toHaveBeenCalled();
    });
  });
});
