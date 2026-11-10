/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import * as TicketService from "@/modules/portals/services/ticket.service.js";

const mockTenantId = "11111111-1111-1111-1111-111111111111";
const mockCustomerId = "22222222-2222-2222-2222-222222222222";
const mockTicketId = "33333333-3333-3333-3333-333333333333";
const mockClaimId = "44444444-4444-4444-4444-444444444444";
const mockUnitId = "55555555-5555-5555-5555-555555555555";

vi.mock("@pillar/database", () => ({
  prisma: {
    customerTicket: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    customerTicketMessage: {
      create: vi.fn(),
    },
    warrantyClaim: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
    customerAccount: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

describe("Ticket Service — Tickets & Warranty Claims", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getCustomerTickets", () => {
    it("returns paginated tickets with total and page info", async () => {
      const mockTickets = [
        {
          id: mockTicketId,
          subject: "Water leak",
          status: "open",
          messages: [],
        },
      ];
      (prisma.$transaction as any).mockResolvedValue([mockTickets, 1]);

      const result = await TicketService.getCustomerTickets(
        mockTenantId,
        mockCustomerId,
        { page: 1, limit: 10, status: "open" },
      );

      expect(result.data).toHaveLength(1);
      expect(result.pagination).toEqual({
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });

  describe("getTicketById", () => {
    it("returns NOT_FOUND when ticket does not exist or does not belong to customer", async () => {
      (prisma.customerTicket.findFirst as any).mockResolvedValue(null);

      const result = await TicketService.getTicketById(
        mockTenantId,
        mockCustomerId,
        mockTicketId,
      );

      expect(result).toEqual({
        error: "NOT_FOUND",
        message: "Ticket not found",
      });
      expect(prisma.customerTicket.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: mockTicketId,
            tenantId: mockTenantId,
            customerAccountId: mockCustomerId,
          },
        }),
      );
    });

    it("returns ticket when found", async () => {
      const mockTicket = {
        id: mockTicketId,
        subject: "Test Ticket",
        messages: [],
      };
      (prisma.customerTicket.findFirst as any).mockResolvedValue(mockTicket);

      const result = await TicketService.getTicketById(
        mockTenantId,
        mockCustomerId,
        mockTicketId,
      );

      expect(result.error).toBeUndefined();
      expect(result.data?.id).toBe(mockTicketId);
    });
  });

  describe("createTicket", () => {
    it("creates ticket with nested message", async () => {
      const mockTicket = { id: mockTicketId, subject: "AC Issue" };
      (prisma.customerTicket.create as any).mockResolvedValue(mockTicket);

      const result = await TicketService.createTicket(
        mockTenantId,
        mockCustomerId,
        {
          subject: "AC Issue in master bedroom",
          category: "general",
          priority: "high",
          message: "The AC unit is blowing warm air.",
        },
      );

      expect(result.data?.id).toBe(mockTicketId);
      expect(prisma.customerTicket.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: mockTenantId,
          customerAccountId: mockCustomerId,
          subject: "AC Issue in master bedroom",
        }),
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });
    });
  });

  describe("replyToTicket", () => {
    it("returns NOT_FOUND if ticket does not exist", async () => {
      (prisma.customerTicket.findFirst as any).mockResolvedValue(null);

      const result = await TicketService.replyToTicket(
        mockTenantId,
        mockCustomerId,
        mockTicketId,
        { message: "Still waiting" },
      );

      expect(result.error).toBe("NOT_FOUND");
    });

    it("adds reply and updates ticket timestamp", async () => {
      (prisma.customerTicket.findFirst as any).mockResolvedValue({
        id: mockTicketId,
      });
      (prisma.customerTicketMessage.create as any).mockResolvedValue({
        id: "msg-1",
        content: "Still waiting",
      });
      (prisma.customerTicket.update as any).mockResolvedValue({});

      const result = await TicketService.replyToTicket(
        mockTenantId,
        mockCustomerId,
        mockTicketId,
        { message: "Still waiting" },
      );

      expect(result.data?.content).toBe("Still waiting");
      expect(prisma.customerTicketMessage.create).toHaveBeenCalled();
      expect(prisma.customerTicket.update).toHaveBeenCalledWith({
        where: { id: mockTicketId },
        data: expect.objectContaining({ updatedAt: expect.any(Date) }),
      });
    });
  });

  describe("closeTicket", () => {
    it("returns NOT_FOUND if ticket does not exist", async () => {
      (prisma.customerTicket.findFirst as any).mockResolvedValue(null);

      const result = await TicketService.closeTicket(
        mockTenantId,
        mockCustomerId,
        mockTicketId,
      );

      expect(result.error).toBe("NOT_FOUND");
    });

    it("closes ticket and appends reason message when provided", async () => {
      (prisma.customerTicket.findFirst as any).mockResolvedValue({
        id: mockTicketId,
      });
      (prisma.customerTicketMessage.create as any).mockResolvedValue({});
      (prisma.customerTicket.update as any).mockResolvedValue({
        id: mockTicketId,
        status: "closed",
        messages: [],
      });

      const result = await TicketService.closeTicket(
        mockTenantId,
        mockCustomerId,
        mockTicketId,
        { reason: "Fixed by contractor" },
      );

      expect(result.data?.status).toBe("closed");
      expect(prisma.customerTicketMessage.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          content: "Ticket closed by customer: Fixed by contractor",
        }),
      });
      expect(prisma.customerTicket.update).toHaveBeenCalledWith({
        where: { id: mockTicketId },
        data: expect.objectContaining({
          status: "closed",
          resolvedAt: expect.any(Date),
        }),
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });
    });
  });

  describe("getCustomerWarrantyClaims", () => {
    it("returns paginated warranty claims", async () => {
      const mockClaims = [{ id: mockClaimId, title: "Paint peeling" }];
      (prisma.$transaction as any).mockResolvedValue([mockClaims, 1]);

      const result = await TicketService.getCustomerWarrantyClaims(
        mockTenantId,
        mockCustomerId,
        { page: 1, limit: 10 },
      );

      expect(result.data).toHaveLength(1);
      expect(result.pagination.total).toBe(1);
    });
  });

  describe("getWarrantyClaimById", () => {
    it("returns NOT_FOUND when warranty claim does not exist", async () => {
      (prisma.warrantyClaim.findFirst as any).mockResolvedValue(null);

      const result = await TicketService.getWarrantyClaimById(
        mockTenantId,
        mockCustomerId,
        mockClaimId,
      );

      expect(result.error).toBe("NOT_FOUND");
    });

    it("returns warranty claim when found", async () => {
      (prisma.warrantyClaim.findFirst as any).mockResolvedValue({
        id: mockClaimId,
        title: "Roof leak",
      });

      const result = await TicketService.getWarrantyClaimById(
        mockTenantId,
        mockCustomerId,
        mockClaimId,
      );

      expect(result.data?.id).toBe(mockClaimId);
    });
  });

  describe("createWarrantyClaim", () => {
    it("returns FORBIDDEN when customer does not own the claimed unit", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: mockCustomerId,
        customerBookings: [{ booking: { unitId: "other-unit-id" } }],
      });

      const result = await TicketService.createWarrantyClaim(
        mockTenantId,
        mockCustomerId,
        {
          unitId: mockUnitId,
          title: "Broken window",
          description: "Crack on the living room window pane.",
        },
      );

      expect(result.error).toBe("FORBIDDEN");
      expect(prisma.warrantyClaim.create).not.toHaveBeenCalled();
    });

    it("creates warranty claim when customer owns unit", async () => {
      (prisma.customerAccount.findFirst as any).mockResolvedValue({
        id: mockCustomerId,
        customerBookings: [{ booking: { unitId: mockUnitId } }],
      });
      (prisma.warrantyClaim.create as any).mockResolvedValue({
        id: mockClaimId,
        unitId: mockUnitId,
        title: "Broken window",
      });

      const result = await TicketService.createWarrantyClaim(
        mockTenantId,
        mockCustomerId,
        {
          unitId: mockUnitId,
          title: "Broken window",
          description: "Crack on the living room window pane.",
        },
      );

      expect(result.error).toBeUndefined();
      expect(result.data?.id).toBe(mockClaimId);
      expect(prisma.warrantyClaim.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: mockTenantId,
          customerAccountId: mockCustomerId,
          unitId: mockUnitId,
        }),
        include: { unit: true },
      });
    });
  });
});
