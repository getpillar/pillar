import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import {
  Role,
  CreateRoutingRuleSchema,
  RoutingRuleParamSchema,
} from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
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

const routingTags = ["RFIs", "Routing Rules"];

export default async function rfiRoutingRoutes(fastify: FastifyInstance) {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // Reusable handler for GET routing rules
  const handleGetRoutingRules = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);

    const rules = await getRoutingRules(projectId, tenantId);
    return sendSuccess(reply, rules.data);
  };

  // Reusable handler for POST routing rules
  const handleCreateRoutingRule = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const body = CreateRoutingRuleSchema.parse(request.body);
    const tenantId = requireTenantId(request);

    const rule = await createRoutingRule({
      tenantId,
      projectId,
      ...body,
    });

    if (rule.error === "NOT_FOUND") {
      return sendNotFound(reply, "Project");
    }
    if (rule.error === "INVALID_ASSIGNEE") {
      return sendBadRequest(
        reply,
        "INVALID_ASSIGNEE",
        "Assignee does not belong to this tenant",
      );
    }
    if (rule.error) {
      return sendBadRequest(
        reply,
        "INTERNAL_SERVER_ERROR",
        "Internal Server Error",
      );
    }
    return sendCreated(reply, rule.data);
  };

  // Reusable handler for DELETE routing rules
  const handleDeleteRoutingRule = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const { id } = RoutingRuleParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);

    const result = await deleteRoutingRule(id, tenantId);
    if (result.error) {
      return sendNotFound(reply, "Routing Rule");
    }
    return sendSuccess(reply, result.data);
  };

  // Standard REST endpoints: /projects/:projectId/routing-rules
  fastify.get(
    "/projects/:projectId/routing-rules",
    {
      schema: {
        tags: routingTags,
        summary: "Get Spec Section Routing Rules",
        description:
          "Retrieve all specification section auto-routing rules for a specific project.",
        params: projectIdParamSchema,
      },
    },
    handleGetRoutingRules,
  );

  fastify.post(
    "/projects/:projectId/routing-rules",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: routingTags,
        summary: "Create or Update Routing Rule",
        description:
          "Create or update specification section auto-routing rule for an RFI assignee.",
        params: projectIdParamSchema,
        body: CreateRoutingRuleSchema,
      },
    },
    handleCreateRoutingRule,
  );

  fastify.delete(
    "/projects/:projectId/routing-rules/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: routingTags,
        summary: "Delete Routing Rule",
        description:
          "Delete an existing specification section routing rule by ID.",
        params: RoutingRuleParamSchema,
      },
    },
    handleDeleteRoutingRule,
  );

  // Backward compatibility alias endpoints for web clients: /:projectId/rfis/routing-rules
  fastify.get(
    "/:projectId/rfis/routing-rules",
    {
      schema: {
        tags: routingTags,
        summary: "Get Spec Section Routing Rules (Legacy Path)",
        params: projectIdParamSchema,
      },
    },
    handleGetRoutingRules,
  );

  fastify.post(
    "/:projectId/rfis/routing-rules",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: routingTags,
        summary: "Create or Update Routing Rule (Legacy Path)",
        params: projectIdParamSchema,
        body: CreateRoutingRuleSchema,
      },
    },
    handleCreateRoutingRule,
  );

  fastify.delete(
    "/:projectId/rfis/routing-rules/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: routingTags,
        summary: "Delete Routing Rule (Legacy Path)",
        params: RoutingRuleParamSchema,
      },
    },
    handleDeleteRoutingRule,
  );
}
