import type { FastifyPluginAsync } from "fastify";
import {
  Role,
  CreateRfiSchema,
  UpdateRfiSchema,
  RespondToRfiSchema,
  CloseRfiSchema,
  RfiQuerySchema,
  RfiDetailQuerySchema,
  RfiResponseQuerySchema,
  BallInCourtParamSchema,
} from "@pillar/shared";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import * as RFIService from "@/modules/rfis/services/rfi.service.js";
import rfiRoutingRoutes from "@/modules/rfis/routes/rfi-routing.routes.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

const rfiTags = ["RFIs"];

export const rfiRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // Register routing rules sub-routes
  await fastify.register(rfiRoutingRoutes);

  // ==========================================
  // 1. Project-Scoped & Aggregate Routes
  // ==========================================

  // List RFIs for a project with filters & pagination
  fastify.get(
    "/projects/:projectId",
    {
      schema: {
        tags: rfiTags,
        summary: "List RFIs for a Project",
        description:
          "Retrieve RFIs for a project with optional filtering by status, priority, ballInCourt, assignedToId, search, and pagination.",
        params: projectIdParamSchema,
        querystring: RfiQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = RfiQuerySchema.parse(request.query || {});

      const result = await RFIService.getRFIs({
        projectId,
        tenantId,
        ...query,
      });

      return sendSuccess(reply, result.data);
    },
  );

  // Project RFI analytics/statistics
  fastify.get(
    "/projects/:projectId/stats",
    {
      schema: {
        tags: rfiTags,
        summary: "Get Project RFI Statistics",
        description:
          "Retrieve aggregate RFI metrics for a project including status breakdown, priority breakdown, and average response times.",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await RFIService.getRFIStats(projectId, tenantId);

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data || result);
    },
  );

  // Overdue RFIs across tenant (STATIC ROUTE - must precede /:id)
  fastify.get(
    "/overdue",
    {
      schema: {
        tags: rfiTags,
        summary: "List Overdue RFIs",
        description:
          "Retrieve all open and under-review RFIs past their required response date.",
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await RFIService.getOverdueRFIs(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  // RFIs filtered by ball-in-court party (STATIC PREFIX - must precede /:id)
  fastify.get(
    "/ball-in-court/:party",
    {
      schema: {
        tags: rfiTags,
        summary: "List RFIs by Ball-in-Court",
        description:
          "Retrieve active RFIs currently awaiting action by a specific party role.",
        params: BallInCourtParamSchema,
      },
    },
    async (request, reply) => {
      const { party } = BallInCourtParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await RFIService.getRFIsByBallInCourt(party, tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  // Create RFI
  fastify.post(
    "/",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: rfiTags,
        summary: "Create an RFI",
        description:
          "Create a new Request for Information with auto-numbering, auto-routing rules, and distribution notifications.",
        body: CreateRfiSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = CreateRfiSchema.parse(request.body);

      const result = await RFIService.createRFI({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  // ==========================================
  // 2. Individual RFI Lifecycle Operations
  // ==========================================

  // Get RFI by ID (WILDCARD ROUTE - placed after static endpoints)
  fastify.get(
    "/:id",
    {
      schema: {
        tags: rfiTags,
        summary: "Get RFI Details",
        description:
          "Retrieve full RFI details including creator, assigned reviewer, responses, attachments, and distributions.",
        params: idParamSchema,
        querystring: RfiDetailQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = RfiDetailQuerySchema.parse(request.query || {});

      const result = await RFIService.getRFIById(id, tenantId, query);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Get paginated RFI responses
  fastify.get(
    "/:id/responses",
    {
      schema: {
        tags: rfiTags,
        summary: "Get RFI Responses",
        description:
          "Retrieve paginated conversation responses and clarifications for an RFI.",
        params: idParamSchema,
        querystring: RfiResponseQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = RfiResponseQuerySchema.parse(request.query || {});

      const result = await RFIService.getRFIResponses(id, tenantId, query);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Update RFI
  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: rfiTags,
        summary: "Update RFI",
        description:
          "Modify an RFI's fields or distribution list. Allowed only in draft or open states.",
        params: idParamSchema,
        body: UpdateRfiSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = UpdateRfiSchema.parse(request.body);

      const result = await RFIService.updateRFI(id, tenantId, userId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Cannot edit RFI in current status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Submit RFI (draft -> open)
  fastify.post(
    "/:id/submit",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: rfiTags,
        summary: "Submit RFI",
        description:
          "Transition an RFI from draft to open and transfer ball-in-court to the designated reviewer.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await RFIService.submitRFI(id, tenantId, userId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      if (result.error === "INVALID_TRANSITION") {
        return sendBadRequest(
          reply,
          "INVALID_TRANSITION",
          `Cannot submit RFI from status: ${result.status}`,
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Respond to RFI
  fastify.post(
    "/:id/respond",
    {
      preHandler: [
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: rfiTags,
        summary: "Respond to RFI",
        description:
          "Post an official response or collaborative comment on an open RFI.",
        params: idParamSchema,
        body: RespondToRfiSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = RespondToRfiSchema.parse(request.body);

      const result = await RFIService.respondToRFI(id, tenantId, userId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Cannot respond to RFI in current status",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  // Close RFI
  fastify.post(
    "/:id/close",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: rfiTags,
        summary: "Close RFI",
        description: "Mark an answered RFI as officially resolved and closed.",
        params: idParamSchema,
        body: CloseRfiSchema.optional(),
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body
        ? CloseRfiSchema.parse(request.body)
        : undefined;

      const result = await RFIService.closeRFI(
        id,
        tenantId,
        userId,
        body?.officialAnswer,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      if (result.error === "INVALID_TRANSITION") {
        return sendBadRequest(
          reply,
          "INVALID_TRANSITION",
          `Cannot close RFI from status: ${result.status}`,
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Void RFI
  fastify.post(
    "/:id/void",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: rfiTags,
        summary: "Void RFI",
        description: "Void an invalid, duplicate, or withdrawn RFI.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await RFIService.voidRFI(id, tenantId, userId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      if (result.error === "INVALID_TRANSITION") {
        return sendBadRequest(
          reply,
          "INVALID_TRANSITION",
          `Cannot void RFI from status: ${result.status}`,
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Delete RFI (drafts only)
  fastify.delete(
    "/:id",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: rfiTags,
        summary: "Delete Draft RFI",
        description:
          "Permanently soft-delete a draft RFI. Only tenant owners and admins may delete drafts.",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await RFIService.deleteRFI(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Only draft RFIs can be deleted. Use void instead.",
        );
      }

      return sendNoContent(reply);
    },
  );
};
