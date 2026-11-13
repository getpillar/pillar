import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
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
  BulkCreateFloorsSchema,
  CreateUnitSchema,
  UpdateUnitSchema,
  BulkCreateUnitsSchema,
  CreateUnitPricingSchema,
  UpdateUnitPricingSchema,
  GenerateTowerSchema,
  TowerQuerySchema,
  FloorQuerySchema,
  UnitQuerySchema,
  UnitAvailabilityQuerySchema,
  TowerIdParamSchema,
  FloorIdParamSchema,
  UnitIdParamSchema,
} from "@pillar/shared";

const propertyTags = ["Properties"];

export const propertyRoutes: FastifyPluginAsync = async (fastify) => {
  // Common pre-handlers for all property routes
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // ==========================================
  // 1. TOWERS
  // ==========================================

  // List towers for a project
  fastify.get(
    "/projects/:projectId/towers",
    {
      schema: {
        tags: propertyTags,
        summary: "Get Towers for a Project",
        description:
          "Retrieve all towers associated with a project, with optional status/type filtering and pagination.",
        params: projectIdParamSchema,
        querystring: TowerQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? TowerQuerySchema.parse(rawQuery)
          : undefined;
      const towers = query
        ? await PropertyService.getTowers(
            requireTenantId(request),
            projectId,
            query,
          )
        : await PropertyService.getTowers(requireTenantId(request), projectId);
      return sendSuccess(reply, towers);
    },
  );

  // Create a tower under a project
  fastify.post(
    "/projects/:projectId/towers",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Create a Tower",
        description: "Create a new tower under a specific project.",
        params: projectIdParamSchema,
        body: CreateTowerSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const data = CreateTowerSchema.parse(request.body);
      const tower = await PropertyService.createTower(
        requireTenantId(request),
        projectId,
        data,
      );
      if (!tower) {
        return sendNotFound(reply, "Project not found");
      }
      return sendCreated(reply, tower);
    },
  );

  // Generate full tower hierarchy with floors and units
  fastify.post(
    "/projects/:projectId/towers/generate",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Generate Tower Hierarchy",
        description:
          "Automatically generate a full tower hierarchy with typical floors and units.",
        params: projectIdParamSchema,
        body: GenerateTowerSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const data = GenerateTowerSchema.parse(request.body);
      const tower = await PropertyService.generateTower(
        requireTenantId(request),
        projectId,
        data,
      );
      if (!tower) {
        return sendNotFound(reply, "Project not found");
      }
      return sendCreated(reply, tower);
    },
  );

  // Get a single tower by ID
  fastify.get(
    "/towers/:towerId",
    {
      schema: {
        tags: propertyTags,
        summary: "Get Tower by ID",
        description: "Retrieve a single tower by ID with its child floors.",
        params: TowerIdParamSchema,
      },
    },
    async (request, reply) => {
      const { towerId } = TowerIdParamSchema.parse(request.params);
      const tower = await PropertyService.getTower(
        requireTenantId(request),
        towerId,
      );
      if (!tower) {
        return sendNotFound(reply, "Tower not found");
      }
      return sendSuccess(reply, tower);
    },
  );

  // Update a tower
  fastify.patch(
    "/towers/:towerId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Update a Tower",
        description: "Update details or status of a tower.",
        params: TowerIdParamSchema,
        body: UpdateTowerSchema,
      },
    },
    async (request, reply) => {
      const { towerId } = TowerIdParamSchema.parse(request.params);
      const data = UpdateTowerSchema.parse(request.body);
      const tower = await PropertyService.updateTower(
        requireTenantId(request),
        towerId,
        data,
      );
      if (!tower) {
        return sendNotFound(reply, "Tower not found");
      }
      return sendSuccess(reply, tower);
    },
  );

  // Soft-delete a tower and cascade to floors and units
  fastify.delete(
    "/towers/:towerId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: propertyTags,
        summary: "Delete a Tower",
        description: "Soft-delete a tower and cascade to its floors and units.",
        params: TowerIdParamSchema,
      },
    },
    async (request, reply) => {
      const { towerId } = TowerIdParamSchema.parse(request.params);
      const result = await PropertyService.deleteTower(
        requireTenantId(request),
        towerId,
      );
      if (!result) {
        return sendNotFound(reply, "Tower not found");
      }
      return sendSuccess(reply, { success: true });
    },
  );

  // ==========================================
  // 2. FLOORS
  // ==========================================

  // List floors for a tower
  fastify.get(
    "/towers/:towerId/floors",
    {
      schema: {
        tags: propertyTags,
        summary: "Get Floors for a Tower",
        description: "Retrieve all floors belonging to a tower.",
        params: TowerIdParamSchema,
        querystring: FloorQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { towerId } = TowerIdParamSchema.parse(request.params);
      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? FloorQuerySchema.parse(rawQuery)
          : undefined;
      const floors = query
        ? await PropertyService.getFloors(
            requireTenantId(request),
            towerId,
            query,
          )
        : await PropertyService.getFloors(requireTenantId(request), towerId);
      return sendSuccess(reply, floors);
    },
  );

  // Create a single floor under a tower
  fastify.post(
    "/towers/:towerId/floors",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Create a Floor",
        description: "Create a single floor under a tower.",
        params: TowerIdParamSchema,
        body: CreateFloorSchema,
      },
    },
    async (request, reply) => {
      const { towerId } = TowerIdParamSchema.parse(request.params);
      const data = CreateFloorSchema.parse(request.body);
      const floor = await PropertyService.createFloor(
        requireTenantId(request),
        towerId,
        data,
      );
      if (!floor) {
        return sendNotFound(reply, "Tower not found");
      }
      return sendCreated(reply, floor);
    },
  );

  // Bulk create floors under a tower
  fastify.post(
    "/towers/:towerId/floors/bulk",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Bulk Create Floors",
        description:
          "Create multiple floors under a tower in a single request.",
        params: TowerIdParamSchema,
        body: BulkCreateFloorsSchema,
      },
    },
    async (request, reply) => {
      const { towerId } = TowerIdParamSchema.parse(request.params);
      const data = BulkCreateFloorsSchema.parse(request.body);
      const result = await PropertyService.bulkCreateFloors(
        requireTenantId(request),
        towerId,
        data,
      );
      if (!result) {
        return sendNotFound(reply, "Tower not found");
      }
      return sendCreated(reply, result);
    },
  );

  // Update a floor
  fastify.patch(
    "/floors/:floorId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Update a Floor",
        description: "Update details of a floor.",
        params: FloorIdParamSchema,
        body: UpdateFloorSchema,
      },
    },
    async (request, reply) => {
      const { floorId } = FloorIdParamSchema.parse(request.params);
      const data = UpdateFloorSchema.parse(request.body);
      const floor = await PropertyService.updateFloor(
        requireTenantId(request),
        floorId,
        data,
      );
      if (!floor) {
        return sendNotFound(reply, "Floor not found");
      }
      return sendSuccess(reply, floor);
    },
  );

  // Soft-delete a floor and cascade to its units
  fastify.delete(
    "/floors/:floorId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: propertyTags,
        summary: "Delete a Floor",
        description: "Soft-delete a floor and cascade to its units.",
        params: FloorIdParamSchema,
      },
    },
    async (request, reply) => {
      const { floorId } = FloorIdParamSchema.parse(request.params);
      const result = await PropertyService.deleteFloor(
        requireTenantId(request),
        floorId,
      );
      if (!result) {
        return sendNotFound(reply, "Floor not found");
      }
      return sendSuccess(reply, { success: true });
    },
  );

  // ==========================================
  // 3. UNITS
  // ==========================================

  // Get units for a floor
  fastify.get(
    "/floors/:floorId/units",
    {
      schema: {
        tags: propertyTags,
        summary: "Get Units for a Floor",
        description:
          "Retrieve all units belonging to a floor with their pricing.",
        params: FloorIdParamSchema,
        querystring: UnitQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { floorId } = FloorIdParamSchema.parse(request.params);
      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? UnitQuerySchema.parse(rawQuery)
          : undefined;
      const units = query
        ? await PropertyService.getUnits(
            requireTenantId(request),
            floorId,
            query,
          )
        : await PropertyService.getUnits(requireTenantId(request), floorId);
      return sendSuccess(reply, units);
    },
  );

  // Get project units availability matrix
  fastify.get(
    "/projects/:projectId/units/availability",
    {
      schema: {
        tags: propertyTags,
        summary: "Get Units Availability",
        description:
          "Live view of unit statuses and pricing across all towers of a project.",
        params: projectIdParamSchema,
        querystring: UnitAvailabilityQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? UnitAvailabilityQuerySchema.parse(rawQuery)
          : undefined;
      const units = query
        ? await PropertyService.getProjectUnits(
            requireTenantId(request),
            projectId,
            query,
          )
        : await PropertyService.getProjectUnits(
            requireTenantId(request),
            projectId,
          );
      return sendSuccess(reply, units);
    },
  );

  // Get a single unit by ID
  fastify.get(
    "/units/:unitId",
    {
      schema: {
        tags: propertyTags,
        summary: "Get Unit by ID",
        description:
          "Retrieve a single unit by ID with pricing and floor/tower metadata.",
        params: UnitIdParamSchema,
      },
    },
    async (request, reply) => {
      const { unitId } = UnitIdParamSchema.parse(request.params);
      const unit = await PropertyService.getUnit(
        requireTenantId(request),
        unitId,
      );
      if (!unit) {
        return sendNotFound(reply, "Unit not found");
      }
      return sendSuccess(reply, unit);
    },
  );

  // Create a single unit under a floor
  fastify.post(
    "/floors/:floorId/units",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Create a Unit",
        description: "Create a single unit under a floor.",
        params: FloorIdParamSchema,
        body: CreateUnitSchema,
      },
    },
    async (request, reply) => {
      const { floorId } = FloorIdParamSchema.parse(request.params);
      const data = CreateUnitSchema.parse(request.body);
      const unit = await PropertyService.createUnit(
        requireTenantId(request),
        floorId,
        data,
      );
      if (!unit) {
        return sendNotFound(reply, "Floor not found");
      }
      return sendCreated(reply, unit);
    },
  );

  // Bulk create units under a floor
  fastify.post(
    "/floors/:floorId/units/bulk",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Bulk Create Units",
        description: "Create multiple units under a floor in a single request.",
        params: FloorIdParamSchema,
        body: BulkCreateUnitsSchema,
      },
    },
    async (request, reply) => {
      const { floorId } = FloorIdParamSchema.parse(request.params);
      const data = BulkCreateUnitsSchema.parse(request.body);
      const result = await PropertyService.bulkCreateUnits(
        requireTenantId(request),
        floorId,
        data,
      );
      if (!result) {
        return sendNotFound(reply, "Floor not found");
      }
      return sendCreated(reply, result);
    },
  );

  // Update a unit
  fastify.patch(
    "/units/:unitId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Update a Unit",
        description: "Update details or status of a unit.",
        params: UnitIdParamSchema,
        body: UpdateUnitSchema,
      },
    },
    async (request, reply) => {
      const { unitId } = UnitIdParamSchema.parse(request.params);
      const data = UpdateUnitSchema.parse(request.body);
      const unit = await PropertyService.updateUnit(
        requireTenantId(request),
        unitId,
        data,
      );
      if (!unit) {
        return sendNotFound(reply, "Unit not found");
      }
      return sendSuccess(reply, unit);
    },
  );

  // Soft-delete a unit
  fastify.delete(
    "/units/:unitId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: propertyTags,
        summary: "Delete a Unit",
        description: "Soft-delete a unit.",
        params: UnitIdParamSchema,
      },
    },
    async (request, reply) => {
      const { unitId } = UnitIdParamSchema.parse(request.params);
      const result = await PropertyService.deleteUnit(
        requireTenantId(request),
        unitId,
      );
      if (!result) {
        return sendNotFound(reply, "Unit not found");
      }
      return sendNoContent(reply);
    },
  );

  // ==========================================
  // 4. UNIT PRICING
  // ==========================================

  // Add unit pricing component
  fastify.post(
    "/units/:unitId/pricing",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Add Unit Pricing Component",
        description:
          "Add a price component (base, parking, floor-rise, GST, etc.) to a unit.",
        params: UnitIdParamSchema,
        body: CreateUnitPricingSchema,
      },
    },
    async (request, reply) => {
      const { unitId } = UnitIdParamSchema.parse(request.params);
      const data = CreateUnitPricingSchema.parse(request.body);
      const pricing = await PropertyService.addUnitPricing(
        requireTenantId(request),
        unitId,
        data,
      );
      if (!pricing) {
        return sendNotFound(reply, "Unit not found");
      }
      return sendCreated(reply, pricing);
    },
  );

  // Update unit pricing component
  fastify.patch(
    "/units/pricing/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Update Unit Pricing Component",
        description: "Update an existing unit pricing component.",
        params: idParamSchema,
        body: UpdateUnitPricingSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const data = UpdateUnitPricingSchema.parse(request.body);
      const pricing = await PropertyService.updateUnitPricing(
        requireTenantId(request),
        id,
        data,
      );
      if (!pricing) {
        return sendNotFound(reply, "Pricing component not found");
      }
      return sendSuccess(reply, pricing);
    },
  );

  // Remove unit pricing component
  fastify.delete(
    "/units/pricing/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: propertyTags,
        summary: "Remove Unit Pricing Component",
        description: "Remove a pricing component from a unit.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const result = await PropertyService.removeUnitPricing(
        requireTenantId(request),
        id,
      );
      if (!result) {
        return sendNotFound(reply, "Pricing component not found");
      }
      return sendSuccess(reply, { success: true });
    },
  );
};
