import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as RevisionOverlayService from "../services/revision-overlay.service.js";

const documentIdParamSchema = z.object({
  documentId: z.string().uuid("Invalid document ID"),
});

const compareQuerySchema = z.object({
  versionA: z.coerce.number().int().min(1),
  versionB: z.coerce.number().int().min(1),
});

export const revisionOverlayRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/documents/:documentId/compare", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const { versionA, versionB } = compareQuerySchema.parse(request.query);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await RevisionOverlayService.getComparisonVersions(
      documentId,
      tenantId,
      versionA,
      versionB,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    if (result.error === "VERSIONS_NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "One or both versions not found",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/documents/:documentId/versions", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await RevisionOverlayService.getDocumentVersions(
      documentId,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
