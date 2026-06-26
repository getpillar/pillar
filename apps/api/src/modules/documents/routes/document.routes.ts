import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as DocumentService from "../services/document.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const createDocumentSchema = z.object({
  projectId: z.string().uuid(),
  folderId: z.string().uuid().optional().nullable(),
  name: z.string().min(1),
  type: z.enum(["folder", "file", "blueprint", "contract", "invoice", "other"]),
  mimeType: z.string().optional().nullable(),
  sizeBytes: z.number().int().optional().nullable(),
  storagePath: z.string().optional().nullable(),
  version: z.number().int().default(1),
  tags: z.array(z.string()).default([]),
});

const updateDocumentSchema = z.object({
  name: z.string().min(1).optional(),
  folderId: z.string().uuid().optional().nullable(),
  tags: z.array(z.string()).optional(),
  version: z.number().int().optional(),
});

export const documentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { folderId } = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const cacheKey = fastify.cache.generateListCacheKey("documents", tenantId, { projectId, folderId });
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, data: cached });
    }

    const result = await DocumentService.getDocuments({
      projectId,
      tenantId,
      folderId,
    });

    await fastify.cache.set(cacheKey, result.data, 60);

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

    const result = await DocumentService.getDocumentById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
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

    const body = createDocumentSchema.parse(request.body);

    const result = await DocumentService.createDocument({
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

    if (result.error === "INVALID_FOLDER") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_FOLDER",
          message: "Parent folder is invalid",
        },
      });
    }

    await fastify.cache.invalidateByPattern(`documents:${tenantId}:list:*`);

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateDocumentSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await DocumentService.updateDocument(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    await fastify.cache.invalidateByPattern(`documents:${tenantId}:list:*`);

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

    const result = await DocumentService.deleteDocument(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    await fastify.cache.invalidateByPattern(`documents:${tenantId}:list:*`);

    return reply.status(204).send();
  });
};
