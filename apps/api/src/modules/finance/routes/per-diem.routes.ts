import type { FastifyPluginAsync } from "fastify";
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
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

export const perDiemRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/rates/:zipCode",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { zipCode } = request.params as { zipCode: string };
      const result = await PerDiemService.getGsaRates(zipCode);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/calculate",
    { preHandler: [requireTenant] },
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

  fastify.get(
    "/project/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const query = request.query as
        | { page?: string; limit?: string }
        | undefined;
      const page = query?.page ? Number(query.page) : undefined;
      const limit = query?.limit ? Number(query.limit) : undefined;

      const result = await PerDiemService.getProjectPerDiemRecords(
        projectId,
        tenantId,
        { page, limit },
      );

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
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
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
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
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
    { preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await PerDiemService.deletePerDiemRecord(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Per diem record");
      }

      return sendNoContent(reply);
    },
  );
};
