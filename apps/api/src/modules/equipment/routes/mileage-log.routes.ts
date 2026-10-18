import type { FastifyInstance } from "fastify";
import {
  Role,
  createMileageLogSchema,
  updateMileageLogSchema,
} from "@pillar/shared";
import { z } from "zod";
import * as MileageLogService from "@/modules/equipment/services/mileage-log.service.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

export async function mileageLogRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/equipment/:equipmentId",
    {
      preHandler: [requireTenant],
      schema: {
        params: z.object({ equipmentId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          tripType: z.string().optional(),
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
        tripType?: string;
        page: number;
        limit: number;
      };
      const tenantId = requireTenantId(request);

      const result = await MileageLogService.getEquipmentMileageLogs(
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

      const result = await MileageLogService.getProjectMileageLogs(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/summary/yearly",
    {
      preHandler: [requireTenant],
      schema: {
        querystring: z.object({
          year: z.coerce
            .number()
            .int()
            .min(2020)
            .default(new Date().getFullYear()),
        }),
      },
    },
    async (request, reply) => {
      const { year } = request.query as { year: number };
      const tenantId = requireTenantId(request);

      const result = await MileageLogService.getYearlyMileageSummary(
        year,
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

      const result = await MileageLogService.getMileageLogById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Mileage log");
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
        summary: "Create mileage log entry",
        body: createMileageLogSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as z.infer<typeof createMileageLogSchema>;

      const result = await MileageLogService.createMileageLog({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Equipment");
      }

      if (result.error === "INVALID_MILEAGE") {
        return sendBadRequest(
          reply,
          "INVALID_MILEAGE",
          "odometerEnd must be greater than odometerStart",
        );
      }

      request.log.info(
        {
          tenantId,
          userId,
          equipmentId: body.equipmentId,
          mileageLogId: result.data?.id,
        },
        "Mileage log created successfully",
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
        summary: "Update mileage log entry",
        params: z.object({ id: z.string().uuid() }),
        body: updateMileageLogSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = request.body as z.infer<typeof updateMileageLogSchema>;

      const result = await MileageLogService.updateMileageLog(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Mileage log");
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

      const result = await MileageLogService.deleteMileageLog(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Mileage log");
      }

      return sendNoContent(reply);
    },
  );
}
