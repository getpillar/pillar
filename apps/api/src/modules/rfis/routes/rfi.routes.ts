import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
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

const RFI_PRIORITY = ["low", "normal", "high", "urgent"] as const;
const BALL_IN_COURT = [
  "contractor",
  "architect",
  "engineer",
  "owner",
  "consultant",
] as const;

const createRFISchema = z.object({
  projectId: z.string().uuid(),
  subject: z.string().min(1).max(255),
  question: z.string().min(1),
  suggestedAnswer: z.string().optional(),
  drawingRef: z.string().max(255).optional(),
  specSection: z.string().max(100).optional(),
  location: z.string().max(255).optional(),
  priority: z.enum(RFI_PRIORITY).optional(),
  assignedToId: z.string().uuid().optional(),
  ballInCourt: z.enum(BALL_IN_COURT).optional(),
  dateRequired: z.string().refine((s) => !isNaN(Date.parse(s)), {
    message: "dateRequired must be a valid ISO date string",
  }),
  costImpact: z.boolean().optional(),
  scheduleImpact: z.boolean().optional(),
  costAmount: z.number().optional(),
  scheduleDays: z.number().int().optional(),
  impactNotes: z.string().optional(),
  distributionUserIds: z.array(z.string().uuid()).optional(),
});

const updateRFISchema = createRFISchema.partial().omit({ projectId: true });

const respondToRFISchema = z.object({
  response: z.string().min(1),
  isOfficial: z.boolean().optional(),
});

const closeRFISchema = z.object({
  officialAnswer: z.string().optional(),
});

export const rfiRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.register(rfiRoutingRoutes);

  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = request.query as Record<string, string>;

      const result = await RFIService.getRFIs({
        projectId,
        tenantId,
        ...query,
      });

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = z
        .object({
          responsePage: z.coerce.number().int().min(1).optional(),
          responseLimit: z.coerce.number().int().min(1).max(100).optional(),
        })
        .parse(request.query || {});

      const result = await RFIService.getRFIById(id, tenantId, query);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/responses",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = z
        .object({
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .parse(request.query || {});

      const result = await RFIService.getRFIResponses(id, tenantId, query);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "RFI");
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
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createRFISchema.parse(request.body);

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

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = updateRFISchema.parse(request.body);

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

  fastify.post(
    "/:id/submit",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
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

  fastify.post(
    "/:id/respond",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = respondToRFISchema.parse(request.body);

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

  fastify.post(
    "/:id/close",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = closeRFISchema.parse(request.body);

      const result = await RFIService.closeRFI(
        id,
        tenantId,
        userId,
        body.officialAnswer,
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

  fastify.post(
    "/:id/void",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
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

  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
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

  fastify.get(
    "/overdue",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await RFIService.getOverdueRFIs(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/ball-in-court/:party",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { party } = request.params as { party: string };
      const tenantId = requireTenantId(request);

      if (!(BALL_IN_COURT as readonly string[]).includes(party)) {
        return sendBadRequest(
          reply,
          "INVALID_PARAM",
          `Invalid party: ${party}`,
        );
      }

      const result = await RFIService.getRFIsByBallInCourt(party, tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/stats",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await RFIService.getRFIStats(projectId, tenantId);

      return sendSuccess(reply, result.data || result);
    },
  );
};
