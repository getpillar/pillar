import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as ProjectUpdatesService from "@/modules/projects/services/project-updates.service.js";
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

const createUpdateSchema = z.object({
  title: z.string().min(3),
  body: z.string().min(3),
  audience: z.enum(["internal", "client"]).optional(),
});

const listQuerySchema = z.object({
  audience: z.enum(["internal", "client"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const projectUpdateRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/updates",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const query = listQuerySchema.parse(request.query);

      const result = await ProjectUpdatesService.getProjectUpdates({
        projectId,
        tenantId,
        audience: query.audience,
        limit: query.limit,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/updates",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createUpdateSchema.parse(request.body);

      const result = await ProjectUpdatesService.createProjectUpdate({
        projectId,
        tenantId,
        userId,
        title: body.title,
        body: body.body,
        audience: body.audience,
      });

      if (result.error === "FORBIDDEN") {
        return sendBadRequest(reply, "FORBIDDEN", "Insufficient permissions");
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );
};
