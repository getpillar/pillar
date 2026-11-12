/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { vendorRiskRoutes } from "@/modules/procurement/routes/vendor-risk.routes.js";
import * as VendorRiskService from "@/modules/procurement/services/vendor-risk.service.js";

vi.mock("@/modules/procurement/services/vendor-risk.service.js", () => ({
  getLeaderboard: vi.fn(),
  getVendorProfile: vi.fn(),
  getVendorLogs: vi.fn(),
  createVendorLog: vi.fn(),
  recalculateVendorScore: vi.fn(),
  getProjectConcentrationRisk: vi.fn(),
}));

vi.mock("@/plugins/rbac.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/rbac.plugin.js")>();
  return {
    ...actual,
    requireProjectAccess: () => async () => {},
  };
});

describe("Vendor Risk Routes — OpenAPI, Zod, RBAC & Headers", () => {
  let app: any;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const vendorId = "33333333-3333-3333-3333-333333333333";
  const projectId = "44444444-4444-4444-4444-444444444444";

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

    await app.register(vendorRiskRoutes, { prefix: "/vendor-risk" });
    await app.ready();
  });

  it("lists vendor risk leaderboard with filters and pagination headers", async () => {
    vi.mocked(VendorRiskService.getLeaderboard).mockResolvedValueOnce({
      data: [{ vendorId, companyName: "Apex", overallScore: 85 }] as any,
      pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
    });

    const res = await app.inject({
      method: "GET",
      url: "/vendor-risk/leaderboard?riskCategory=low&limit=20",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("1");
    expect(res.headers["x-page"]).toBe("1");
    expect(VendorRiskService.getLeaderboard).toHaveBeenCalledWith(tenantId, {
      page: 1,
      limit: 20,
      riskCategory: "low",
    });
  });

  it("returns 404 when vendor does not exist on GET /vendors/:vendorId/logs", async () => {
    vi.mocked(VendorRiskService.getVendorLogs).mockResolvedValueOnce({
      error: "NOT_FOUND",
    });

    const res = await app.inject({
      method: "GET",
      url: `/vendor-risk/vendors/${vendorId}/logs`,
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("NOT_FOUND");
  });

  it("sets pagination headers and returns flat data + meta/pagination on GET /vendors/:vendorId/logs", async () => {
    vi.mocked(VendorRiskService.getVendorLogs).mockResolvedValueOnce({
      data: [{ id: "log-1", score: 90 }] as any,
      meta: { total: 12, page: 2, limit: 5, totalPages: 3 },
    });

    const res = await app.inject({
      method: "GET",
      url: `/vendor-risk/vendors/${vendorId}/logs?page=2&limit=5`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("12");
    expect(res.headers["x-page"]).toBe("2");
    expect(res.headers["x-limit"]).toBe("5");
    expect(res.headers["x-total-pages"]).toBe("3");
    expect(res.json().data).toEqual([{ id: "log-1", score: 90 }]);
    expect(res.json().pagination.total).toBe(12);
  });

  it("enforces requireRoles and requireIdempotency on POST /vendors/:vendorId/logs", async () => {
    currentRole = Role.Viewer;
    const forbidden = await app.inject({
      method: "POST",
      url: `/vendor-risk/vendors/${vendorId}/logs`,
      payload: {
        category: "delivery_on_time",
        score: 95,
        weight: 1,
      },
    });
    expect(forbidden.statusCode).toBe(403);

    currentRole = Role.Manager;
    vi.mocked(VendorRiskService.createVendorLog).mockResolvedValueOnce({
      error: "BAD_REQUEST",
      message: "Referenced purchase order does not belong to this vendor",
    });

    const badReq = await app.inject({
      method: "POST",
      url: `/vendor-risk/vendors/${vendorId}/logs`,
      payload: {
        category: "delivery_on_time",
        score: 95,
        weight: 1,
      },
    });

    expect(badReq.statusCode).toBe(400);
    expect(app.requireIdempotency).toHaveBeenCalled();
  });

  it("enforces requireIdempotency on POST /vendors/:vendorId/recalculate", async () => {
    vi.mocked(VendorRiskService.recalculateVendorScore).mockResolvedValueOnce({
      data: { vendorId, companyName: "Apex", overall: 88 } as any,
    });

    const res = await app.inject({
      method: "POST",
      url: `/vendor-risk/vendors/${vendorId}/recalculate`,
    });

    expect(res.statusCode).toBe(200);
    expect(app.requireIdempotency).toHaveBeenCalled();
  });

  it("returns 404 or sets pagination headers on GET /concentration/:projectId", async () => {
    vi.mocked(
      VendorRiskService.getProjectConcentrationRisk,
    ).mockResolvedValueOnce({ error: "NOT_FOUND" });

    const missingRes = await app.inject({
      method: "GET",
      url: `/vendor-risk/concentration/${projectId}`,
    });
    expect(missingRes.statusCode).toBe(404);

    vi.mocked(
      VendorRiskService.getProjectConcentrationRisk,
    ).mockResolvedValueOnce({
      data: {
        projectId,
        totalProjectSpend: 1000,
        vendors: [],
        hasHighRisk: false,
      } as any,
      pagination: { total: 0, page: 1, limit: 20, totalPages: 0 },
    });

    const okRes = await app.inject({
      method: "GET",
      url: `/vendor-risk/concentration/${projectId}`,
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.headers["x-total-count"]).toBe("0");
  });
});
