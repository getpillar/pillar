import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as PhotoService from "../services/photo.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const uploadPhotoSchema = z.object({
  projectId: z.string().uuid(),
  reportId: z.string().uuid().optional(),
  url: z.string().url(),
  thumbnailUrl: z.string().url().optional(),
  caption: z.string().optional(),
  category: z
    .enum([
      "progress",
      "issue",
      "safety",
      "completion",
      "before",
      "after",
      "general",
    ])
    .optional(),
  location: z.string().optional(),
  takenAt: z.string().optional(),
});

const updatePhotoSchema = z.object({
  caption: z.string().optional(),
  category: z.string().optional(),
  location: z.string().optional(),
  annotations: z
    .array(
      z
        .object({
          id: z.string().optional(),
          type: z
            .enum(["text", "circle", "arrow", "rectangle", "path"])
            .optional(),
          x: z.number().optional(),
          y: z.number().optional(),
          width: z.number().optional(),
          height: z.number().optional(),
          text: z.string().optional(),
          color: z.string().optional(),
        })
        .catchall(z.any()),
    )
    .optional(),
});

export const photoRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const {
      category,
      startDate,
      endDate,
      page = "1",
      limit = "50",
    } = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PhotoService.getPhotos({
      projectId,
      tenantId,
      category,
      startDate,
      endDate,
      page,
      limit,
    });

    return reply.send({ success: true, ...result });
  });

  fastify.get("/projects/:projectId/by-date", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PhotoService.getPhotosByDate(projectId, tenantId);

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

    const result = await PhotoService.getPhotoById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Photo not found" },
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

    const body = uploadPhotoSchema.parse(request.body);

    const result = await PhotoService.uploadPhoto({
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

  fastify.post("/bulk", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const { projectId, photos } = request.body as {
      projectId: string;
      photos: Array<{ url: string; caption?: string; category?: string }>;
    };

    const result = await PhotoService.bulkUploadPhotos({
      tenantId,
      userId,
      projectId,
      photos,
    });

    if (result.error === "INVALID_INPUT") {
      return reply.status(400).send({
        success: false,
        error: { code: "INVALID_INPUT", message: "Photos array required" },
      });
    }

    if (result.error === "TOO_MANY") {
      return reply.status(400).send({
        success: false,
        error: { code: "TOO_MANY", message: "Maximum 50 photos per request" },
      });
    }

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
    const body = updatePhotoSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PhotoService.updatePhoto(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Photo not found" },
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

    const result = await PhotoService.deletePhoto(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Photo not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.get("/projects/:projectId/stats", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PhotoService.getPhotoStats(projectId, tenantId);

    return reply.send({ success: true, data: result.data });
  });
};
