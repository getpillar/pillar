import { FastifyInstance } from "fastify";
import { Role } from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  getRoutingRules,
  createRoutingRule,
  deleteRoutingRule,
} from "@/modules/rfis/services/rfi-routing.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
} from "@/common/utils/response.util.js";

export default async function rfiRoutingRoutes(fastify: FastifyInstance) {
  // Get all routing rules for a project
  fastify.get(
    "/:projectId/rfis/routing-rules",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["rfis"],
        summary: "Get Spec Section Routing Rules",
        params: {
          type: "object",
          required: ["projectId"],
          properties: {
            projectId: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const rules = await getRoutingRules(projectId, tenantId);
      return sendSuccess(reply, rules.data);
    },
  );

  // Create or update a routing rule
  fastify.post(
    "/:projectId/rfis/routing-rules",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["rfis"],
        summary: "Create or Update Routing Rule",
        params: {
          type: "object",
          required: ["projectId"],
          properties: {
            projectId: { type: "string" },
          },
        },
        body: {
          type: "object",
          required: ["specSection", "assigneeId"],
          properties: {
            specSection: { type: "string" },
            assigneeId: { type: "string" },
            defaultBallInCourt: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const body = request.body as {
        specSection: string;
        assigneeId: string;
        defaultBallInCourt?: string;
      };
      const tenantId = requireTenantId(request);

      const rule = await createRoutingRule({
        tenantId,
        projectId,
        ...body,
      });

      if (rule.error) {
        return sendBadRequest(
          reply,
          "INTERNAL_SERVER_ERROR",
          "Internal Server Error",
        );
      }
      return sendCreated(reply, rule.data);
    },
  );

  // Delete a routing rule
  fastify.delete(
    "/:projectId/rfis/routing-rules/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["rfis"],
        summary: "Delete Routing Rule",
        params: {
          type: "object",
          required: ["projectId", "id"],
          properties: {
            projectId: { type: "string" },
            id: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await deleteRoutingRule(id, tenantId);
      if (result.error) {
        return sendNotFound(reply, "Routing Rule");
      }
      return sendSuccess(reply, result.data);
    },
  );
}
