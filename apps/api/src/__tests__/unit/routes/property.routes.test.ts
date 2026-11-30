/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { propertyRoutes } from "@/modules/properties/routes/property.routes.js";
import * as PropertyService from "@/modules/properties/services/property.service.js";

vi.mock("@/modules/properties/services/property.service.js", () => ({
  getTowers: vi.fn(),
  getTower: vi.fn(),
  createTower: vi.fn(),
  generateTower: vi.fn(),
  updateTower: vi.fn(),
  deleteTower: vi.fn(),
  getFloors: vi.fn(),
  getFloor: vi.fn(),
  createFloor: vi.fn(),
  bulkCreateFloors: vi.fn(),
  updateFloor: vi.fn(),
  deleteFloor: vi.fn(),
  getUnits: vi.fn(),
  getProjectUnits: vi.fn(),
  getUnit: vi.fn(),
  createUnit: vi.fn(),
  bulkCreateUnits: vi.fn(),
  updateUnit: vi.fn(),
  deleteUnit: vi.fn(),
  addUnitPricing: vi.fn(),
  updateUnitPricing: vi.fn(),
  removeUnitPricing: vi.fn(),
}));

describe("Property Routes Unit Test Suite", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockTowerId = "44444444-4444-4444-4444-444444444444";
  const mockFloorId = "55555555-5555-5555-5555-555555555555";
  const mockUnitId = "66666666-6666-6666-6666-666666666666";
  const mockPricingId = "77777777-7777-7777-7777-777777777777";

  let app: any;
  let currentRole: Role | undefined;
  let hasTenant: boolean;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;
    hasTenant = true;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = hasTenant ? mockTenantId : undefined;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(propertyRoutes);
    await app.ready();
  });

  // ==========================================
  // 1. TOWERS ENDPOINTS
  // ==========================================
  describe("Towers Endpoints", () => {
    it("GET /projects/:projectId/towers returns 200 with scoped towers", async () => {
      const mockTowers = [
        { id: mockTowerId, name: "Tower A", totalFloors: 10 },
      ];
      vi.mocked(PropertyService.getTowers).mockResolvedValueOnce(
        mockTowers as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/towers`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockTowers });
      expect(PropertyService.getTowers).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
      );
    });

    it("GET /projects/:projectId/towers returns 200 with query filters", async () => {
      const mockTowers = [{ id: mockTowerId, name: "Tower A" }];
      vi.mocked(PropertyService.getTowers).mockResolvedValueOnce(
        mockTowers as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/towers?status=planning`,
      });

      expect(response.statusCode).toBe(200);
      expect(PropertyService.getTowers).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        expect.objectContaining({ status: "planning" }),
      );
    });

    it("POST /projects/:projectId/towers returns 201 with created tower", async () => {
      const payload = { name: "Tower B", totalFloors: 12 };
      const createdTower = { id: mockTowerId, ...payload };
      vi.mocked(PropertyService.createTower).mockResolvedValueOnce(
        createdTower as any,
      );

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/towers`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdTower });
      expect(PropertyService.createTower).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        expect.objectContaining({ name: "Tower B", totalFloors: 12 }),
      );
    });

    it("POST /projects/:projectId/towers returns 404 when project not found", async () => {
      vi.mocked(PropertyService.createTower).mockResolvedValueOnce(null as any);

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/towers`,
        payload: { name: "Tower C", totalFloors: 10 },
      });

      expect(response.statusCode).toBe(404);
    });

    it("POST /projects/:projectId/towers/generate returns 201 with generated hierarchy", async () => {
      const payload = {
        name: "Tower Alpha",
        totalFloors: 5,
        unitsPerFloor: 4,
        unitPrefix: "A",
      };
      const result = { id: mockTowerId, floorsCount: 5, unitsCount: 20 };
      vi.mocked(PropertyService.generateTower).mockResolvedValueOnce(
        result as any,
      );

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/towers/generate`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: result });
    });

    it("GET /towers/:towerId returns 200 with tower detail", async () => {
      const mockTower = { id: mockTowerId, name: "Tower A" };
      vi.mocked(PropertyService.getTower).mockResolvedValueOnce(
        mockTower as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/towers/${mockTowerId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockTower });
    });

    it("GET /towers/:towerId returns 404 when not found", async () => {
      vi.mocked(PropertyService.getTower).mockResolvedValueOnce(null as any);

      const response = await app.inject({
        method: "GET",
        url: `/towers/${mockTowerId}`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("PATCH /towers/:towerId returns 200 with updated tower", async () => {
      const updated = { id: mockTowerId, name: "Tower A Updated" };
      vi.mocked(PropertyService.updateTower).mockResolvedValueOnce(
        updated as any,
      );

      const response = await app.inject({
        method: "PATCH",
        url: `/towers/${mockTowerId}`,
        payload: { name: "Tower A Updated" },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updated });
    });

    it("DELETE /towers/:towerId returns 200 on successful soft delete", async () => {
      vi.mocked(PropertyService.deleteTower).mockResolvedValueOnce({
        count: 1,
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/towers/${mockTowerId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        success: true,
        data: { success: true },
      });
    });
  });

  // ==========================================
  // 2. FLOORS ENDPOINTS
  // ==========================================
  describe("Floors Endpoints", () => {
    it("GET /towers/:towerId/floors returns 200 with floors", async () => {
      const mockFloors = [{ id: mockFloorId, floorNumber: 1, name: "Lobby" }];
      vi.mocked(PropertyService.getFloors).mockResolvedValueOnce(
        mockFloors as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/towers/${mockTowerId}/floors`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockFloors });
    });

    it("POST /towers/:towerId/floors returns 201 with created floor", async () => {
      const payload = { floorNumber: 2, name: "Second Floor" };
      const createdFloor = { id: mockFloorId, ...payload };
      vi.mocked(PropertyService.createFloor).mockResolvedValueOnce(
        createdFloor as any,
      );

      const response = await app.inject({
        method: "POST",
        url: `/towers/${mockTowerId}/floors`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdFloor });
    });

    it("POST /towers/:towerId/floors/bulk returns 201 with created floors", async () => {
      const payload = [
        { floorNumber: 3, name: "Floor 3" },
        { floorNumber: 4, name: "Floor 4" },
      ];
      vi.mocked(PropertyService.bulkCreateFloors).mockResolvedValueOnce({
        count: 2,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/towers/${mockTowerId}/floors/bulk`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: { count: 2 } });
    });

    it("PATCH /floors/:floorId returns 200 with updated floor", async () => {
      const updated = { id: mockFloorId, status: "completed" };
      vi.mocked(PropertyService.updateFloor).mockResolvedValueOnce(
        updated as any,
      );

      const response = await app.inject({
        method: "PATCH",
        url: `/floors/${mockFloorId}`,
        payload: { status: "completed" },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updated });
    });

    it("DELETE /floors/:floorId returns 200 on successful delete", async () => {
      vi.mocked(PropertyService.deleteFloor).mockResolvedValueOnce({
        count: 1,
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/floors/${mockFloorId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        success: true,
        data: { success: true },
      });
    });
  });

  // ==========================================
  // 3. UNITS ENDPOINTS
  // ==========================================
  describe("Units Endpoints", () => {
    it("GET /floors/:floorId/units returns 200 with units", async () => {
      const mockUnits = [
        { id: mockUnitId, unitNumber: "101", status: "available" },
      ];
      vi.mocked(PropertyService.getUnits).mockResolvedValueOnce(
        mockUnits as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/floors/${mockFloorId}/units`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockUnits });
    });

    it("GET /projects/:projectId/units/availability returns 200", async () => {
      const mockUnits = [
        { id: mockUnitId, unitNumber: "101", status: "available" },
      ];
      vi.mocked(PropertyService.getProjectUnits).mockResolvedValueOnce(
        mockUnits as any,
      );

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/units/availability`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockUnits });
    });

    it("GET /units/:unitId returns 200 with unit detail", async () => {
      const mockUnit = { id: mockUnitId, unitNumber: "101" };
      vi.mocked(PropertyService.getUnit).mockResolvedValueOnce(mockUnit as any);

      const response = await app.inject({
        method: "GET",
        url: `/units/${mockUnitId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockUnit });
    });

    it("POST /floors/:floorId/units returns 201 with created unit", async () => {
      const payload = {
        unitNumber: "201",
        unitType: "2BHK",
        status: "available",
      };
      const createdUnit = { id: mockUnitId, ...payload };
      vi.mocked(PropertyService.createUnit).mockResolvedValueOnce(
        createdUnit as any,
      );

      const response = await app.inject({
        method: "POST",
        url: `/floors/${mockFloorId}/units`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdUnit });
    });

    it("POST /floors/:floorId/units/bulk returns 201 with bulk units", async () => {
      const payload = [
        { unitNumber: "301", unitType: "1BHK" },
        { unitNumber: "302", unitType: "2BHK" },
      ];
      vi.mocked(PropertyService.bulkCreateUnits).mockResolvedValueOnce({
        count: 2,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/floors/${mockFloorId}/units/bulk`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: { count: 2 } });
    });

    it("PATCH /units/:unitId returns 200 with updated unit status including reserved", async () => {
      const payload = { status: "reserved", facingDirection: "North-East" };
      const updatedUnit = {
        id: mockUnitId,
        unitNumber: "201",
        status: "reserved",
      };
      vi.mocked(PropertyService.updateUnit).mockResolvedValueOnce(
        updatedUnit as any,
      );

      const response = await app.inject({
        method: "PATCH",
        url: `/units/${mockUnitId}`,
        payload,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updatedUnit });
    });

    it("DELETE /units/:unitId returns 204 on delete", async () => {
      vi.mocked(PropertyService.deleteUnit).mockResolvedValueOnce({
        count: 1,
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/units/${mockUnitId}`,
      });

      expect(response.statusCode).toBe(204);
    });
  });

  // ==========================================
  // 4. UNIT PRICING ENDPOINTS
  // ==========================================
  describe("Unit Pricing Endpoints", () => {
    it("POST /units/:unitId/pricing returns 201 with pricing record", async () => {
      const payload = { component: "Base Rate", amount: 200000 };
      const createdPricing = { id: mockPricingId, ...payload };
      vi.mocked(PropertyService.addUnitPricing).mockResolvedValueOnce(
        createdPricing as any,
      );

      const response = await app.inject({
        method: "POST",
        url: `/units/${mockUnitId}/pricing`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdPricing });
    });

    it("PATCH /units/pricing/:id returns 200 with updated pricing", async () => {
      const updated = { id: mockPricingId, amount: 250000 };
      vi.mocked(PropertyService.updateUnitPricing).mockResolvedValueOnce(
        updated as any,
      );

      const response = await app.inject({
        method: "PATCH",
        url: `/units/pricing/${mockPricingId}`,
        payload: { amount: 250000 },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updated });
    });

    it("DELETE /units/pricing/:id returns 200 on removal", async () => {
      vi.mocked(PropertyService.removeUnitPricing).mockResolvedValueOnce({
        success: true,
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/units/pricing/${mockPricingId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        success: true,
        data: { success: true },
      });
    });
  });

  // ==========================================
  // 5. SECURITY & VALIDATION GUARDS
  // ==========================================
  describe("Security & Validation Guards", () => {
    it("rejects unauthorized role (Viewer) with 403 Forbidden on create tower", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/towers`,
        payload: { name: "Unauthorized Tower", totalFloors: 10 },
      });

      expect(response.statusCode).toBe(403);
    });

    it("rejects non-admin role (Manager) with 403 Forbidden on delete tower", async () => {
      currentRole = Role.Manager;

      const response = await app.inject({
        method: "DELETE",
        url: `/towers/${mockTowerId}`,
      });

      expect(response.statusCode).toBe(403);
    });

    it("rejects request without tenant with 400 Bad Request", async () => {
      hasTenant = false;

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/towers`,
      });

      expect(response.statusCode).toBe(400);
    });

    it("rejects invalid UUID parameter with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/towers/invalid-uuid/floors`,
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
