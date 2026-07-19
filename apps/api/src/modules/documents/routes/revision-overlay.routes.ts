import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import * as RevisionOverlayService from "@/modules/documents/services/revision-overlay.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess, sendNotFound } from "@/common/utils/response.util.js";

const documentIdParamSchema = z.object({
  documentId: z.string().uuid("Invalid document ID"),
});

const compareQuerySchema = z.object({
  versionA: z.coerce.number().int().min(1),
  versionB: z.coerce.number().int().min(1),
});

export const revisionOverlayRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/documents/:documentId/compare",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { documentId } = documentIdParamSchema.parse(request.params);
      const { versionA, versionB } = compareQuerySchema.parse(request.query);
      const tenantId = requireTenantId(request);

      const result = await RevisionOverlayService.getComparisonVersions(
        documentId,
        tenantId,
        versionA,
        versionB,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      if (result.error === "VERSIONS_NOT_FOUND") {
        return sendNotFound(reply, "One or both versions");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/documents/:documentId/versions",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { documentId } = documentIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await RevisionOverlayService.getDocumentVersions(
        documentId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
