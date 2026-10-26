/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";

import { fipChecklistRoutes } from "@/modules/field-ops/routes/fip-checklist.routes.js";
import { punchListRoutes } from "@/modules/field-ops/routes/punch-list.routes.js";
import { resourceBookingRoutes } from "@/modules/field-ops/routes/resource-booking.routes.js";
import { siteLogisticsRoutes } from "@/modules/field-ops/routes/site-logistics.routes.js";
import { utilityLocateRoutes } from "@/modules/field-ops/routes/utility-locate.routes.js";
import { wasteManagementRoutes } from "@/modules/field-ops/routes/waste-management.routes.js";
import { toolCribRoutes } from "@/modules/field-ops/routes/tool-crib.routes.js";

// Mock services
vi.mock("@/modules/field-ops/services/fip-checklist.service.js", () => ({
  getFipChecklists: vi.fn().mockResolvedValue({ data: [] }),
  getFipChecklistSummary: vi.fn().mockResolvedValue({ data: {} }),
  getFipChecklistById: vi.fn().mockResolvedValue({ data: {} }),
  createFipChecklist: vi.fn().mockResolvedValue({ data: {} }),
  updateFipChecklist: vi.fn().mockResolvedValue({ data: {} }),
  updateFipChecklistItem: vi.fn().mockResolvedValue({ data: {} }),
  completeFipChecklist: vi.fn().mockResolvedValue({ data: {} }),
  deleteFipChecklist: vi.fn().mockResolvedValue({ data: true }),
}));

vi.mock("@/modules/field-ops/services/punch-list.service.js", () => ({
  getPunchListItems: vi.fn().mockResolvedValue({ data: [] }),
  getPunchListItemById: vi.fn().mockResolvedValue({ data: {} }),
  createPunchListItem: vi.fn().mockResolvedValue({ data: {} }),
  updatePunchListItem: vi.fn().mockResolvedValue({ data: {} }),
  resolvePunchListItem: vi.fn().mockResolvedValue({ data: {} }),
  verifyPunchListItem: vi.fn().mockResolvedValue({ data: {} }),
  deletePunchListItem: vi.fn().mockResolvedValue({ data: true }),
}));

vi.mock("@/modules/field-ops/services/resource-booking.service.js", () => ({
  getResourceBookings: vi.fn().mockResolvedValue({ data: [] }),
  createResourceBooking: vi.fn().mockResolvedValue({ data: {} }),
  updateResourceBooking: vi.fn().mockResolvedValue({ data: {} }),
  deleteResourceBooking: vi.fn().mockResolvedValue({ data: true }),
}));

vi.mock("@/modules/field-ops/services/site-logistics.service.js", () => ({
  getSiteLogisticsPlans: vi.fn().mockResolvedValue({ data: [] }),
  getSiteLogisticsPlanById: vi.fn().mockResolvedValue({ data: {} }),
  createSiteLogisticsPlan: vi.fn().mockResolvedValue({ data: {} }),
  updateSiteLogisticsPlan: vi.fn().mockResolvedValue({ data: {} }),
  deleteSiteLogisticsPlan: vi.fn().mockResolvedValue({ data: true }),
}));

vi.mock("@/modules/field-ops/services/utility-locate.service.js", () => ({
  getUtilityLocates: vi.fn().mockResolvedValue({ data: [] }),
  getUtilityLocateById: vi.fn().mockResolvedValue({ data: {} }),
  createUtilityLocate: vi.fn().mockResolvedValue({ data: {} }),
  updateUtilityLocate: vi.fn().mockResolvedValue({ data: {} }),
  deleteUtilityLocate: vi.fn().mockResolvedValue({ data: true }),
}));

vi.mock("@/modules/field-ops/services/waste-management.service.js", () => ({
  getDumpsterSwaps: vi.fn().mockResolvedValue({ data: [] }),
  getDumpsterSwapSummary: vi.fn().mockResolvedValue({ data: {} }),
  getDumpsterSwapById: vi.fn().mockResolvedValue({ data: {} }),
  createDumpsterSwap: vi.fn().mockResolvedValue({ data: {} }),
  updateDumpsterSwap: vi.fn().mockResolvedValue({ data: {} }),
  deleteDumpsterSwap: vi.fn().mockResolvedValue({ data: true }),
}));

vi.mock("@/modules/field-ops/services/tool-crib.service.js", () => ({
  getToolCribItems: vi.fn().mockResolvedValue({ data: [] }),
  getToolCribItemById: vi.fn().mockResolvedValue({ data: {} }),
  createToolCribItem: vi.fn().mockResolvedValue({ data: {} }),
  updateToolCribItem: vi.fn().mockResolvedValue({ data: {} }),
  deleteToolCribItem: vi.fn().mockResolvedValue({ data: true }),
  checkoutToolCribItem: vi.fn().mockResolvedValue({ data: {} }),
  returnToolCribItem: vi.fn().mockResolvedValue({ data: {} }),
  getToolCribItemHistory: vi.fn().mockResolvedValue({ data: [] }),
}));

describe("Field Operations Routes — Schema Validation, Param Guards & OpenAPI Metadata", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockItemId = "22222222-3333-4444-5555-666666666666";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentTenantId = undefined;
    currentUserId = undefined;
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
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(fipChecklistRoutes, { prefix: "/fip-checklists" });
    await app.register(punchListRoutes, { prefix: "/punch-list" });
    await app.register(resourceBookingRoutes, { prefix: "/resource-bookings" });
    await app.register(siteLogisticsRoutes, { prefix: "/site-logistics" });
    await app.register(utilityLocateRoutes, { prefix: "/utility-locates" });
    await app.register(wasteManagementRoutes, { prefix: "/waste-management" });
    await app.register(toolCribRoutes, { prefix: "/tool-crib" });

    await app.ready();
  });

  // 1. FIP Checklists
  describe("FIP Checklists", () => {
    it("rejects non-UUID projectId on GET /projects/:projectId", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/fip-checklists/projects/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
    });

    it("rejects non-UUID id on GET /:id", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/fip-checklists/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });

    it("rejects unauthorized Viewer on DELETE /:id", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "DELETE",
        url: `/fip-checklists/${mockItemId}`,
      });
      expect(res.statusCode).toBe(403);
    });
  });

  // 2. Punch List
  describe("Punch List", () => {
    it("rejects non-UUID projectId on GET /projects/:projectId", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/punch-list/projects/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
    });

    it("rejects non-UUID id on PATCH /:id", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "PATCH",
        url: "/punch-list/invalid-uuid",
        payload: { title: "Updated Title" },
      });
      expect(res.statusCode).toBe(400);
    });

    it("rejects unauthorized Member on DELETE /:id", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/punch-list/${mockItemId}`,
      });
      expect(res.statusCode).toBe(403);
    });
  });

  // 3. Resource Bookings
  describe("Resource Bookings", () => {
    it("rejects non-UUID projectId on GET /projects/:projectId", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/resource-bookings/projects/not-a-uuid",
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 200 on valid projectId", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: `/resource-bookings/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(200);
    });
  });

  // 4. Site Logistics
  describe("Site Logistics", () => {
    it("rejects non-UUID id on GET /:id", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/site-logistics/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 200 on valid projectId", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: `/site-logistics/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(200);
    });
  });

  // 5. Utility Locates
  describe("Utility Locates", () => {
    it("rejects non-UUID id on GET /:id", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/utility-locates/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 200 on valid projectId", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: `/utility-locates/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(200);
    });
  });

  // 6. Waste Management
  describe("Waste Management", () => {
    it("rejects non-UUID projectId on GET /projects/:projectId", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/waste-management/projects/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 200 on valid projectId summary", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: `/waste-management/projects/${mockProjectId}/summary`,
      });
      expect(res.statusCode).toBe(200);
    });
  });

  // 7. Tool Crib
  describe("Tool Crib", () => {
    it("rejects non-UUID id on GET /:id", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/tool-crib/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });

    it("rejects non-UUID id on GET /:id/history", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: "/tool-crib/invalid-uuid/history",
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 200 on valid projectId", async () => {
      currentTenantId = mockTenantId;
      const res = await app.inject({
        method: "GET",
        url: `/tool-crib/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(200);
    });
  });
});
