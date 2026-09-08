import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as ClientPortalService from "@/modules/portals/services/client-portal.service.js";
import { Role } from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import { sendSuccess, sendNotFound } from "@/common/utils/response.util.js";

const tokenParamSchema = z.object({
  token: z.string().min(1, "Token is required"),
});

export const clientPortalRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/projects/:projectId/enable",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ClientPortalService.enableClientAccess(
        projectId,
        tenantId!,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/disable",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      await ClientPortalService.disableClientAccess(projectId, tenantId!);

      return sendSuccess(reply, { message: "Client access disabled" });
    },
  );

  fastify.post(
    "/projects/:projectId/regenerate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ClientPortalService.regenerateAccessToken(
        projectId,
        tenantId!,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project or client access is not enabled");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get("/view/:token", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);

    const result = await ClientPortalService.getProjectOverview(token);

    if (result.error === "INVALID_TOKEN") {
      return sendNotFound(reply, "Access link");
    }

    return sendSuccess(reply, result.data);
  });

  fastify.get("/view/:token/progress", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);

    const result = await ClientPortalService.getProjectProgress(token);

    if (result.error === "INVALID_TOKEN") {
      return sendNotFound(reply, "Access link");
    }

    return sendSuccess(reply, result.data);
  });

  fastify.get("/view/:token/photos", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);
    const { category, limit: rawLimit = "20" } = request.query as Record<
      string,
      string
    >;

    const parsedLimit = parseInt(rawLimit, 10);

    const result = await ClientPortalService.getProjectPhotos(
      token,
      category,
      parsedLimit,
    );

    if (result.error === "INVALID_TOKEN") {
      return sendNotFound(reply, "Access link");
    }

    return sendSuccess(reply, result.data);
  });

  fastify.get("/view/:token/timeline", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);

    const result = await ClientPortalService.getProjectTimeline(token);

    if (result.error === "INVALID_TOKEN") {
      return sendNotFound(reply, "Access link");
    }

    return sendSuccess(reply, result.data);
  });

  fastify.get("/view/:token/updates", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);
    const { limit = "20" } = request.query as Record<string, string>;

    const result = await ClientPortalService.getProjectUpdates(
      token,
      parseInt(limit, 10),
    );

    if (result.error === "INVALID_TOKEN") {
      return sendNotFound(reply, "Access link");
    }

    return sendSuccess(reply, result.data);
  });

  fastify.get("/view/:token/budget", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);

    const result = await ClientPortalService.getProjectBudget(token);

    if (result.error === "INVALID_TOKEN") {
      return sendNotFound(reply, "Access link");
    }

    return sendSuccess(reply, result.data);
  });
};
