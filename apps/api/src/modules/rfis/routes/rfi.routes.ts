import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import * as RFIService from "../services/rfi.service.js";
import rfiRoutingRoutes from "./rfi-routing.routes.js";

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

  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const query = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await RFIService.getRFIs({
      projectId,
      tenantId,
      ...query,
    });

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await RFIService.getRFIById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "RFI not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "NO_CONTEXT",
          message: "Tenant and user context required",
        },
      });
    }

    const body = createRFISchema.parse(request.body);

    const result = await RFIService.createRFI({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;
    const body = updateRFISchema.parse(request.body);

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await RFIService.updateRFI(id, tenantId, userId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "RFI not found" },
      });
    }

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Cannot edit RFI in current status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/submit", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await RFIService.submitRFI(id, tenantId, userId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "RFI not found" },
      });
    }

    if (result.error === "INVALID_TRANSITION") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_TRANSITION",
          message: `Cannot submit RFI from status: ${result.status}`,
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/respond", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;
    const body = respondToRFISchema.parse(request.body);

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await RFIService.respondToRFI(id, tenantId, userId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "RFI not found" },
      });
    }

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Cannot respond to RFI in current status",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/close", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;
    const body = closeRFISchema.parse(request.body);

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await RFIService.closeRFI(
      id,
      tenantId,
      userId,
      body.officialAnswer,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "RFI not found" },
      });
    }

    if (result.error === "INVALID_TRANSITION") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_TRANSITION",
          message: `Cannot close RFI from status: ${result.status}`,
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/void", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await RFIService.voidRFI(id, tenantId, userId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "RFI not found" },
      });
    }

    if (result.error === "INVALID_TRANSITION") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_TRANSITION",
          message: `Cannot void RFI from status: ${result.status}`,
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await RFIService.deleteRFI(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "RFI not found" },
      });
    }

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Only draft RFIs can be deleted. Use void instead.",
        },
      });
    }

    return reply.status(204).send();
  });

  fastify.get("/overdue", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await RFIService.getOverdueRFIs(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/ball-in-court/:party", async (request, reply) => {
    const { party } = request.params as { party: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    if (!(BALL_IN_COURT as readonly string[]).includes(party)) {
      return reply.status(400).send({
        success: false,
        error: { code: "INVALID_PARAM", message: `Invalid party: ${party}` },
      });
    }

    const result = await RFIService.getRFIsByBallInCourt(party, tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId/stats", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await RFIService.getRFIStats(projectId, tenantId);

    return reply.send({ success: true, ...result });
  });
};
