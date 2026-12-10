/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Readable } from "node:stream";
import { Permission, Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { paymentApplicationRoutes } from "@/modules/finance/routes/payment-applications.routes.js";
import * as PaymentApplicationService from "@/modules/finance/services/payment-application.service.js";

// Mock PaymentApplicationService
vi.mock("@/modules/finance/services/payment-application.service.js", () => ({
  getPaymentApplications: vi.fn(),
  seedNextPaymentApplication: vi.fn(),
  getPaymentApplicationById: vi.fn(),
  createPaymentApplication: vi.fn(),
  updatePaymentApplicationStatus: vi.fn(),
  payPaymentApplication: vi.fn(),
  generatePaymentApplicationPdf: vi.fn(),
}));

describe("Payment Application Routes — Tenant, Auth, Validation & Services", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;
  let currentPermissions: Permission[] = [];

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockSubcontractorId = "22222222-3333-4444-5555-666666666666";
  const mockPayAppId = "33333333-4444-5555-6666-777777777777";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentTenantId = undefined;
    currentUserId = undefined;
    currentRole = undefined;
    currentPermissions = [];

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorate("requireIdempotency", async () => {});
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = currentPermissions;
    });

    await app.register(paymentApplicationRoutes, {
      prefix: "/finance/payment-applications",
    });
    await app.ready();
  });

  describe("GET /finance/payment-applications/projects/:projectId", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(
        PaymentApplicationService.getPaymentApplications,
      ).not.toHaveBeenCalled();
    });

    it("rejects request with invalid projectId format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/finance/payment-applications/projects/invalid-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(
        PaymentApplicationService.getPaymentApplications,
      ).not.toHaveBeenCalled();
    });

    it("returns paginated payment applications and sets pagination headers", async () => {
      currentTenantId = mockTenantId;
      const mockResult = {
        data: [{ id: mockPayAppId, applicationNumber: 1 }],
        pagination: {
          total: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
        },
      };

      vi.mocked(
        PaymentApplicationService.getPaymentApplications,
      ).mockResolvedValueOnce(mockResult as any);

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["x-total-count"]).toBe("1");
      expect(res.headers["x-page"]).toBe("1");
      expect(res.headers["x-limit"]).toBe("20");
      expect(res.headers["x-total-pages"]).toBe("1");
      expect(res.json().data).toEqual(mockResult.data);
      expect(
        PaymentApplicationService.getPaymentApplications,
      ).toHaveBeenCalledWith(mockProjectId, mockTenantId, {
        page: 1,
        limit: 20,
      });
    });
  });

  describe("GET /finance/payment-applications/projects/:projectId/next", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/projects/${mockProjectId}/next`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
    });

    it("rejects invalid subcontractorId query parameter (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/projects/${mockProjectId}/next?subcontractorId=not-a-uuid`,
      });

      expect(res.statusCode).toBe(400);
      expect(
        PaymentApplicationService.seedNextPaymentApplication,
      ).not.toHaveBeenCalled();
    });

    it("seeds next payment application with valid subcontractorId", async () => {
      currentTenantId = mockTenantId;
      const mockSeed = {
        projectId: mockProjectId,
        subcontractorId: mockSubcontractorId,
        applicationNumber: 2,
        lineItems: [],
      };

      vi.mocked(
        PaymentApplicationService.seedNextPaymentApplication,
      ).mockResolvedValueOnce({
        data: mockSeed as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/projects/${mockProjectId}/next?subcontractorId=${mockSubcontractorId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockSeed);
      expect(
        PaymentApplicationService.seedNextPaymentApplication,
      ).toHaveBeenCalledWith(mockProjectId, mockTenantId, mockSubcontractorId);
    });
  });

  describe("GET /finance/payment-applications/:id", () => {
    it("rejects request with invalid id format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/finance/payment-applications/invalid-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(
        PaymentApplicationService.getPaymentApplicationById,
      ).not.toHaveBeenCalled();
    });

    it("returns 404 when payment application does not exist", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(
        PaymentApplicationService.getPaymentApplicationById,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/${mockPayAppId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns payment application by id when found", async () => {
      currentTenantId = mockTenantId;
      const mockPayApp = { id: mockPayAppId, applicationNumber: 1 };

      vi.mocked(
        PaymentApplicationService.getPaymentApplicationById,
      ).mockResolvedValueOnce({
        data: mockPayApp as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/${mockPayAppId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockPayApp);
      expect(
        PaymentApplicationService.getPaymentApplicationById,
      ).toHaveBeenCalledWith(mockPayAppId, mockTenantId);
    });
  });

  describe("POST /finance/payment-applications", () => {
    const validCreatePayload = {
      projectId: mockProjectId,
      applicationNumber: 1,
      periodStart: "2026-01-01T00:00:00.000Z",
      periodEnd: "2026-01-31T23:59:59.000Z",
      dateOfApplication: "2026-01-31T12:00:00.000Z",
      retainagePercentage: 10,
      lineItems: [
        {
          description: "Grading and Excavation",
          scheduledValue: 50000,
          workCompletedFromPrevious: 0,
          workCompletedThisPeriod: 25000,
          materialsPresentlyStored: 0,
        },
      ],
    };

    it("rejects create request without authenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "POST",
        url: "/finance/payment-applications",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(401);
      expect(
        PaymentApplicationService.createPaymentApplication,
      ).not.toHaveBeenCalled();
    });

    it("rejects create request without MANAGE_PAYMENTS permission (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [];

      const res = await app.inject({
        method: "POST",
        url: "/finance/payment-applications",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(403);
      expect(
        PaymentApplicationService.createPaymentApplication,
      ).not.toHaveBeenCalled();
    });

    it("creates payment application for authorized user with MANAGE_PAYMENTS permission", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      vi.mocked(
        PaymentApplicationService.createPaymentApplication,
      ).mockResolvedValueOnce({
        data: { id: mockPayAppId, ...validCreatePayload } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/finance/payment-applications",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(
        PaymentApplicationService.createPaymentApplication,
      ).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({
          projectId: mockProjectId,
        }),
      );
    });

    it("returns 404 when subcontractor is not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      vi.mocked(
        PaymentApplicationService.createPaymentApplication,
      ).mockResolvedValueOnce({
        error: "SUBCONTRACTOR_NOT_FOUND",
      });

      const res = await app.inject({
        method: "POST",
        url: "/finance/payment-applications",
        payload: {
          ...validCreatePayload,
          subcontractorId: "22222222-3333-4444-5555-666666666666",
        },
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
      expect(res.json().error.message).toContain("Subcontractor");
    });
  });

  describe("PUT /finance/payment-applications/:id/status", () => {
    it("rejects status update without MANAGE_PAYMENTS permission (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [];

      const res = await app.inject({
        method: "PUT",
        url: `/finance/payment-applications/${mockPayAppId}/status`,
        payload: { status: "submitted" },
      });

      expect(res.statusCode).toBe(403);
      expect(
        PaymentApplicationService.updatePaymentApplicationStatus,
      ).not.toHaveBeenCalled();
    });

    it("returns 400 when service returns status transition error", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      vi.mocked(
        PaymentApplicationService.updatePaymentApplicationStatus,
      ).mockResolvedValueOnce({
        error: "INVALID_STATUS_TRANSITION",
        message: "Cannot transition from paid to draft",
      } as any);

      const res = await app.inject({
        method: "PUT",
        url: `/finance/payment-applications/${mockPayAppId}/status`,
        payload: { status: "draft" },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("INVALID_STATUS_TRANSITION");
    });

    it("returns 404 when subcontractor is not found on status update", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      vi.mocked(
        PaymentApplicationService.updatePaymentApplicationStatus,
      ).mockResolvedValueOnce({
        error: "SUBCONTRACTOR_NOT_FOUND",
        message: "Subcontractor not found or deactivated",
      });

      const res = await app.inject({
        method: "PUT",
        url: `/finance/payment-applications/${mockPayAppId}/status`,
        payload: { status: "approved" },
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
      expect(res.json().error.message).toContain("Subcontractor");
    });

    it("updates status successfully when authorized", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      vi.mocked(
        PaymentApplicationService.updatePaymentApplicationStatus,
      ).mockResolvedValueOnce({
        data: { id: mockPayAppId, status: "approved" } as any,
      });

      const res = await app.inject({
        method: "PUT",
        url: `/finance/payment-applications/${mockPayAppId}/status`,
        payload: { status: "approved" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.status).toBe("approved");
      expect(
        PaymentApplicationService.updatePaymentApplicationStatus,
      ).toHaveBeenCalledWith(
        mockPayAppId,
        mockTenantId,
        "approved",
        mockUserId,
        { status: "approved" },
        undefined,
      );
    });
  });

  describe("GET /finance/payment-applications/:id/pdf", () => {
    it("rejects PDF generation without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/${mockPayAppId}/pdf`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(
        PaymentApplicationService.generatePaymentApplicationPdf,
      ).not.toHaveBeenCalled();
    });

    it("returns 404 when payment application is not found", async () => {
      currentTenantId = mockTenantId;

      vi.mocked(
        PaymentApplicationService.generatePaymentApplicationPdf,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/${mockPayAppId}/pdf`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("streams PDF and sets Content-Type and Content-Disposition headers", async () => {
      currentTenantId = mockTenantId;
      const fakePdfStream = Readable.from(["%PDF-1.4 fake content"]);

      vi.mocked(
        PaymentApplicationService.generatePaymentApplicationPdf,
      ).mockResolvedValueOnce({
        data: {
          pdfDoc: fakePdfStream as any,
          filename: "Payment_Application_1.pdf",
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/finance/payment-applications/${mockPayAppId}/pdf`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toBe("application/pdf");
      expect(res.headers["content-disposition"]).toBe(
        'attachment; filename="Payment_Application_1.pdf"',
      );
      expect(
        PaymentApplicationService.generatePaymentApplicationPdf,
      ).toHaveBeenCalledWith(mockPayAppId, mockTenantId);
    });
  });

  describe("POST /finance/payment-applications/:id/pay", () => {
    const validPayPayload = {
      paymentMethod: "check",
      paymentReference: "CHK-1004",
      paymentDate: "2026-06-20T10:00:00.000Z",
      amount: 12500,
      notes: "Operating account check issued",
    };

    it("rejects payment request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      const res = await app.inject({
        method: "POST",
        url: `/finance/payment-applications/${mockPayAppId}/pay`,
        payload: validPayPayload,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(
        PaymentApplicationService.payPaymentApplication,
      ).not.toHaveBeenCalled();
    });

    it("rejects payment request without MANAGE_PAYMENTS permission (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [];

      const res = await app.inject({
        method: "POST",
        url: `/finance/payment-applications/${mockPayAppId}/pay`,
        payload: validPayPayload,
      });

      expect(res.statusCode).toBe(403);
      expect(
        PaymentApplicationService.payPaymentApplication,
      ).not.toHaveBeenCalled();
    });

    it("rejects request if both paymentReference and checkNumber are omitted (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      const res = await app.inject({
        method: "POST",
        url: `/finance/payment-applications/${mockPayAppId}/pay`,
        payload: {
          paymentMethod: "check",
        },
      });

      expect(res.statusCode).toBe(400);
      expect(
        PaymentApplicationService.payPaymentApplication,
      ).not.toHaveBeenCalled();
    });

    it("returns 404 when payment application does not exist", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      vi.mocked(
        PaymentApplicationService.payPaymentApplication,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/finance/payment-applications/${mockPayAppId}/pay`,
        payload: validPayPayload,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns 400 when payment application is not in approved status", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      vi.mocked(
        PaymentApplicationService.payPaymentApplication,
      ).mockResolvedValueOnce({
        error: "INVALID_STATUS_TRANSITION",
        message: "Cannot transition from draft to paid",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/finance/payment-applications/${mockPayAppId}/pay`,
        payload: validPayPayload,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("INVALID_STATUS_TRANSITION");
    });

    it("records payment disbursement successfully (200 OK)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentPermissions = [Permission.MANAGE_PAYMENTS];

      const mockPaidResult = {
        id: mockPayAppId,
        status: "paid",
        paidAt: "2026-06-20T10:00:00.000Z",
        paymentMethod: "check",
        paymentReference: "CHK-1004",
      };

      vi.mocked(
        PaymentApplicationService.payPaymentApplication,
      ).mockResolvedValueOnce({
        data: mockPaidResult as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/finance/payment-applications/${mockPayAppId}/pay`,
        payload: validPayPayload,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.status).toBe("paid");
      expect(res.json().data.paymentReference).toBe("CHK-1004");
      expect(
        PaymentApplicationService.payPaymentApplication,
      ).toHaveBeenCalledWith(
        mockPayAppId,
        mockTenantId,
        expect.objectContaining({
          paymentMethod: "check",
          paymentReference: "CHK-1004",
        }),
        mockUserId,
      );
    });
  });
});
