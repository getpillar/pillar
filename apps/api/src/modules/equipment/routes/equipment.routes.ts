import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";

import { idParamSchema } from "@/common/schemas/common.schema.js";
import * as EquipmentService from "@/modules/equipment/services/equipment.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";

import {
  createEquipmentSchema,
  updateEquipmentSchema,
  checkoutEquipmentSchema,
  checkinEquipmentSchema,
  createMaintenanceSchema,
  updateMaintenanceSchema,
} from "@/modules/equipment/schemas/equipment.schema.js";

export const equipmentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);
    const query = request.query as Record<string, string>;

    const result = await EquipmentService.getEquipmentList(tenantId, query);
    return sendSuccess(reply, result.data);
  });

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await EquipmentService.getEquipmentById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createEquipmentSchema.parse(request.body);

      const result = await EquipmentService.createEquipment({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "DUPLICATE") {
        return sendConflict(
          reply,
          "DUPLICATE",
          "Equipment name must be unique within tenant",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = updateEquipmentSchema.parse(request.body);

      const result = await EquipmentService.updateEquipment(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await EquipmentService.deleteEquipment(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/checkout",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = checkoutEquipmentSchema.parse(request.body);

      const result = await EquipmentService.checkoutEquipment(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      if (result.error === "NOT_AVAILABLE") {
        return sendBadRequest(
          reply,
          "NOT_AVAILABLE",
          result.message || "Equipment is not available",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/checkin",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = checkinEquipmentSchema.parse(request.body);

      const result = await EquipmentService.checkinEquipment(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      if (result.error === "NOT_CHECKED_OUT") {
        return sendBadRequest(
          reply,
          "NOT_CHECKED_OUT",
          "Equipment is not currently checked out",
        );
      }

      if (result.error === "NO_ASSIGNMENT") {
        return sendBadRequest(
          reply,
          "NO_ASSIGNMENT",
          "No active assignment found",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/history",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await EquipmentService.getEquipmentHistory(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/maintenance",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createMaintenanceSchema.parse(request.body);

      const result = await EquipmentService.scheduleMaintenance({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/maintenance/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = updateMaintenanceSchema.parse(request.body);

      const result = await EquipmentService.updateMaintenanceRecord(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Maintenance record");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/due-maintenance",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as { days?: string };
      const days = parseInt(query.days || "30", 10);

      const result = await EquipmentService.getDueMaintenance(tenantId, days);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/analytics",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as { startDate?: string; endDate?: string };

      const startDate = query.startDate
        ? new Date(query.startDate)
        : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const endDate = query.endDate ? new Date(query.endDate) : new Date();

      const result = await EquipmentService.getEquipmentAnalytics(
        tenantId,
        startDate,
        endDate,
      );

      return sendSuccess(reply, result.data);
    },
  );
};
