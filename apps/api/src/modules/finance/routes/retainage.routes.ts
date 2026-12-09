import type { FastifyPluginAsync, RouteHandlerMethod } from "fastify";
import { z } from "zod";
import {
  Role,
  CreateRetainageRecordSchema,
  RequestRetainageReleaseSchema,
  RetainageAgingQuerySchema,
  UpdateRetainageReleaseConditionsSchema,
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
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendForbidden,
} from "@/common/utils/response.util.js";

export const releaseIdParamSchema = z.object({
  releaseId: z.string().uuid("Invalid release ID"),
});

export const approveReleaseBodySchema = z
  .object({
    bypassConditions: z.boolean().optional(),
  })
  .nullish();

export const markReleasePaidBodySchema = z
  .object({
    checkNumber: z.string().optional(),
  })
  .nullish();

const retainageTags = ["Finance", "Retainage"];

export const retainageRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. Retainage Aging Report
  fastify.get(
    "/aging",
    {
      preHandler: [requireTenant],
      schema: {
        tags: retainageTags,
        summary: "Get Retainage Aging Report",
        querystring: RetainageAgingQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = RetainageAgingQuerySchema.parse(request.query || {});

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await RetainageService.getRetainageAgingReport(tenantId, query)
        : await RetainageService.getRetainageAgingReport(tenantId, query, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );

  // 2. Project Retainage Records (standard + legacy alias)
  const getProjectRetainageHandler: RouteHandlerMethod = async (
    request,
    reply,
  ) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);
    const query = request.query as
      | { page?: number; limit?: number }
      | undefined;

    const result = await RetainageService.getProjectRetainageRecords(
      projectId,
      tenantId,
      query,
    );

    return sendSuccess(reply, result.data);
  };

  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: retainageTags,
        summary: "Get Project Retainage Records",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema.optional(),
      },
    },
    getProjectRetainageHandler,
  );

  fastify.get(
    "/project/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: retainageTags,
        summary: "Get Project Retainage Records (legacy alias)",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema.optional(),
      },
    },
    getProjectRetainageHandler,
  );

  // 3. Project Retainage Summary (standard + legacy alias)
  const getProjectSummaryHandler: RouteHandlerMethod = async (
    request,
    reply,
  ) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);

    const result = await RetainageService.getProjectRetainageSummary(
      projectId,
      tenantId,
    );

    return sendSuccess(reply, result.data);
  };

  fastify.get(
    "/projects/:projectId/summary",
    {
      preHandler: [requireTenant],
      schema: {
        tags: retainageTags,
        summary: "Get Project Retainage Summary",
        params: projectIdParamSchema,
      },
    },
    getProjectSummaryHandler,
  );

  fastify.get(
    "/project/:projectId/summary",
    {
      preHandler: [requireTenant],
      schema: {
        tags: retainageTags,
        summary: "Get Project Retainage Summary (legacy alias)",
        params: projectIdParamSchema,
      },
    },
    getProjectSummaryHandler,
  );

  // 4. Retainage Record by ID
  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: retainageTags,
        summary: "Get Retainage Record by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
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

  // 5. Create Retainage Record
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
        tags: retainageTags,
        summary: "Create Retainage Record",
        body: CreateRetainageRecordSchema,
      },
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

  // 6. Request Retainage Release
  fastify.post(
    "/:id/releases",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: retainageTags,
        summary: "Request Retainage Release",
        params: idParamSchema,
        body: RequestRetainageReleaseSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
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

  // 7. Approve Retainage Release
  fastify.post(
    "/releases/:releaseId/approve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: retainageTags,
        summary: "Approve Retainage Release",
        params: releaseIdParamSchema,
        body: approveReleaseBodySchema,
      },
    },
    async (request, reply) => {
      const { releaseId } = releaseIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = approveReleaseBodySchema.safeParse(request.body).data || {};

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

      if (result.error === "SOD_VIOLATION") {
        return sendForbidden(
          reply,
          "SOD_VIOLATION",
          result.message ||
            "Segregation of duties violation: requester cannot approve their own retainage release.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 7b. Update Retainage Release Conditions
  fastify.patch(
    "/releases/:releaseId/conditions",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: retainageTags,
        summary: "Update Retainage Release Conditions",
        params: releaseIdParamSchema,
        body: UpdateRetainageReleaseConditionsSchema,
      },
    },
    async (request, reply) => {
      const { releaseId } = releaseIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateRetainageReleaseConditionsSchema.parse(request.body);

      const result = await RetainageService.updateRetainageReleaseConditions(
        releaseId,
        tenantId,
        body.conditions,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Release");
      }

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(
          reply,
          "BAD_REQUEST",
          result.message || "Release is not pending",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 8. Mark Retainage Release Paid
  fastify.post(
    "/releases/:releaseId/mark-paid",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: retainageTags,
        summary: "Mark Retainage Release as Paid",
        params: releaseIdParamSchema,
        body: markReleasePaidBodySchema,
      },
    },
    async (request, reply) => {
      const { releaseId } = releaseIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const body = markReleasePaidBodySchema.parse(request.body || {}) ?? {};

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
