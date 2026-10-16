/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { crmRoutes } from "@/modules/crm/routes/crm.routes.js";

vi.mock("@pillar/database", () => ({
  prisma: {},
}));

const mockService = {
  createLead: vi.fn(),
  getLeads: vi.fn(),
  getLeadById: vi.fn(),
  getLeadActivities: vi.fn(),
  updateLead: vi.fn(),
  deleteLead: vi.fn(),
  createLeadActivity: vi.fn(),
  createBooking: vi.fn(),
  getBookings: vi.fn(),
  getBookingById: vi.fn(),
  deleteLeadActivity: vi.fn(),
  createSiteVisit: vi.fn(),
  getLeadSiteVisits: vi.fn(),
};

vi.mock("@/modules/crm/services/crm.service.js", () => {
  return {
    CrmService: class {
      constructor() {
        return mockService;
      }
    },
  };
});

describe("CRM Routes Suite (Idempotency & CRUD)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockLeadId = "33333333-3333-3333-3333-333333333333";
  const mockUnitId = "44444444-4444-4444-4444-444444444444";
  const mockBookingId = "55555555-5555-5555-5555-555555555555";
  const mockActivityId = "66666666-6666-6666-6666-666666666666";

  let app: any;
  let currentRole: Role | undefined;
  let lastReq: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorate("prisma", {} as any);
    app.decorate(
      "requireIdempotency",
      vi.fn(async () => {}),
    );

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
      vi.spyOn(req.log, "info");
      lastReq = req;
    });

    await app.register(crmRoutes, { prefix: "/crm" });
    await app.ready();
  });

  describe("GET /crm/leads (Clean Response Structure)", () => {
    it("returns paginated leads with clean pagination and no duplicate meta", async () => {
      mockService.getLeads.mockResolvedValueOnce({
        data: {
          items: [
            {
              id: mockLeadId,
              name: "Lead 1",
            },
          ],
          pagination: {
            page: 1,
            limit: 50,
            total: 1,
            totalPages: 1,
          },
        },
      });

      const response = await app.inject({
        method: "GET",
        url: "/crm/leads",
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("items");
      expect(body.data).toHaveProperty("pagination");
      expect(body.data.meta).toBeUndefined();
      expect(body.data.pagination).toEqual({
        page: 1,
        limit: 50,
        total: 1,
        totalPages: 1,
      });
      expect(mockService.getLeads).toHaveBeenCalledWith(
        mockTenantId,
        expect.anything(),
      );
    });
  });

  describe("POST /crm/bookings (Idempotency Verification)", () => {
    it("should invoke fastify.requireIdempotency and create booking", async () => {
      mockService.createBooking.mockResolvedValueOnce({
        data: {
          id: mockBookingId,
          tenantId: mockTenantId,
          leadId: mockLeadId,
          unitId: mockUnitId,
          status: "booked",
        },
      });

      const response = await app.inject({
        method: "POST",
        url: "/crm/bookings",
        headers: {
          "idempotency-key": "idem-key-12345",
        },
        payload: {
          leadId: mockLeadId,
          unitId: mockUnitId,
          agreementValue: 500000,
          bookingAmount: 50000,
        },
      });

      expect(response.statusCode).toBe(201);
      expect(app.requireIdempotency).toHaveBeenCalled();
      expect(mockService.createBooking).toHaveBeenCalledWith(mockTenantId, {
        leadId: mockLeadId,
        unitId: mockUnitId,
        agreementValue: 500000,
        bookingAmount: 50000,
      });
    });

    it("should return 400 when unit is not available", async () => {
      mockService.createBooking.mockResolvedValueOnce({
        error: "UNIT_NOT_AVAILABLE",
        message: "Unit is already reserved",
      });

      const response = await app.inject({
        method: "POST",
        url: "/crm/bookings",
        headers: {
          "idempotency-key": "idem-key-12345",
        },
        payload: {
          leadId: mockLeadId,
          unitId: mockUnitId,
          agreementValue: 500000,
          bookingAmount: 50000,
        },
      });

      expect(response.statusCode).toBe(400);
      expect(app.requireIdempotency).toHaveBeenCalled();
    });

    it("should return 409 when concurrent conflict occurs", async () => {
      mockService.createBooking.mockResolvedValueOnce({
        error: "CONFLICT",
      });

      const response = await app.inject({
        method: "POST",
        url: "/crm/bookings",
        headers: {
          "idempotency-key": "idem-key-12345",
        },
        payload: {
          leadId: mockLeadId,
          unitId: mockUnitId,
          agreementValue: 500000,
          bookingAmount: 50000,
        },
      });

      expect(response.statusCode).toBe(409);
      expect(app.requireIdempotency).toHaveBeenCalled();
    });
  });

  describe("DELETE /crm/leads/:id (CRM-2: RBAC & Soft Delete)", () => {
    it("should allow Admin to soft-delete a lead", async () => {
      currentRole = Role.Admin;
      mockService.deleteLead.mockResolvedValueOnce({
        data: {
          id: mockLeadId,
          tenantId: mockTenantId,
          deletedAt: new Date().toISOString(),
        },
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/crm/leads/${mockLeadId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(mockService.deleteLead).toHaveBeenCalledWith(
        mockTenantId,
        mockLeadId,
      );
    });

    it("should reject Manager with 403 on delete lead", async () => {
      currentRole = Role.Manager;

      const response = await app.inject({
        method: "DELETE",
        url: `/crm/leads/${mockLeadId}`,
      });

      expect(response.statusCode).toBe(403);
      expect(mockService.deleteLead).not.toHaveBeenCalled();
    });
  });

  describe("GET /crm/bookings & GET /crm/bookings/:id", () => {
    it("should list bookings with pagination filters", async () => {
      mockService.getBookings.mockResolvedValueOnce({
        data: {
          items: [{ id: mockBookingId }],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        },
      });

      const response = await app.inject({
        method: "GET",
        url: "/crm/bookings?page=1&limit=20&status=booked",
      });

      expect(response.statusCode).toBe(200);
      expect(mockService.getBookings).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({
          page: 1,
          limit: 20,
          status: "booked",
        }),
      );
    });

    it("should get booking by ID", async () => {
      mockService.getBookingById.mockResolvedValueOnce({
        data: {
          id: mockBookingId,
          tenantId: mockTenantId,
          leadId: mockLeadId,
        },
      });

      const response = await app.inject({
        method: "GET",
        url: `/crm/bookings/${mockBookingId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(mockService.getBookingById).toHaveBeenCalledWith(
        mockTenantId,
        mockBookingId,
      );
    });

    it("should return 404 when booking is not found", async () => {
      mockService.getBookingById.mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "GET",
        url: `/crm/bookings/${mockBookingId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("DELETE /crm/leads/:id/activities/:activityId", () => {
    it("should allow Admin to delete a lead activity", async () => {
      currentRole = Role.Admin;
      mockService.deleteLeadActivity.mockResolvedValueOnce({
        data: {
          success: true,
          id: mockActivityId,
        },
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/crm/leads/${mockLeadId}/activities/${mockActivityId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(mockService.deleteLeadActivity).toHaveBeenCalledWith(
        mockTenantId,
        mockLeadId,
        mockActivityId,
      );
      expect(lastReq.log.info).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          userId: mockUserId,
          leadId: mockLeadId,
          activityId: mockActivityId,
        }),
        "[CRM] Lead activity deleted",
      );
    });

    it("should reject Manager with 403 on delete lead activity", async () => {
      currentRole = Role.Manager;

      const response = await app.inject({
        method: "DELETE",
        url: `/crm/leads/${mockLeadId}/activities/${mockActivityId}`,
      });

      expect(response.statusCode).toBe(403);
      expect(mockService.deleteLeadActivity).not.toHaveBeenCalled();
    });

    it("should return 404 when lead is not found", async () => {
      currentRole = Role.Admin;
      mockService.deleteLeadActivity.mockResolvedValueOnce({
        error: "LEAD_NOT_FOUND",
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/crm/leads/${mockLeadId}/activities/${mockActivityId}`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("should return 404 when activity is not found", async () => {
      currentRole = Role.Admin;
      mockService.deleteLeadActivity.mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/crm/leads/${mockLeadId}/activities/${mockActivityId}`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("should return 400 when activityId is not a valid UUID", async () => {
      currentRole = Role.Admin;

      const response = await app.inject({
        method: "DELETE",
        url: `/crm/leads/${mockLeadId}/activities/invalid-uuid`,
      });

      expect(response.statusCode).toBe(400);
      expect(mockService.deleteLeadActivity).not.toHaveBeenCalled();
    });
  });

  describe("Site Visits Routes (CRM-10)", () => {
    const mockVisitId = "77777777-7777-7777-7777-777777777777";
    const mockAssignedToId = "88888888-8888-8888-8888-888888888888";

    describe("GET /crm/leads/:id/site-visits", () => {
      it("should list site visits for a lead", async () => {
        mockService.getLeadSiteVisits.mockResolvedValueOnce({
          data: {
            items: [
              {
                id: mockVisitId,
                leadId: mockLeadId,
                status: "scheduled",
              },
            ],
            pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
          },
        });

        const response = await app.inject({
          method: "GET",
          url: `/crm/leads/${mockLeadId}/site-visits?page=1&limit=10&status=scheduled`,
        });

        expect(response.statusCode).toBe(200);
        expect(mockService.getLeadSiteVisits).toHaveBeenCalledWith(
          mockTenantId,
          mockLeadId,
          expect.objectContaining({
            page: 1,
            limit: 10,
            status: "scheduled",
          }),
        );
      });

      it("should return 404 when lead is not found", async () => {
        mockService.getLeadSiteVisits.mockResolvedValueOnce({
          error: "LEAD_NOT_FOUND",
        });

        const response = await app.inject({
          method: "GET",
          url: `/crm/leads/${mockLeadId}/site-visits`,
        });

        expect(response.statusCode).toBe(404);
      });
    });

    describe("POST /crm/leads/:id/site-visits", () => {
      it("should schedule a site visit and log the audit event", async () => {
        const scheduledAt = new Date().toISOString();
        mockService.createSiteVisit.mockResolvedValueOnce({
          data: {
            id: mockVisitId,
            leadId: mockLeadId,
            assignedToId: mockAssignedToId,
            scheduledAt,
            status: "scheduled",
          },
        });

        const response = await app.inject({
          method: "POST",
          url: `/crm/leads/${mockLeadId}/site-visits`,
          payload: {
            scheduledAt,
            assignedToId: mockAssignedToId,
            unitIds: ["99999999-9999-9999-9999-999999999999"],
          },
        });

        expect(response.statusCode).toBe(201);
        expect(mockService.createSiteVisit).toHaveBeenCalledWith(
          mockTenantId,
          mockLeadId,
          expect.objectContaining({
            scheduledAt,
            assignedToId: mockAssignedToId,
          }),
        );
        expect(lastReq.log.info).toHaveBeenCalledWith(
          expect.objectContaining({
            tenantId: mockTenantId,
            userId: mockUserId,
            leadId: mockLeadId,
            siteVisitId: mockVisitId,
            assignedToId: mockAssignedToId,
          }),
          "[CRM] Site visit scheduled",
        );
      });

      it("should return 400 when payload leadId mismatches URL param id", async () => {
        const response = await app.inject({
          method: "POST",
          url: `/crm/leads/${mockLeadId}/site-visits`,
          payload: {
            leadId: "00000000-0000-0000-0000-000000000000",
            scheduledAt: new Date().toISOString(),
            assignedToId: mockAssignedToId,
          },
        });

        expect(response.statusCode).toBe(400);
        expect(mockService.createSiteVisit).not.toHaveBeenCalled();
      });

      it("should return 404 when lead is not found", async () => {
        mockService.createSiteVisit.mockResolvedValueOnce({
          error: "LEAD_NOT_FOUND",
        });

        const response = await app.inject({
          method: "POST",
          url: `/crm/leads/${mockLeadId}/site-visits`,
          payload: {
            scheduledAt: new Date().toISOString(),
            assignedToId: mockAssignedToId,
          },
        });

        expect(response.statusCode).toBe(404);
      });

      it("should return 404 when assigned user is not found", async () => {
        mockService.createSiteVisit.mockResolvedValueOnce({
          error: "USER_NOT_FOUND",
        });

        const response = await app.inject({
          method: "POST",
          url: `/crm/leads/${mockLeadId}/site-visits`,
          payload: {
            scheduledAt: new Date().toISOString(),
            assignedToId: mockAssignedToId,
          },
        });

        expect(response.statusCode).toBe(404);
      });
    });
  });
});
