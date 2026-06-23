import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as PunchListService from "../services/punch-list.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const createPunchListSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1).max(255),
  description: z.string().optional(),
  category: z
    .enum([
      "general",
      "electrical",
      "plumbing",
      "hvac",
      "structural",
      "finish",
      "landscape",
      "other",
    ])
    .optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  location: z.string().max(255).optional(),
  floor: z.string().max(50).optional(),
  room: z.string().max(100).optional(),
  drawingRef: z.string().max(255).optional(),
  assignedToId: z.string().uuid().optional(),
  dueDate: z
    .string()
    .optional()
    .refine((v) => v === undefined || !Number.isNaN(Date.parse(v)), {
      message: "Invalid date string",
    }),
  notes: z.string().optional(),
  photoUrls: z.array(z.string().url()).optional(),
});

const updatePunchListSchema = createPunchListSchema
  .partial()
  .omit({ projectId: true })
  .extend({
    status: z
      .enum(["open", "in_progress", "resolved", "verified", "wont_fix"])
      .optional(),
  });

const resolveSchema = z.object({
  resolution: z.string().min(1),
});

const getPunchListQuerySchema = z.object({
  status: z
    .enum(["open", "in_progress", "resolved", "verified", "wont_fix"])
    .optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
});

export const punchListRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const queryResult = getPunchListQuerySchema.safeParse(request.query);
    if (!queryResult.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query parameters",
        },
      });
    }

    const result = await PunchListService.getPunchListItems(
      projectId,
      tenantId,
      queryResult.data,
    );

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

    const result = await PunchListService.getPunchListItemById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Punch list item not found" },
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
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createPunchListSchema.parse(request.body);

    const result = await PunchListService.createPunchListItem({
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
    const body = updatePunchListSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PunchListService.updatePunchListItem(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Punch list item not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/resolve", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = resolveSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PunchListService.resolvePunchListItem(
      id,
      tenantId,
      body.resolution,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Item not found or not in a resolvable status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/verify", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await PunchListService.verifyPunchListItem(
      id,
      tenantId,
      userId,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Item not found or not in resolved status",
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
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PunchListService.deletePunchListItem(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Punch list item not found" },
      });
    }

    return reply.status(204).send();
  });
};
