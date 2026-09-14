import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  Role,
  CreateRetainageRecordSchema,
  RequestRetainageReleaseSchema,
  RetainageAgingQuerySchema,
} from "@pillar/shared";
import * as RetainageService from "@/modules/finance/services/retainage.service.js";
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
} from "@/common/utils/response.util.js";

export const retainageRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/aging",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = RetainageAgingQuerySchema.parse(request.query || {});

      const result = await RetainageService.getRetainageAgingReport(
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/project/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const query = (request.query as { page?: number; limit?: number }) || {};

      const result = await RetainageService.getProjectRetainageRecords(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/project/:projectId/summary",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const result = await RetainageService.getProjectRetainageSummary(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await RetainageService.getRetainageRecordById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Retainage record");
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
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = CreateRetainageRecordSchema.parse(request.body);

      const result = await RetainageService.createRetainageRecord({
        ...body,
        tenantId,
        userId,
      });

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/releases",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = RequestRetainageReleaseSchema.parse(request.body);

      const result = await RetainageService.requestRetainageRelease(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Retainage record");
      }

      if (
        result.error === "INSUFFICIENT_BALANCE" ||
        result.error === "BAD_REQUEST"
      ) {
        return sendBadRequest(
          reply,
          result.error,
          result.message || "Release amount exceeds balance held",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/releases/:releaseId/approve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { releaseId } = request.params as { releaseId: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const bodySchema = z.object({ bypassConditions: z.boolean().optional() });
      const body = bodySchema.safeParse(request.body).data || {};

      const result = await RetainageService.approveRetainageRelease(
        releaseId,
        tenantId,
        userId,
        body.bypassConditions,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Release");
      }

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(reply, "BAD_REQUEST", "Release is not pending");
      }

      if (result.error === "UNMET_CONDITIONS") {
        return sendBadRequest(
          reply,
          "UNMET_CONDITIONS",
          `Release has unmet mandatory conditions: ${result.unmetConditions?.join(", ")}`,
        );
      }

      if (result.error === "INSUFFICIENT_BALANCE") {
        return sendBadRequest(
          reply,
          "INSUFFICIENT_BALANCE",
          result.message || "Release amount exceeds available balance held",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/releases/:releaseId/mark-paid",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { releaseId } = request.params as { releaseId: string };
      const tenantId = requireTenantId(request);

      const schema = z.object({ checkNumber: z.string().optional() });
      const body = schema.parse(request.body);

      const result = await RetainageService.markRetainageReleasePaid(
        releaseId,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Release");
      }

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(
          reply,
          "BAD_REQUEST",
          "Release must be approved before marking as paid",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );
};
