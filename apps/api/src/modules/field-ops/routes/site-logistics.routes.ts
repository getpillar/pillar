import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import {
  Role,
  CreateSiteLogisticsPlanSchema,
  UpdateSiteLogisticsPlanSchema,
} from "@pillar/shared";
import * as SiteLogisticsService from "@/modules/field-ops/services/site-logistics.service.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

const siteLogisticsTags = ["Field Operations", "Site Logistics"];

export const siteLogisticsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: siteLogisticsTags,
        summary: "Get Site Logistics Plans for a Project",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SiteLogisticsService.getSiteLogisticsPlans(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: siteLogisticsTags,
        summary: "Get Site Logistics Plan by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SiteLogisticsService.getSiteLogisticsPlanById(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Site logistics plan");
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
      ],
      schema: {
        tags: siteLogisticsTags,
        summary: "Create a Site Logistics Plan",
        body: CreateSiteLogisticsPlanSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const body = CreateSiteLogisticsPlanSchema.parse(request.body);

      const result = await SiteLogisticsService.createSiteLogisticsPlan({
        ...body,
        tenantId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: siteLogisticsTags,
        summary: "Update a Site Logistics Plan",
        params: idParamSchema,
        body: UpdateSiteLogisticsPlanSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = UpdateSiteLogisticsPlanSchema.parse(request.body);

      const result = await SiteLogisticsService.updateSiteLogisticsPlan(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Site logistics plan");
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
      schema: {
        tags: siteLogisticsTags,
        summary: "Delete a Site Logistics Plan",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SiteLogisticsService.deleteSiteLogisticsPlan(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Site logistics plan");
      }

      return sendNoContent(reply);
    },
  );
};
