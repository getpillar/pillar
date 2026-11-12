/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { vendorRoutes } from "@/modules/procurement/routes/vendor.routes.js";
import * as VendorService from "@/modules/procurement/services/vendor.service.js";

vi.mock("@/modules/procurement/services/vendor.service.js", () => ({
  getVendors: vi.fn(),
  getVendorById: vi.fn(),
  createVendor: vi.fn(),
  updateVendor: vi.fn(),
  deleteVendor: vi.fn(),
}));

describe("Vendor Routes — OpenAPI, Zod, RBAC & Headers", () => {
  let app: any;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const vendorId = "33333333-3333-3333-3333-333333333333";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Manager;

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

    await app.register(vendorRoutes, { prefix: "/vendors" });
    await app.ready();
  });

  it("lists vendors with bounded pagination headers and filter query", async () => {
    vi.mocked(VendorService.getVendors).mockResolvedValueOnce({
      data: [{ id: vendorId, companyName: "Apex Supply" }] as any,
      pagination: { total: 15, page: 2, limit: 5, totalPages: 3 },
    });

    const res = await app.inject({
      method: "GET",
      url: "/vendors?page=2&limit=5&search=Apex&isActive=true",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("15");
    expect(res.headers["x-page"]).toBe("2");
    expect(res.headers["x-limit"]).toBe("5");
    expect(res.headers["x-total-pages"]).toBe("3");
    expect(VendorService.getVendors).toHaveBeenCalledWith(tenantId, {
      page: 2,
      limit: 5,
      search: "Apex",
      isActive: true,
    });
  });

  it("rejects invalid vendor UUID with 400", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/vendors/not-a-uuid",
    });

    expect(res.statusCode).toBe(400);
    expect(VendorService.getVendorById).not.toHaveBeenCalled();
  });

  it("enforces requireIdempotency and maps duplicate email CONFLICT to 409 on POST /vendors", async () => {
    vi.mocked(VendorService.createVendor).mockResolvedValueOnce({
      error: "CONFLICT",
      message: "Vendor with this email already exists",
    });

    const res = await app.inject({
      method: "POST",
      url: "/vendors",
      payload: {
        companyName: "Apex Supply",
        email: "ap@apex.example",
      },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("CONFLICT");
    expect(app.requireIdempotency).toHaveBeenCalled();
  });

  it("rejects Manager role on DELETE /vendors/:id with 403 Forbidden", async () => {
    currentRole = Role.Manager;

    const res = await app.inject({
      method: "DELETE",
      url: `/vendors/${vendorId}`,
    });

    expect(res.statusCode).toBe(403);
    expect(VendorService.deleteVendor).not.toHaveBeenCalled();
  });

  it("allows Admin to delete vendor and maps active PO conflict to 409", async () => {
    currentRole = Role.Admin;
    vi.mocked(VendorService.deleteVendor).mockResolvedValueOnce({
      error: "CONFLICT",
      message: "Cannot delete vendor with active purchase orders",
    });

    const res = await app.inject({
      method: "DELETE",
      url: `/vendors/${vendorId}`,
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("CONFLICT");
  });
});
