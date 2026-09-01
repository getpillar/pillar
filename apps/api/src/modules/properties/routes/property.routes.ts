import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import * as PropertyService from "@/modules/properties/services/property.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
} from "@/common/utils/response.util.js";
import {
  Role,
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
      requireTenantId(request),
      projectId,
    );
    return sendSuccess(reply, towers);
  });

  fastify.post(
    "/projects/:projectId/towers",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { projectId } = projectIdSchema.parse(request.params);
      const data = CreateTowerSchema.parse(request.body);
      const tower = await PropertyService.createTower(
        requireTenantId(request),
        projectId,
        data,
      );
      return sendCreated(reply, tower);
    },
  );

  fastify.post(
    "/projects/:projectId/towers/generate",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { projectId } = projectIdSchema.parse(request.params);
      const data = GenerateTowerSchema.parse(request.body);
      const tower = await PropertyService.generateTower(
        requireTenantId(request),
        projectId,
        data,
      );
      return sendCreated(reply, tower);
    },
  );

  fastify.get("/towers/:towerId", async (request, reply) => {
    const { towerId } = towerIdSchema.parse(request.params);
    const tower = await PropertyService.getTower(
      requireTenantId(request),
      towerId,
    );
    if (!tower) return sendNotFound(reply, "Tower not found");
    return sendSuccess(reply, tower);
  });

  fastify.patch(
    "/towers/:towerId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { towerId } = towerIdSchema.parse(request.params);
      const data = UpdateTowerSchema.parse(request.body);
      const tower = await PropertyService.updateTower(
        requireTenantId(request),
        towerId,
        data,
      );
      return sendSuccess(reply, tower);
    },
  );

  fastify.delete(
    "/towers/:towerId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const { towerId } = towerIdSchema.parse(request.params);
      await PropertyService.deleteTower(requireTenantId(request), towerId);
      return sendSuccess(reply, { success: true });
    },
  );

  // --- FLOORS ---

  fastify.get("/towers/:towerId/floors", async (request, reply) => {
    const { towerId } = towerIdSchema.parse(request.params);
    const floors = await PropertyService.getFloors(
      requireTenantId(request),
      towerId,
    );
    return sendSuccess(reply, floors);
  });

  fastify.post(
    "/towers/:towerId/floors",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { towerId } = towerIdSchema.parse(request.params);
      const data = CreateFloorSchema.parse(request.body);
      const floor = await PropertyService.createFloor(
        requireTenantId(request),
        towerId,
        data,
      );
      return sendCreated(reply, floor);
    },
  );

  fastify.post(
    "/towers/:towerId/floors/bulk",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { towerId } = towerIdSchema.parse(request.params);
      const data = z.array(CreateFloorSchema).parse(request.body);
      const result = await PropertyService.bulkCreateFloors(
        requireTenantId(request),
        towerId,
        data,
      );
      return sendCreated(reply, result);
    },
  );

  fastify.patch(
    "/floors/:floorId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { floorId } = floorIdSchema.parse(request.params);
      const data = UpdateFloorSchema.parse(request.body);
      const floor = await PropertyService.updateFloor(
        requireTenantId(request),
        floorId,
        data,
      );
      return sendSuccess(reply, floor);
    },
  );

  fastify.delete(
    "/floors/:floorId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const { floorId } = floorIdSchema.parse(request.params);
      await PropertyService.deleteFloor(requireTenantId(request), floorId);
      return sendSuccess(reply, { success: true });
    },
  );

  // --- UNITS ---

  fastify.get("/floors/:floorId/units", async (request, reply) => {
    const { floorId } = floorIdSchema.parse(request.params);
    const units = await PropertyService.getUnits(
      requireTenantId(request),
      floorId,
    );
    return sendSuccess(reply, units);
  });

  fastify.get(
    "/projects/:projectId/units/availability",
    async (request, reply) => {
      const { projectId } = projectIdSchema.parse(request.params);
      const units = await PropertyService.getProjectUnits(
        requireTenantId(request),
        projectId,
      );
      return sendSuccess(reply, units);
    },
  );

  fastify.get("/units/:unitId", async (request, reply) => {
    const { unitId } = unitIdSchema.parse(request.params);
    const unit = await PropertyService.getUnit(
      requireTenantId(request),
      unitId,
    );
    if (!unit) return sendNotFound(reply, "Unit not found");
    return sendSuccess(reply, unit);
  });

  fastify.post(
    "/floors/:floorId/units",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { floorId } = floorIdSchema.parse(request.params);
      const data = CreateUnitSchema.parse(request.body);
      const unit = await PropertyService.createUnit(
        requireTenantId(request),
        floorId,
        data,
      );
      return sendCreated(reply, unit);
    },
  );

  fastify.post(
    "/floors/:floorId/units/bulk",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { floorId } = floorIdSchema.parse(request.params);
      const data = z.array(CreateUnitSchema).parse(request.body);
      const result = await PropertyService.bulkCreateUnits(
        requireTenantId(request),
        floorId,
        data,
      );
      return sendCreated(reply, result);
    },
  );

  fastify.patch(
    "/units/:unitId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { unitId } = unitIdSchema.parse(request.params);
      const data = UpdateUnitSchema.parse(request.body);
      const unit = await PropertyService.updateUnit(
        requireTenantId(request),
        unitId,
        data,
      );
      return sendSuccess(reply, unit);
    },
  );

  fastify.delete(
    "/units/:unitId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const { unitId } = unitIdSchema.parse(request.params);
      await PropertyService.deleteUnit(requireTenantId(request), unitId);
      return sendNoContent(reply);
    },
  );

  // --- UNIT PRICING ---

  fastify.post(
    "/units/:unitId/pricing",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { unitId } = unitIdSchema.parse(request.params);
      const data = CreateUnitPricingSchema.parse(request.body);
      const pricing = await PropertyService.addUnitPricing(
        requireTenantId(request),
        unitId,
        data,
      );
      return sendCreated(reply, pricing);
    },
  );

  fastify.patch(
    "/units/pricing/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const data = UpdateUnitPricingSchema.parse(request.body);
      const pricing = await PropertyService.updateUnitPricing(
        requireTenantId(request),
        id,
        data,
      );
      return sendSuccess(reply, pricing);
    },
  );

  fastify.delete(
    "/units/pricing/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      await PropertyService.removeUnitPricing(requireTenantId(request), id);
      return sendSuccess(reply, { success: true });
    },
  );
};
