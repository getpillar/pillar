import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { requireTenant, requireUser } from "@/plugins/tenant.plugin.js";
import * as PropertyService from "@/modules/properties/services/property.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
} from "@/common/utils/response.util.js";
import {
  CreateTowerSchema,
  UpdateTowerSchema,
  CreateFloorSchema,
  UpdateFloorSchema,
  CreateUnitSchema,
  UpdateUnitSchema,
  CreateUnitPricingSchema,
  UpdateUnitPricingSchema,
  GenerateTowerSchema,
} from "@pillar/shared";

const projectIdSchema = z.object({ projectId: z.string().uuid() });
const towerIdSchema = z.object({ towerId: z.string().uuid() });
const floorIdSchema = z.object({ floorId: z.string().uuid() });
const unitIdSchema = z.object({ unitId: z.string().uuid() });

export const propertyRoutes: FastifyPluginAsync = async (fastify) => {
  // Common pre-handlers for all property routes
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // --- TOWERS ---

  fastify.get("/projects/:projectId/towers", async (request, reply) => {
    const { projectId } = projectIdSchema.parse(request.params);
    const towers = await PropertyService.getTowers(
      request.tenantId!,
      projectId,
    );
    return sendSuccess(reply, towers);
  });

  fastify.post(
    "/projects/:projectId/towers",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { projectId } = projectIdSchema.parse(request.params);
      const data = CreateTowerSchema.parse(request.body);
      const tower = await PropertyService.createTower(
        request.tenantId!,
        projectId,
        data,
      );
      return sendCreated(reply, tower);
    },
  );

  fastify.post(
    "/projects/:projectId/towers/generate",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { projectId } = projectIdSchema.parse(request.params);
      const data = GenerateTowerSchema.parse(request.body);
      const tower = await PropertyService.generateTower(
        request.tenantId!,
        projectId,
        data,
      );
      return sendCreated(reply, tower);
    },
  );

  fastify.get("/towers/:towerId", async (request, reply) => {
    const { towerId } = towerIdSchema.parse(request.params);
    const tower = await PropertyService.getTower(request.tenantId!, towerId);
    if (!tower) return sendNotFound(reply, "Tower not found");
    return sendSuccess(reply, tower);
  });

  fastify.patch(
    "/towers/:towerId",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { towerId } = towerIdSchema.parse(request.params);
      const data = UpdateTowerSchema.parse(request.body);
      const tower = await PropertyService.updateTower(
        request.tenantId!,
        towerId,
        data,
      );
      return sendSuccess(reply, tower);
    },
  );

  fastify.delete(
    "/towers/:towerId",
    {
      preHandler: [requireRoles(["owner", "admin"])],
    },
    async (request, reply) => {
      const { towerId } = towerIdSchema.parse(request.params);
      await PropertyService.deleteTower(request.tenantId!, towerId);
      return sendSuccess(reply, { success: true });
    },
  );

  // --- FLOORS ---

  fastify.get("/towers/:towerId/floors", async (request, reply) => {
    const { towerId } = towerIdSchema.parse(request.params);
    const floors = await PropertyService.getFloors(request.tenantId!, towerId);
    return sendSuccess(reply, floors);
  });

  fastify.post(
    "/towers/:towerId/floors",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { towerId } = towerIdSchema.parse(request.params);
      const data = CreateFloorSchema.parse(request.body);
      const floor = await PropertyService.createFloor(
        request.tenantId!,
        towerId,
        data,
      );
      return sendCreated(reply, floor);
    },
  );

  fastify.post(
    "/towers/:towerId/floors/bulk",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { towerId } = towerIdSchema.parse(request.params);
      const data = z.array(CreateFloorSchema).parse(request.body);
      const result = await PropertyService.bulkCreateFloors(
        request.tenantId!,
        towerId,
        data,
      );
      return sendCreated(reply, result);
    },
  );

  fastify.patch(
    "/floors/:floorId",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { floorId } = floorIdSchema.parse(request.params);
      const data = UpdateFloorSchema.parse(request.body);
      const floor = await PropertyService.updateFloor(
        request.tenantId!,
        floorId,
        data,
      );
      return sendSuccess(reply, floor);
    },
  );

  fastify.delete(
    "/floors/:floorId",
    {
      preHandler: [requireRoles(["owner", "admin"])],
    },
    async (request, reply) => {
      const { floorId } = floorIdSchema.parse(request.params);
      await PropertyService.deleteFloor(request.tenantId!, floorId);
      return sendSuccess(reply, { success: true });
    },
  );

  // --- UNITS ---

  fastify.get("/floors/:floorId/units", async (request, reply) => {
    const { floorId } = floorIdSchema.parse(request.params);
    const units = await PropertyService.getUnits(request.tenantId!, floorId);
    return sendSuccess(reply, units);
  });

  fastify.get(
    "/projects/:projectId/units/availability",
    async (request, reply) => {
      const { projectId } = projectIdSchema.parse(request.params);
      const units = await PropertyService.getProjectUnits(
        request.tenantId!,
        projectId,
      );
      return sendSuccess(reply, units);
    },
  );

  fastify.get("/units/:unitId", async (request, reply) => {
    const { unitId } = unitIdSchema.parse(request.params);
    const unit = await PropertyService.getUnit(request.tenantId!, unitId);
    if (!unit) return sendNotFound(reply, "Unit not found");
    return sendSuccess(reply, unit);
  });

  fastify.post(
    "/floors/:floorId/units",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { floorId } = floorIdSchema.parse(request.params);
      const data = CreateUnitSchema.parse(request.body);
      const unit = await PropertyService.createUnit(
        request.tenantId!,
        floorId,
        data,
      );
      return sendCreated(reply, unit);
    },
  );

  fastify.post(
    "/floors/:floorId/units/bulk",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { floorId } = floorIdSchema.parse(request.params);
      const data = z.array(CreateUnitSchema).parse(request.body);
      const result = await PropertyService.bulkCreateUnits(
        request.tenantId!,
        floorId,
        data,
      );
      return sendCreated(reply, result);
    },
  );

  fastify.patch(
    "/units/:unitId",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { unitId } = unitIdSchema.parse(request.params);
      const data = UpdateUnitSchema.parse(request.body);
      const unit = await PropertyService.updateUnit(
        request.tenantId!,
        unitId,
        data,
      );
      return sendSuccess(reply, unit);
    },
  );

  fastify.delete(
    "/units/:unitId",
    {
      preHandler: [requireRoles(["owner", "admin"])],
    },
    async (request, reply) => {
      const { unitId } = unitIdSchema.parse(request.params);
      await PropertyService.deleteUnit(request.tenantId!, unitId);
      return sendSuccess(reply, { success: true });
    },
  );

  // --- UNIT PRICING ---

  fastify.post(
    "/units/:unitId/pricing",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { unitId } = unitIdSchema.parse(request.params);
      const data = CreateUnitPricingSchema.parse(request.body);
      const pricing = await PropertyService.addUnitPricing(
        request.tenantId!,
        unitId,
        data,
      );
      return sendCreated(reply, pricing);
    },
  );

  fastify.patch(
    "/units/pricing/:id",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const data = UpdateUnitPricingSchema.parse(request.body);
      const pricing = await PropertyService.updateUnitPricing(
        request.tenantId!,
        id,
        data,
      );
      return sendSuccess(reply, pricing);
    },
  );

  fastify.delete(
    "/units/pricing/:id",
    {
      preHandler: [requireRoles(["owner", "admin", "manager"])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      await PropertyService.removeUnitPricing(request.tenantId!, id);
      return sendSuccess(reply, { success: true });
    },
  );
};
