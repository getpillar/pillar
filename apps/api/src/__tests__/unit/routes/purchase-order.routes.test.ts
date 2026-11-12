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
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service.js";
import * as ThreeWayMatchService from "@/modules/procurement/services/three-way-match.service.js";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";

vi.mock("@/modules/procurement/services/purchase-order.service.js", () => ({
  getPurchaseOrders: vi.fn(),
  getPurchaseOrderById: vi.fn(),
  createPurchaseOrder: vi.fn(),
  updatePurchaseOrder: vi.fn(),
  deletePurchaseOrder: vi.fn(),
  addPurchaseOrderItem: vi.fn(),
  updatePurchaseOrderItem: vi.fn(),
  deletePurchaseOrderItem: vi.fn(),
  changePurchaseOrderStatus: vi.fn(),
  receivePurchaseOrderItems: vi.fn(),
}));

vi.mock("@/modules/procurement/services/three-way-match.service.js", () => ({
  createVendorInvoice: vi.fn(),
  getVendorInvoices: vi.fn(),
  getVendorInvoicesByPO: vi.fn(),
  getVendorInvoiceById: vi.fn(),
  performThreeWayMatch: vi.fn(),
  resolveDiscrepancy: vi.fn(),
  getDiscrepancies: vi.fn(),
}));

vi.mock("@/plugins/rbac.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/rbac.plugin.js")>();
  return {
    ...actual,
    requireProjectAccess: () => async () => {},
    verifyUserProjectAccess: vi.fn().mockResolvedValue(true),
  };
});

describe("Purchase Order Routes — OpenAPI, Zod, RBAC, Project Access & Headers", () => {
  let app: any;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const poId = "44444444-4444-4444-4444-444444444444";
  const itemId = "55555555-5555-5555-5555-555555555555";
  const invoiceId = "66666666-6666-6666-6666-666666666666";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Manager;
    vi.mocked(verifyUserProjectAccess).mockResolvedValue(true);

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorate(
      "requireIdempotency",
      vi.fn(async () => {}),
    );
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(purchaseOrderRoutes, { prefix: "/purchase-orders" });
    await app.ready();
  });

  it("rejects invalid UUID param on GET /:id with 400 VALIDATION_ERROR", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/purchase-orders/not-a-uuid",
    });

    expect(res.statusCode).toBe(400);
    expect(PurchaseOrderService.getPurchaseOrderById).not.toHaveBeenCalled();
  });

  it("sets standardized pagination headers on GET /projects/:projectId", async () => {
    vi.mocked(PurchaseOrderService.getPurchaseOrders).mockResolvedValueOnce({
      data: [{ id: poId }] as any,
      pagination: { total: 42, page: 2, limit: 10, totalPages: 5 },
    });

    const res = await app.inject({
      method: "GET",
      url: `/purchase-orders/projects/${projectId}?page=2&limit=10`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("42");
    expect(res.headers["x-page"]).toBe("2");
    expect(res.headers["x-limit"]).toBe("10");
    expect(res.headers["x-total-pages"]).toBe("5");
  });

  it("verifies project access using body.projectId on POST /purchase-orders", async () => {
    vi.mocked(verifyUserProjectAccess).mockImplementationOnce(
      async (_req, reply) => {
        reply.status(403).send({
          success: false,
          error: { code: "FORBIDDEN", message: "No access" },
        });
        return false;
      },
    );

    const res = await app.inject({
      method: "POST",
      url: "/purchase-orders",
      payload: {
        projectId,
        title: "Steel Beams",
      },
    });

    expect(res.statusCode).toBe(403);
    expect(verifyUserProjectAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      projectId,
    );
    expect(PurchaseOrderService.createPurchaseOrder).not.toHaveBeenCalled();
  });

  it("verifies entity-loaded projectId on GET /:id and blocks unauthorized project member", async () => {
    vi.mocked(PurchaseOrderService.getPurchaseOrderById).mockResolvedValueOnce({
      data: { id: poId, projectId } as any,
    });
    vi.mocked(verifyUserProjectAccess).mockImplementationOnce(
      async (_req, reply) => {
        reply.status(403).send({
          success: false,
          error: { code: "FORBIDDEN", message: "No access" },
        });
        return false;
      },
    );

    const res = await app.inject({
      method: "GET",
      url: `/purchase-orders/${poId}`,
    });

    expect(res.statusCode).toBe(403);
    expect(verifyUserProjectAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      projectId,
    );
  });

  it("restricts DELETE /:id and DELETE /:id/items/:itemId to Owner and Admin", async () => {
    currentRole = Role.Manager;

    const poDel = await app.inject({
      method: "DELETE",
      url: `/purchase-orders/${poId}`,
    });
    const itemDel = await app.inject({
      method: "DELETE",
      url: `/purchase-orders/${poId}/items/${itemId}`,
    });

    expect(poDel.statusCode).toBe(403);
    expect(itemDel.statusCode).toBe(403);
    expect(PurchaseOrderService.deletePurchaseOrder).not.toHaveBeenCalled();
    expect(PurchaseOrderService.deletePurchaseOrderItem).not.toHaveBeenCalled();
  });

  it("enforces requireIdempotency on POST /:id/status and POST /:id/receive", async () => {
    vi.mocked(PurchaseOrderService.getPurchaseOrderById).mockResolvedValue({
      data: { id: poId, projectId } as any,
    });
    vi.mocked(
      PurchaseOrderService.changePurchaseOrderStatus,
    ).mockResolvedValueOnce({ data: { id: poId, status: "submitted" } as any });
    vi.mocked(
      PurchaseOrderService.receivePurchaseOrderItems,
    ).mockResolvedValueOnce({ data: { id: poId, status: "received" } as any });

    const statusRes = await app.inject({
      method: "POST",
      url: `/purchase-orders/${poId}/status`,
      payload: { status: "submitted" },
    });
    const receiveRes = await app.inject({
      method: "POST",
      url: `/purchase-orders/${poId}/receive`,
      payload: { items: [{ itemId, quantityReceived: 5 }] },
    });

    expect(statusRes.statusCode).toBe(200);
    expect(receiveRes.statusCode).toBe(200);
    expect(app.requireIdempotency).toHaveBeenCalledTimes(2);
  });

  it("enforces requireIdempotency and invoice projectId access on POST /invoices/:id/match", async () => {
    vi.mocked(ThreeWayMatchService.getVendorInvoiceById).mockResolvedValueOnce({
      data: { id: invoiceId, projectId } as any,
    });
    vi.mocked(ThreeWayMatchService.performThreeWayMatch).mockResolvedValueOnce({
      data: { id: invoiceId, matchStatus: "MATCHED" } as any,
    });

    const res = await app.inject({
      method: "POST",
      url: `/purchase-orders/invoices/${invoiceId}/match`,
    });

    expect(res.statusCode).toBe(200);
    expect(app.requireIdempotency).toHaveBeenCalled();
    expect(verifyUserProjectAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      projectId,
    );
    expect(ThreeWayMatchService.performThreeWayMatch).toHaveBeenCalledWith(
      invoiceId,
      tenantId,
      userId,
    );
  });

  it("maps CONFLICT error from PO service to HTTP 409", async () => {
    currentRole = Role.Admin;
    vi.mocked(PurchaseOrderService.getPurchaseOrderById).mockResolvedValueOnce({
      data: { id: poId, projectId } as any,
    });
    vi.mocked(PurchaseOrderService.deletePurchaseOrder).mockResolvedValueOnce({
      error: "CONFLICT",
      message: "PO has active invoices",
    });

    const res = await app.inject({
      method: "DELETE",
      url: `/purchase-orders/${poId}`,
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("CONFLICT");
  });

  it("sets pagination headers on discrepancies list endpoint", async () => {
    vi.mocked(ThreeWayMatchService.getDiscrepancies).mockResolvedValueOnce({
      data: [{ id: "disc-1" }] as any,
      pagination: { total: 3, page: 1, limit: 25, totalPages: 1 },
    });

    const res = await app.inject({
      method: "GET",
      url: `/purchase-orders/discrepancies/projects/${projectId}`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("3");
    expect(res.headers["x-page"]).toBe("1");
    expect(res.headers["x-limit"]).toBe("25");
    expect(res.headers["x-total-pages"]).toBe("1");
  });
});
