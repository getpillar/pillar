import type { FastifyPluginAsync, RouteHandlerMethod } from "fastify";
import { z } from "zod";
import {
  Role,
  CalculatePerDiemSchema,
  CreatePerDiemRecordSchema,
} from "@pillar/shared";
import * as PerDiemService from "@/modules/finance/services/per-diem.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

export const zipCodeParamSchema = z.object({
  zipCode: z
    .string()
    .refine(
      (val) => /^\d{5}$/.test(val) || /^\d{5}-\d{4}$/.test(val),
      "Invalid ZIP code format",
    ),
});

export const perDiemRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/rates/:zipCode",
    {
      schema: {
        tags: ["Finance", "Per Diem"],
        summary: "Get GSA per diem rate by ZIP code",
        params: zipCodeParamSchema,
      },
      preHandler: [requireTenant],
    },
    async (request, reply) => {
      const { zipCode } = zipCodeParamSchema.parse(request.params);
      const result = await PerDiemService.getGsaRates(zipCode);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/calculate",
    {
      schema: {
        tags: ["Finance", "Per Diem"],
        summary: "Calculate per diem amounts",
        body: CalculatePerDiemSchema,
      },
      preHandler: [requireTenant],
    },
    async (request, reply) => {
      const data = CalculatePerDiemSchema.parse(request.body);

      const result = await PerDiemService.calculatePerDiem(data);

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(
          reply,
          "BAD_REQUEST",
          "End date must be after start date",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  const getProjectPerDiemHandler: RouteHandlerMethod = async (
    request,
    reply,
  ) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = requireTenantId(request);
    const query = request.query as
      | { page?: number; limit?: number }
      | undefined;

    const result = await PerDiemService.getProjectPerDiemRecords(
      projectId,
      tenantId,
      { page: query?.page, limit: query?.limit },
    );

    return sendSuccess(reply, result.data);
  };

  fastify.get(
    "/projects/:projectId",
    {
      schema: {
        tags: ["Finance", "Per Diem"],
        summary: "Get project per diem records",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema,
      },
      preHandler: [requireTenant],
    },
    getProjectPerDiemHandler,
  );

  fastify.get(
    "/project/:projectId",
    {
      schema: {
        tags: ["Finance", "Per Diem"],
        summary: "Get project per diem records (legacy alias)",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema,
      },
      preHandler: [requireTenant],
    },
    getProjectPerDiemHandler,
  );

  fastify.post(
    "/",
    {
      schema: {
        tags: ["Finance", "Per Diem"],
        summary: "Create per diem record",
        body: CreatePerDiemRecordSchema,
      },
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = CreatePerDiemRecordSchema.parse(request.body);

      const result = await PerDiemService.createPerDiemRecord({
        ...body,
        tenantId,
        userId,
      });

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/submit",
    {
      schema: {
        tags: ["Finance", "Per Diem"],
        summary: "Submit per diem record for approval",
        params: idParamSchema,
      },
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await PerDiemService.submitPerDiemRecord(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Per diem record");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/approve",
    {
      schema: {
        tags: ["Finance", "Per Diem"],
        summary: "Approve per diem record",
        params: idParamSchema,
      },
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

      const result = await PerDiemService.approvePerDiemRecord(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Per diem record");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    {
      schema: {
        tags: ["Finance", "Per Diem"],
        summary: "Delete per diem record",
        params: idParamSchema,
      },
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await PerDiemService.deletePerDiemRecord(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Per diem record");
      }

      return sendNoContent(reply);
    },
  );
};
