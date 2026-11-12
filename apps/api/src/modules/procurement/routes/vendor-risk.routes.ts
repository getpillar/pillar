import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import {
  paginationQuerySchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  createVendorLogBodySchema,
  vendorIdParamSchema,
  vendorLeaderboardQuerySchema,
  vendorRiskLogsQuerySchema,
} from "@/modules/procurement/schemas/procurement.schema.js";
import * as VendorRiskService from "@/modules/procurement/services/vendor-risk.service.js";
import {
  sendProcurementServiceError,
  setPaginationHeaders,
} from "@/modules/procurement/services/procurement.util.js";
import { requireProjectAccess, requireRoles } from "@/plugins/rbac.plugin.js";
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
} from "@/common/utils/response.util.js";

const vendorRiskTags = ["Procurement", "Vendor Risk"];

export const vendorRiskRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/leaderboard",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: vendorRiskTags,
        summary: "Get Vendor Risk Leaderboard",
        querystring: vendorLeaderboardQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = vendorLeaderboardQuerySchema.parse(request.query ?? {});

      const result = await VendorRiskService.getLeaderboard(tenantId, query);

      setPaginationHeaders(
        reply,
        "pagination" in result ? result.pagination : undefined,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/vendors/:vendorId/profile",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: vendorRiskTags,
        summary: "Get Vendor Risk Profile",
        params: vendorIdParamSchema,
      },
    },
    async (request, reply) => {
      const { vendorId } = vendorIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await VendorRiskService.getVendorProfile(
        vendorId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Vendor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/vendors/:vendorId/logs",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: vendorRiskTags,
        summary: "Get Vendor Performance Logs",
        params: vendorIdParamSchema,
        querystring: vendorRiskLogsQuerySchema,
      },
    },
    async (request, reply) => {
      const { vendorId } = vendorIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = vendorRiskLogsQuerySchema.parse(request.query ?? {});

      const result = await VendorRiskService.getVendorLogs(
        vendorId,
        tenantId,
        query,
      );

      if ("error" in result) {
        return sendNotFound(reply, "Vendor");
      }

      setPaginationHeaders(reply, result.meta);
      return reply.status(200).send({
        success: true as const,
        data: result.data,
        pagination: result.meta,
        meta: result.meta,
      });
    },
  );

  fastify.post(
    "/vendors/:vendorId/logs",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: vendorRiskTags,
        summary: "Create Vendor Performance Log",
        params: vendorIdParamSchema,
        body: createVendorLogBodySchema,
      },
    },
    async (request, reply) => {
      const { vendorId } = vendorIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createVendorLogBodySchema.parse(request.body);

      const result = await VendorRiskService.createVendorLog({
        ...body,
        vendorId,
        tenantId,
        userId,
      });

      if (!("data" in result)) {
        return sendProcurementServiceError(
          reply,
          result.error,
          "message" in result ? result.message : undefined,
          "Vendor",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/vendors/:vendorId/recalculate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: vendorRiskTags,
        summary: "Recalculate Vendor Risk Score",
        params: vendorIdParamSchema,
      },
    },
    async (request, reply) => {
      const { vendorId } = vendorIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await VendorRiskService.recalculateVendorScore(
        vendorId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Vendor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/concentration/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: vendorRiskTags,
        summary: "Get Project Vendor Concentration Risk",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = paginationQuerySchema.parse(request.query ?? {});

      const result = await VendorRiskService.getProjectConcentrationRisk(
        projectId,
        tenantId,
        query,
      );

      if (!("data" in result)) {
        return sendNotFound(reply, "Project");
      }

      setPaginationHeaders(
        reply,
        "pagination" in result ? result.pagination : undefined,
      );
      return sendSuccess(reply, result.data);
    },
  );
};
