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

describe("Property Routes (Point 2 - Route Path & Hierarchy Verification)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockTowerId = "44444444-4444-4444-4444-444444444444";
  const mockFloorId = "55555555-5555-5555-5555-555555555555";
  const mockUnitId = "66666666-6666-6666-6666-666666666666";

  let app: any;
  let currentRole: Role | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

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

    // Registered without prefix in routes/v1/index.ts
    await app.register(propertyRoutes);
    await app.ready();
  });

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
  });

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
      expect(PropertyService.getFloors).toHaveBeenCalledWith(
        mockTenantId,
        mockTowerId,
      );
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
      expect(PropertyService.createFloor).toHaveBeenCalledWith(
        mockTenantId,
        mockTowerId,
        expect.objectContaining({ floorNumber: 2 }),
      );
    });
  });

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
      expect(PropertyService.getUnits).toHaveBeenCalledWith(
        mockTenantId,
        mockFloorId,
      );
    });

    it("GET /projects/:projectId/units/availability returns 200 with units availability", async () => {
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
      expect(PropertyService.getProjectUnits).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
      );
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
      expect(PropertyService.createUnit).toHaveBeenCalledWith(
        mockTenantId,
        mockFloorId,
        expect.objectContaining({ unitNumber: "201" }),
      );
    });

    it("PATCH /units/:unitId returns 200 with updated unit status including reserved", async () => {
      const payload = {
        status: "reserved",
        facing: "North-East",
      };
      const updatedUnit = {
        id: mockUnitId,
        unitNumber: "201",
        status: "reserved",
        facingDirection: "North-East",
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
      expect(PropertyService.updateUnit).toHaveBeenCalledWith(
        mockTenantId,
        mockUnitId,
        expect.objectContaining({ status: "reserved", facing: "North-East" }),
      );
    });
  });

  describe("Unit Pricing Endpoints", () => {
    it("POST /units/:unitId/pricing returns 201 with pricing record", async () => {
      const payload = { component: "Base Rate", amount: 200000 };
      const createdPricing = { id: "pricing-123", ...payload };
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
      expect(PropertyService.addUnitPricing).toHaveBeenCalledWith(
        mockTenantId,
        mockUnitId,
        expect.objectContaining({ component: "Base Rate", amount: 200000 }),
      );
    });
  });
});
