import type { FastifyInstance } from "fastify";
import { Role, createFuelLogSchema, updateFuelLogSchema } from "@pillar/shared";
import { z } from "zod";
import * as FuelLogService from "@/modules/equipment/services/fuel-log.service.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

export async function fuelLogRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/equipment/:equipmentId",
    {
      preHandler: [requireTenant],
      schema: {
        params: z.object({ equipmentId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          fuelType: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(20),
        }),
      },
    },
    async (request, reply) => {
      const { equipmentId } = request.params as { equipmentId: string };
      const query = request.query as {
        from?: string;
        to?: string;
        fuelType?: string;
        page: number;
        limit: number;
      };
      const tenantId = requireTenantId(request);

      const result = await FuelLogService.getEquipmentFuelLogs(
        equipmentId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        params: z.object({ projectId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const query = request.query as {
        from?: string;
        to?: string;
        page: number;
        limit: number;
      };
      const tenantId = requireTenantId(request);

      const result = await FuelLogService.getProjectFuelLogs(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/summary/equipment/:equipmentId",
    {
      preHandler: [requireTenant],
      schema: { params: z.object({ equipmentId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { equipmentId } = request.params as { equipmentId: string };
      const tenantId = requireTenantId(request);

      const result = await FuelLogService.getEquipmentFuelSummary(
        equipmentId,
        tenantId,
      );

      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/summary/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: { params: z.object({ projectId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const result = await FuelLogService.getProjectFuelSummary(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: { params: z.object({ id: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await FuelLogService.getFuelLogById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Fuel log");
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Equipment"],
        summary: "Create fuel log entry",
        body: createFuelLogSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as z.infer<typeof createFuelLogSchema>;

      const result = await FuelLogService.createFuelLog({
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
          fuelLogId: result.data?.id,
        },
        "Fuel log created successfully",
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Equipment"],
        summary: "Update fuel log entry",
        params: z.object({ id: z.string().uuid() }),
        body: updateFuelLogSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = request.body as z.infer<typeof updateFuelLogSchema>;

      const result = await FuelLogService.updateFuelLog(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Fuel log");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    {
      schema: { params: z.object({ id: z.string().uuid() }) },
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await FuelLogService.deleteFuelLog(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Fuel log");
      }

      return sendNoContent(reply);
    },
  );
}
