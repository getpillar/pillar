/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { purchaseOrderRoutes } from "@/modules/procurement/routes/purchase-order.routes.js";
import * as ThreeWayMatchService from "@/modules/procurement/services/three-way-match.service.js";

// Mock ThreeWayMatchService
vi.mock("@/modules/procurement/services/three-way-match.service.js", () => ({
  createVendorInvoice: vi.fn(),
  getVendorInvoices: vi.fn(),
  getVendorInvoicesByPO: vi.fn(),
  getVendorInvoiceById: vi.fn(),
  performThreeWayMatch: vi.fn(),
  resolveDiscrepancy: vi.fn(),
  getDiscrepancies: vi.fn(),
}));

// Mock PurchaseOrderService for general PO routes in the plugin
vi.mock("@/modules/procurement/services/purchase-order.service.js", () => ({
  getPurchaseOrders: vi.fn().mockResolvedValue({ data: [] }),
  getPurchaseOrderById: vi.fn().mockResolvedValue({ data: { id: "po-1" } }),
  createPurchaseOrder: vi.fn().mockResolvedValue({ data: { id: "po-1" } }),
  updatePurchaseOrder: vi.fn().mockResolvedValue({ data: { id: "po-1" } }),
  deletePurchaseOrder: vi.fn().mockResolvedValue({ data: null }),
  changePurchaseOrderStatus: vi
    .fn()
    .mockResolvedValue({ data: { id: "po-1" } }),
  addPurchaseOrderItem: vi.fn().mockResolvedValue({ data: { id: "poi-1" } }),
  updatePurchaseOrderItem: vi.fn().mockResolvedValue({ data: { id: "poi-1" } }),
  deletePurchaseOrderItem: vi.fn().mockResolvedValue({ data: null }),
  receivePurchaseOrderItems: vi
    .fn()
    .mockResolvedValue({ data: { id: "po-1" } }),
}));

// Mock project access guards while preserving real role checks
vi.mock("@/plugins/rbac.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/rbac.plugin.js")>();
  return {
    ...actual,
    requireProjectAccess: () => async () => {},
    verifyUserProjectAccess: vi.fn().mockResolvedValue(true),
  };
});

describe("Three-Way Matching & Invoicing Routes", () => {
  let app: any;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockPoId = "22222222-3333-4444-5555-666666666666";
  const mockInvoiceId = "33333333-4444-5555-6666-777777777777";
  const mockDiscrepancyId = "44444444-5555-6666-7777-888888888888";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = undefined;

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
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(purchaseOrderRoutes, { prefix: "/purchase-orders" });
    await app.ready();
  });

  describe("GET /purchase-orders/:id/invoices", () => {
    it("returns vendor invoices for a purchase order", async () => {
      currentRole = Role.Member;
      const mockInvoices = [
        { id: mockInvoiceId, invoiceNumber: "INV-101", totalAmount: 1500 },
      ];
      vi.mocked(
        ThreeWayMatchService.getVendorInvoicesByPO,
      ).mockResolvedValueOnce({
        data: mockInvoices as any,
        pagination: { total: 1, page: 1, limit: 25, totalPages: 1 },
      });

      const res = await app.inject({
        method: "GET",
        url: `/purchase-orders/${mockPoId}/invoices`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockInvoices);
      expect(ThreeWayMatchService.getVendorInvoicesByPO).toHaveBeenCalledWith(
        mockPoId,
        mockTenantId,
      );
    });

    it("returns 404 if purchase order is not found", async () => {
      currentRole = Role.Member;
      vi.mocked(
        ThreeWayMatchService.getVendorInvoicesByPO,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "GET",
        url: `/purchase-orders/${mockPoId}/invoices`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });
  });

  describe("POST /purchase-orders/:id/invoices", () => {
    const validPayload = {
      projectId: mockProjectId,
      invoiceNumber: "INV-9001",
      invoiceDate: "2026-03-15T00:00:00.000Z",
      taxAmount: 50,
      lineItems: [
        {
          description: "2x4 Lumber",
          quantityInvoiced: 100,
          unitCostInvoiced: 5.5,
        },
      ],
    };

    it("rejects Viewer role with 403 Forbidden", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/${mockPoId}/invoices`,
        payload: validPayload,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
      expect(ThreeWayMatchService.createVendorInvoice).not.toHaveBeenCalled();
    });

    it("allows Manager role and creates vendor invoice linked to PO", async () => {
      currentRole = Role.Manager;
      const mockCreated = { id: mockInvoiceId, ...validPayload };
      vi.mocked(ThreeWayMatchService.createVendorInvoice).mockResolvedValueOnce(
        {
          data: mockCreated as any,
        },
      );

      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/${mockPoId}/invoices`,
        payload: validPayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockCreated);
      expect(ThreeWayMatchService.createVendorInvoice).toHaveBeenCalledWith(
        mockTenantId,
        {
          ...validPayload,
          purchaseOrderId: mockPoId,
        },
      );
    });

    it("validates payload schema and rejects invalid quantity with 400", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/${mockPoId}/invoices`,
        payload: {
          ...validPayload,
          lineItems: [
            {
              description: "2x4 Lumber",
              quantityInvoiced: -10, // Invalid: must be positive
              unitCostInvoiced: 5.5,
            },
          ],
        },
      });

      expect(res.statusCode).toBe(400);
      expect(ThreeWayMatchService.createVendorInvoice).not.toHaveBeenCalled();
    });

    it("returns 404 if purchase order does not exist", async () => {
      currentRole = Role.Manager;
      vi.mocked(ThreeWayMatchService.createVendorInvoice).mockResolvedValueOnce(
        {
          error: "PO_NOT_FOUND",
        },
      );

      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/${mockPoId}/invoices`,
        payload: validPayload,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });
  });

  describe("POST /purchase-orders/:id/invoices/:invoiceId/match", () => {
    it("rejects Viewer role with 403 Forbidden", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/${mockPoId}/invoices/${mockInvoiceId}/match`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
      expect(ThreeWayMatchService.performThreeWayMatch).not.toHaveBeenCalled();
    });

    it("allows Admin to trigger 3-way match", async () => {
      currentRole = Role.Admin;
      const mockResult = {
        id: mockInvoiceId,
        matchStatus: "MATCHED",
        totalAmount: 600,
      };
      vi.mocked(
        ThreeWayMatchService.performThreeWayMatch,
      ).mockResolvedValueOnce({
        data: mockResult as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/${mockPoId}/invoices/${mockInvoiceId}/match`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockResult);
      expect(ThreeWayMatchService.performThreeWayMatch).toHaveBeenCalledWith(
        mockInvoiceId,
        mockTenantId,
        mockUserId,
        mockPoId,
      );
    });

    it("returns 404 if vendor invoice is not found", async () => {
      currentRole = Role.Admin;
      vi.mocked(
        ThreeWayMatchService.performThreeWayMatch,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/${mockPoId}/invoices/${mockInvoiceId}/match`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });
  });

  describe("GET /purchase-orders/invoices/projects/:projectId", () => {
    it("passes purchaseOrderId query param to service", async () => {
      currentRole = Role.Member;
      vi.mocked(ThreeWayMatchService.getVendorInvoices).mockResolvedValueOnce({
        data: [] as any,
        pagination: { total: 0, page: 1, limit: 25, totalPages: 0 },
      });

      const res = await app.inject({
        method: "GET",
        url: `/purchase-orders/invoices/projects/${mockProjectId}?purchaseOrderId=${mockPoId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(ThreeWayMatchService.getVendorInvoices).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        { purchaseOrderId: mockPoId },
      );
    });
  });

  describe("POST /purchase-orders/discrepancies/:id/resolve", () => {
    it("rejects Viewer role with 403 Forbidden", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/discrepancies/${mockDiscrepancyId}/resolve`,
        payload: { status: "RESOLVED", notes: "Variance approved" },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("allows Manager to resolve discrepancy", async () => {
      currentRole = Role.Manager;
      const mockResolved = {
        id: mockDiscrepancyId,
        status: "RESOLVED",
        resolutionNotes: "Variance approved",
      };
      vi.mocked(ThreeWayMatchService.resolveDiscrepancy).mockResolvedValueOnce({
        data: mockResolved as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/purchase-orders/discrepancies/${mockDiscrepancyId}/resolve`,
        payload: { status: "RESOLVED", notes: "Variance approved" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockResolved);
      expect(ThreeWayMatchService.resolveDiscrepancy).toHaveBeenCalledWith(
        mockDiscrepancyId,
        mockTenantId,
        mockUserId,
        { status: "RESOLVED", notes: "Variance approved" },
      );
    });
  });
});
