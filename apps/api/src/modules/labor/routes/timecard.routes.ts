import type { FastifyPluginAsync } from "fastify";
import {
  projectIdParamSchema,
  successResponseSchema,
  paginatedResponseSchema,
} from "@/common/schemas/common.schema.js";
import {
  entryIdParamSchema,
  weeklySummaryQuerySchema,
  projectTimecardsQuerySchema,
} from "@/modules/labor/schemas/labor.schema.js";
import { clockInSchema, clockOutSchema, Role } from "@pillar/shared";
import * as TimecardService from "@/modules/labor/services/timecard.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
} from "@/common/utils/response.util.js";

const timecardTags = ["Labor", "Timecards"];

export const timecardRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/clock-in",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: timecardTags,
        summary: "Clock in a worker with geolocation",
        body: clockInSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = clockInSchema.parse(request.body);

      const result = await TimecardService.clockIn({
        ...body,
        tenantId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(reply, "BAD_REQUEST", "Already clocked in");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/clock-out/:entryId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: timecardTags,
        summary: "Clock out a worker from an active entry",
        params: entryIdParamSchema,
        body: clockOutSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { entryId } = entryIdParamSchema.parse(request.params);
      const body = clockOutSchema.parse(request.body);
      const tenantId = requireTenantId(request);

      const result = await TimecardService.clockOut({
        ...body,
        entryId,
        tenantId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Entry");
      }

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(reply, "BAD_REQUEST", "Already clocked out");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: timecardTags,
        summary: "Get timecards for a project with pagination",
        params: projectIdParamSchema,
        querystring: projectTimecardsQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = projectTimecardsQuerySchema.parse(request.query ?? {});

      const result = await TimecardService.getProjectTimecards(
        projectId,
        tenantId,
        query,
      );

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.get(
    "/summary/weekly",
    {
      preHandler: [requireTenant],
      schema: {
        tags: timecardTags,
        summary: "Get weekly labor timecard summary",
        querystring: weeklySummaryQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = weeklySummaryQuerySchema.parse(request.query);

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await TimecardService.getWeeklySummary(tenantId, query)
        : await TimecardService.getWeeklySummary(tenantId, query, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );
};
