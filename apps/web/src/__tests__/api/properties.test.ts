import { describe, it, expect, vi, type Mock } from "vitest";
import { propertiesApi } from "@/lib/api/properties.api";
import { api } from "@/lib/api/core";
import type {
  CreateTowerInput,
  CreateFloorInput,
  CreateUnitInput,
  GenerateTowerInput,
  CreateUnitPricingInput,
} from "@pillar/shared";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Properties API Client (Point 2 - Route Mismatch Remediation)", () => {
  const projectId = "11111111-1111-1111-1111-111111111111";
  const towerId = "22222222-2222-2222-2222-222222222222";
  const floorId = "33333333-3333-3333-3333-333333333333";
  const unitId = "44444444-4444-4444-4444-444444444444";

  describe("Towers", () => {
    it("calls GET /projects/:projectId/towers", async () => {
      (api.get as Mock).mockResolvedValueOnce({ data: { data: [] } });
      await propertiesApi.getTowers(projectId);
      expect(api.get).toHaveBeenCalledWith(`/projects/${projectId}/towers`);
    });

    it("calls POST /projects/:projectId/towers without phantom /properties segment", async () => {
      const payload: CreateTowerInput = { name: "Tower A", totalFloors: 10 };
      (api.post as Mock).mockResolvedValueOnce({
        data: { data: { id: towerId, ...payload } },
      });
      await propertiesApi.createTower(projectId, payload);
      expect(api.post).toHaveBeenCalledWith(
        `/projects/${projectId}/towers`,
        payload,
      );
    });

    it("calls POST /projects/:projectId/towers/generate", async () => {
      const payload: GenerateTowerInput = {
        name: "North Tower",
        type: "residential",
        totalFloors: 5,
        unitsPerFloor: 4,
        unitType: "2BHK",
        basePrice: 500000,
      };
      (api.post as Mock).mockResolvedValueOnce({
        data: { data: { id: towerId, name: "North Tower" } },
      });
      await propertiesApi.generateTower(projectId, payload);
      expect(api.post).toHaveBeenCalledWith(
        `/projects/${projectId}/towers/generate`,
        payload,
      );
    });

    it("calls GET, PATCH, DELETE for single tower", async () => {
      (api.get as Mock).mockResolvedValueOnce({ data: { id: towerId } });
      await propertiesApi.getTower(towerId);
      expect(api.get).toHaveBeenCalledWith(`/towers/${towerId}`);

      (api.patch as Mock).mockResolvedValueOnce({
        data: { id: towerId, name: "Updated" },
      });
      await propertiesApi.updateTower(towerId, { name: "Updated" });
      expect(api.patch).toHaveBeenCalledWith(`/towers/${towerId}`, {
        name: "Updated",
      });

      (api.delete as Mock).mockResolvedValueOnce({ data: { success: true } });
      await propertiesApi.deleteTower(towerId);
      expect(api.delete).toHaveBeenCalledWith(`/towers/${towerId}`);
    });
  });

  describe("Floors", () => {
    it("calls GET /towers/:towerId/floors without phantom /properties segment", async () => {
      (api.get as Mock).mockResolvedValueOnce({ data: { data: [] } });
      await propertiesApi.getFloors(towerId);
      expect(api.get).toHaveBeenCalledWith(`/towers/${towerId}/floors`);
    });

    it("calls POST /towers/:towerId/floors without phantom /properties segment", async () => {
      const payload: CreateFloorInput = { floorNumber: 1, name: "First Floor" };
      (api.post as Mock).mockResolvedValueOnce({
        data: { data: { id: floorId, ...payload } },
      });
      await propertiesApi.createFloor(towerId, payload);
      expect(api.post).toHaveBeenCalledWith(
        `/towers/${towerId}/floors`,
        payload,
      );
    });

    it("calls bulkCreateFloors, updateFloor, deleteFloor", async () => {
      const bulkPayload: CreateFloorInput[] = [
        { floorNumber: 2 },
        { floorNumber: 3 },
      ];
      (api.post as Mock).mockResolvedValueOnce({ data: { count: 2 } });
      await propertiesApi.bulkCreateFloors(towerId, bulkPayload);
      expect(api.post).toHaveBeenCalledWith(
        `/towers/${towerId}/floors/bulk`,
        bulkPayload,
      );

      (api.patch as Mock).mockResolvedValueOnce({
        data: { id: floorId, name: "Updated Floor" },
      });
      await propertiesApi.updateFloor(floorId, { name: "Updated Floor" });
      expect(api.patch).toHaveBeenCalledWith(`/floors/${floorId}`, {
        name: "Updated Floor",
      });

      (api.delete as Mock).mockResolvedValueOnce({ data: { success: true } });
      await propertiesApi.deleteFloor(floorId);
      expect(api.delete).toHaveBeenCalledWith(`/floors/${floorId}`);
    });
  });

  describe("Units", () => {
    it("calls GET /floors/:floorId/units without phantom /properties segment", async () => {
      (api.get as Mock).mockResolvedValueOnce({ data: { data: [] } });
      await propertiesApi.getUnits(floorId);
      expect(api.get).toHaveBeenCalledWith(`/floors/${floorId}/units`);
    });

    it("calls GET /projects/:projectId/units/availability without phantom /properties segment", async () => {
      (api.get as Mock).mockResolvedValueOnce({ data: { data: [] } });
      await propertiesApi.getProjectUnitsAvailability(projectId);
      expect(api.get).toHaveBeenCalledWith(
        `/projects/${projectId}/units/availability`,
      );
    });

    it("calls POST /floors/:floorId/units without phantom /properties segment", async () => {
      const payload: CreateUnitInput = {
        unitNumber: "101",
        unitType: "2BHK",
        status: "available",
      };
      (api.post as Mock).mockResolvedValueOnce({
        data: { data: { id: unitId, ...payload } },
      });
      await propertiesApi.createUnit(floorId, payload);
      expect(api.post).toHaveBeenCalledWith(
        `/floors/${floorId}/units`,
        payload,
      );
    });

    it("calls bulkCreateUnits, updateUnit, deleteUnit", async () => {
      const bulkPayload: CreateUnitInput[] = [
        { unitNumber: "102", unitType: "2BHK", status: "available" },
      ];
      (api.post as Mock).mockResolvedValueOnce({ data: { count: 1 } });
      await propertiesApi.bulkCreateUnits(floorId, bulkPayload);
      expect(api.post).toHaveBeenCalledWith(
        `/floors/${floorId}/units/bulk`,
        bulkPayload,
      );

      (api.patch as Mock).mockResolvedValueOnce({
        data: { id: unitId, status: "booked" },
      });
      await propertiesApi.updateUnit(unitId, { status: "booked" });
      expect(api.patch).toHaveBeenCalledWith(`/units/${unitId}`, {
        status: "booked",
      });

      (api.delete as Mock).mockResolvedValueOnce({ data: { success: true } });
      await propertiesApi.deleteUnit(unitId);
      expect(api.delete).toHaveBeenCalledWith(`/units/${unitId}`);
    });
  });

  describe("Unit Pricing", () => {
    it("calls addUnitPricing, updateUnitPricing, removeUnitPricing", async () => {
      const pricingPayload: CreateUnitPricingInput = {
        component: "Base Price",
        amount: 250000,
        isEditable: true,
      };
      (api.post as Mock).mockResolvedValueOnce({
        data: { id: "pricing-1", ...pricingPayload },
      });
      await propertiesApi.addUnitPricing(unitId, pricingPayload);
      expect(api.post).toHaveBeenCalledWith(
        `/units/${unitId}/pricing`,
        pricingPayload,
      );

      (api.patch as Mock).mockResolvedValueOnce({
        data: { id: "pricing-1", amount: 260000 },
      });
      await propertiesApi.updateUnitPricing("pricing-1", { amount: 260000 });
      expect(api.patch).toHaveBeenCalledWith("/units/pricing/pricing-1", {
        amount: 260000,
      });

      (api.delete as Mock).mockResolvedValueOnce({ data: { success: true } });
      await propertiesApi.removeUnitPricing("pricing-1");
      expect(api.delete).toHaveBeenCalledWith("/units/pricing/pricing-1");
    });
  });
});
