/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { customerPortalRoutes } from "@/modules/portals/routes/customer-portal.routes.js";
import * as CustomerService from "@/modules/portals/services/customer.service.js";
import * as TicketService from "@/modules/portals/services/ticket.service.js";

const mockTenantId = "11111111-1111-1111-1111-111111111111";
const mockCustomerId = "22222222-2222-2222-2222-222222222222";
const mockTicketId = "33333333-3333-3333-3333-333333333333";
const mockClaimId = "44444444-4444-4444-4444-444444444444";
const mockUnitId = "55555555-5555-5555-5555-555555555555";

vi.mock("@/common/middleware/customer-auth.guard.js", () => ({
  requireCustomer: vi.fn(async (request) => {
    request.customerId = mockCustomerId;
    request.tenantId = mockTenantId;
  }),
}));

vi.mock("@/modules/portals/services/customer.service.js", () => ({
  getDashboardData: vi.fn(),
}));

vi.mock("@/modules/portals/services/ticket.service.js", () => ({
  getCustomerTickets: vi.fn(),
  getTicketById: vi.fn(),
  createTicket: vi.fn(),
  replyToTicket: vi.fn(),
  closeTicket: vi.fn(),
  getCustomerWarrantyClaims: vi.fn(),
  getWarrantyClaimById: vi.fn(),
  createWarrantyClaim: vi.fn(),
}));

describe("Customer Portal Routes — Tickets, Claims & Lifecycle", () => {
  let app: any;

  beforeEach(async () => {
    vi.clearAllMocks();

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorateRequest("customerId", undefined);
    app.decorateRequest("tenantId", undefined);

    await app.register(customerPortalRoutes, { prefix: "/customer" });
  });

  describe("GET /customer/dashboard", () => {
    it("returns dashboard summary with 200 OK", async () => {
      (CustomerService.getDashboardData as any).mockResolvedValue({
        data: {
          customer: {
            firstName: "Jane",
            lastName: "Doe",
            email: "jane@example.com",
          },
          bookings: [],
          upcomingMilestones: [],
        },
      });

      const res = await app.inject({
        method: "GET",
        url: "/customer/dashboard",
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.customer.firstName).toBe("Jane");
      expect(CustomerService.getDashboardData).toHaveBeenCalledWith(
        mockTenantId,
        mockCustomerId,
      );
    });

    it("returns 404 when customer profile not found", async () => {
      (CustomerService.getDashboardData as any).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "GET",
        url: "/customer/dashboard",
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });
  });

  describe("GET /customer/tickets", () => {
    it("returns paginated tickets with pagination headers", async () => {
      const mockResult = {
        data: [
          {
            id: mockTicketId,
            subject: "Plumbing issue in kitchen",
            status: "open",
            category: "general",
            priority: "medium",
            messages: [],
          },
        ],
        pagination: {
          total: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
        },
      };

      (TicketService.getCustomerTickets as any).mockResolvedValue(mockResult);

      const res = await app.inject({
        method: "GET",
        url: "/customer/tickets?page=1&limit=20&status=open",
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["x-total-count"]).toBe("1");
      expect(res.headers["x-page"]).toBe("1");
      expect(res.headers["x-limit"]).toBe("20");
      expect(res.headers["x-total-pages"]).toBe("1");

      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveLength(1);
      expect(body.pagination.total).toBe(1);
      expect(TicketService.getCustomerTickets).toHaveBeenCalledWith(
        mockTenantId,
        mockCustomerId,
        expect.objectContaining({ page: 1, limit: 20, status: "open" }),
      );
    });
  });

  describe("POST /customer/tickets", () => {
    it("rejects ticket creation with 400 when subject is too short", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/customer/tickets",
        payload: {
          subject: "Hi", // min 5 chars required
          category: "general",
          message: "A detailed message about the issue.",
        },
      });

      expect(res.statusCode).toBe(400);
      expect(TicketService.createTicket).not.toHaveBeenCalled();
    });

    it("creates support ticket successfully", async () => {
      (TicketService.createTicket as any).mockResolvedValue({
        data: {
          id: mockTicketId,
          subject: "Leaking faucet in master bath",
          category: "general",
          status: "open",
        },
      });

      const res = await app.inject({
        method: "POST",
        url: "/customer/tickets",
        payload: {
          subject: "Leaking faucet in master bath",
          category: "general",
          priority: "high",
          message:
            "The faucet has been dripping water constantly since yesterday.",
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe(mockTicketId);
      expect(TicketService.createTicket).toHaveBeenCalledWith(
        mockTenantId,
        mockCustomerId,
        expect.objectContaining({
          subject: "Leaking faucet in master bath",
          category: "general",
          priority: "high",
        }),
      );
    });
  });

  describe("GET /customer/tickets/:id", () => {
    it("rejects with 400 when ID is not a valid UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/customer/tickets/invalid-id-format",
      });

      expect(res.statusCode).toBe(400);
      expect(TicketService.getTicketById).not.toHaveBeenCalled();
    });

    it("returns 404 when ticket is not found", async () => {
      (TicketService.getTicketById as any).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "GET",
        url: `/customer/tickets/${mockTicketId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns ticket details with messages on 200 OK", async () => {
      (TicketService.getTicketById as any).mockResolvedValue({
        data: {
          id: mockTicketId,
          subject: "Broken lock",
          messages: [{ id: "msg-1", content: "Lock does not engage" }],
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/customer/tickets/${mockTicketId}`,
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe(mockTicketId);
      expect(body.data.messages).toHaveLength(1);
    });
  });

  describe("POST /customer/tickets/:id/reply", () => {
    it("rejects reply with 400 when message is empty", async () => {
      const res = await app.inject({
        method: "POST",
        url: `/customer/tickets/${mockTicketId}/reply`,
        payload: {
          message: "",
        },
      });

      expect(res.statusCode).toBe(400);
      expect(TicketService.replyToTicket).not.toHaveBeenCalled();
    });

    it("adds reply to ticket with 200 OK", async () => {
      (TicketService.replyToTicket as any).mockResolvedValue({
        data: {
          id: "msg-2",
          ticketId: mockTicketId,
          content: "Thank you for looking into this.",
        },
      });

      const res = await app.inject({
        method: "POST",
        url: `/customer/tickets/${mockTicketId}/reply`,
        payload: {
          message: "Thank you for looking into this.",
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe("msg-2");
      expect(TicketService.replyToTicket).toHaveBeenCalledWith(
        mockTenantId,
        mockCustomerId,
        mockTicketId,
        expect.objectContaining({
          message: "Thank you for looking into this.",
        }),
      );
    });
  });

  describe("PATCH /customer/tickets/:id/close", () => {
    it("closes ticket successfully with 200 OK", async () => {
      (TicketService.closeTicket as any).mockResolvedValue({
        data: {
          id: mockTicketId,
          status: "closed",
        },
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/customer/tickets/${mockTicketId}/close`,
        payload: {
          reason: "Issue resolved by technician",
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.status).toBe("closed");
      expect(TicketService.closeTicket).toHaveBeenCalledWith(
        mockTenantId,
        mockCustomerId,
        mockTicketId,
        expect.objectContaining({ reason: "Issue resolved by technician" }),
      );
    });

    it("returns 404 when closing nonexistent ticket", async () => {
      (TicketService.closeTicket as any).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/customer/tickets/${mockTicketId}/close`,
        payload: {},
      });

      expect(res.statusCode).toBe(404);
    });
  });

  describe("GET /customer/warranty-claims", () => {
    it("returns paginated warranty claims with pagination headers", async () => {
      const mockResult = {
        data: [
          {
            id: mockClaimId,
            title: "HVAC cooling issue",
            status: "submitted",
          },
        ],
        pagination: {
          total: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
        },
      };

      (TicketService.getCustomerWarrantyClaims as any).mockResolvedValue(
        mockResult,
      );

      const res = await app.inject({
        method: "GET",
        url: "/customer/warranty-claims?page=1&limit=20&status=submitted",
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["x-total-count"]).toBe("1");
      expect(res.headers["x-page"]).toBe("1");
      expect(res.headers["x-limit"]).toBe("20");
      expect(res.headers["x-total-pages"]).toBe("1");

      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveLength(1);
      expect(TicketService.getCustomerWarrantyClaims).toHaveBeenCalledWith(
        mockTenantId,
        mockCustomerId,
        expect.objectContaining({ page: 1, limit: 20, status: "submitted" }),
      );
    });
  });

  describe("GET /customer/warranty-claims/:id", () => {
    it("rejects non-UUID claim ID with 400", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/customer/warranty-claims/123",
      });

      expect(res.statusCode).toBe(400);
    });

    it("returns 404 when warranty claim not found", async () => {
      (TicketService.getWarrantyClaimById as any).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "GET",
        url: `/customer/warranty-claims/${mockClaimId}`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns warranty claim detail with 200 OK", async () => {
      (TicketService.getWarrantyClaimById as any).mockResolvedValue({
        data: {
          id: mockClaimId,
          title: "HVAC cooling issue",
          status: "submitted",
          unit: { id: mockUnitId, unitNumber: "101" },
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/customer/warranty-claims/${mockClaimId}`,
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe(mockClaimId);
    });
  });

  describe("POST /customer/warranty-claims", () => {
    it("returns 403 when claiming warranty for unowned unit", async () => {
      (TicketService.createWarrantyClaim as any).mockResolvedValue({
        error: "FORBIDDEN",
        message: "Cannot claim warranty for an unowned unit",
      });

      const res = await app.inject({
        method: "POST",
        url: "/customer/warranty-claims",
        payload: {
          unitId: mockUnitId,
          title: "Electrical outlet malfunction",
          description: "Outlet in guest bedroom has no power.",
        },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("creates warranty claim with 200 OK", async () => {
      (TicketService.createWarrantyClaim as any).mockResolvedValue({
        data: {
          id: mockClaimId,
          unitId: mockUnitId,
          title: "Electrical outlet malfunction",
        },
      });

      const res = await app.inject({
        method: "POST",
        url: "/customer/warranty-claims",
        payload: {
          unitId: mockUnitId,
          title: "Electrical outlet malfunction",
          description: "Outlet in guest bedroom has no power.",
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe(mockClaimId);
    });
  });
});
