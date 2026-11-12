import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import {
  createProjectUpdateSchema,
  projectUpdatesQuerySchema,
} from "@/modules/projects/schemas/project.schema.js";
import * as ProjectUpdatesService from "@/modules/projects/services/project-updates.service.js";
import { setPaginationHeaders } from "@/modules/projects/services/projects.util.js";
import {
  requireProjectAccess,
  requireRoles,
  verifyUserProjectAccess,
} from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendCreated,
  sendNotFound,
  sendForbidden,
} from "@/common/utils/response.util.js";

const projectUpdateTags = ["Projects", "Project Updates"];

export const projectUpdateRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/updates",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: projectUpdateTags,
        summary: "List Project Updates",
        params: projectIdParamSchema,
        querystring: projectUpdatesQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = projectUpdatesQuerySchema.parse(request.query ?? {});

      const result = await ProjectUpdatesService.getProjectUpdates({
        projectId,
        tenantId,
        audience: query.audience,
        page: query.page,
        limit: query.limit,
      });

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      setPaginationHeaders(reply, result.data.meta);
      return reply.status(200).send({
        success: true as const,
        data: result.data.items,
        pagination: result.data.meta,
        meta: result.data.meta,
      });
    },
  );

  fastify.post(
    "/projects/:projectId/updates",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        requireProjectAccess(),
      ],
      schema: {
        tags: projectUpdateTags,
        summary: "Create Project Update",
        params: projectIdParamSchema,
        body: createProjectUpdateSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createProjectUpdateSchema.parse(request.body);

      const hasAccess = await verifyUserProjectAccess(
        request,
        reply,
        projectId,
      );
      if (!hasAccess) {
        return;
      }

      const result = await ProjectUpdatesService.createProjectUpdate({
        projectId,
        tenantId,
        userId,
        title: body.title,
        body: body.body,
        audience: body.audience,
      });

      if (result.error === "FORBIDDEN") {
        return sendForbidden(reply, "FORBIDDEN", "Insufficient permissions");
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );
};
