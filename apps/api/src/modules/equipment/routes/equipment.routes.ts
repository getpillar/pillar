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
  equipmentQuerySchema,
  equipmentHistoryQuerySchema,
  dueMaintenanceQuerySchema,
  equipmentAnalyticsQuerySchema,
  type CreateEquipmentDTO,
  type UpdateEquipmentDTO,
  type CheckoutEquipmentDTO,
  type CheckinEquipmentDTO,
  type CreateMaintenanceDTO,
  type UpdateMaintenanceDTO,
  type EquipmentQueryDTO,
  type EquipmentHistoryQueryDTO,
  type DueMaintenanceQueryDTO,
  type EquipmentAnalyticsQueryDTO,
} from "@/modules/equipment/schemas/equipment.schema.js";

export const equipmentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Equipment"],
        summary: "List equipment with filters and pagination",
        querystring: equipmentQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as EquipmentQueryDTO;

      const result = await EquipmentService.getEquipmentList(tenantId, query);
      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Equipment"],
        summary: "Get equipment asset details by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Equipment"],
        summary: "Create new equipment asset",
        body: createEquipmentSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateEquipmentDTO;

      const result = await EquipmentService.createEquipment({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "DUPLICATE") {
        return sendConflict(
          reply,
          "DUPLICATE",
          "Equipment asset tag must be unique within tenant",
        );
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, result.message || "Project");
      }

      request.log.info(
        {
          tenantId,
          userId,
          equipmentId: result.data?.id,
          assetTag: body.assetTag,
        },
        "Equipment asset created successfully",
      );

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
      schema: {
        tags: ["Equipment"],
        summary: "Update equipment asset",
        params: idParamSchema,
        body: updateEquipmentSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as UpdateEquipmentDTO;

      const result = await EquipmentService.updateEquipment(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, result.message || "Equipment");
      }

      request.log.info(
        { tenantId, userId, equipmentId: id },
        "Equipment asset updated successfully",
      );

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
      schema: {
        tags: ["Equipment"],
        summary: "Soft delete equipment asset",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await EquipmentService.deleteEquipment(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      request.log.info(
        { tenantId, equipmentId: id },
        "Equipment asset soft-deleted successfully",
      );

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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Equipment"],
        summary: "Check out equipment to user or project",
        params: idParamSchema,
        body: checkoutEquipmentSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CheckoutEquipmentDTO;

      const result = await EquipmentService.checkoutEquipment(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, result.message || "Equipment");
      }

      if (result.error === "NOT_AVAILABLE") {
        return sendBadRequest(
          reply,
          "NOT_AVAILABLE",
          result.message || "Equipment is not available",
        );
      }

      request.log.info(
        { tenantId, userId, equipmentId: id, assignmentId: result.data?.id },
        "Equipment asset checked out successfully",
      );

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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Equipment"],
        summary: "Check in equipment",
        params: idParamSchema,
        body: checkinEquipmentSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CheckinEquipmentDTO;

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

      request.log.info(
        { tenantId, userId, equipmentId: id, assignmentId: result.data?.id },
        "Equipment asset checked in successfully",
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/history",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Equipment"],
        summary: "Get equipment assignment history",
        params: idParamSchema,
        querystring: equipmentHistoryQuerySchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const query = request.query as EquipmentHistoryQueryDTO;

      const result = await EquipmentService.getEquipmentHistory(
        id,
        tenantId,
        query,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.post(
    "/maintenance",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Equipment"],
        summary: "Schedule maintenance for equipment",
        body: createMaintenanceSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateMaintenanceDTO;

      const result = await EquipmentService.scheduleMaintenance({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      request.log.info(
        {
          tenantId,
          userId,
          equipmentId: body.equipmentId,
          maintenanceId: result.data?.id,
        },
        "Equipment maintenance scheduled successfully",
      );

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
      schema: {
        tags: ["Equipment"],
        summary: "Update equipment maintenance record",
        params: idParamSchema,
        body: updateMaintenanceSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as UpdateMaintenanceDTO;

      const result = await EquipmentService.updateMaintenanceRecord(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Maintenance record");
      }

      request.log.info(
        { tenantId, userId, maintenanceId: id },
        "Equipment maintenance record updated successfully",
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/due-maintenance",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Equipment"],
        summary: "Get upcoming or overdue equipment maintenance",
        querystring: dueMaintenanceQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as DueMaintenanceQueryDTO;
      const days = query.days ?? 30;

      const result = await EquipmentService.getDueMaintenance(tenantId, days);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/analytics",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Equipment"],
        summary: "Get equipment fleet analytics summary",
        querystring: equipmentAnalyticsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as EquipmentAnalyticsQueryDTO;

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
