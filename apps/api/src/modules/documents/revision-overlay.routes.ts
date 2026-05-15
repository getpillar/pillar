import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

const documentIdParamSchema = z.object({
  documentId: z.string().uuid("Invalid document ID"),
});

const compareQuerySchema = z.object({
  versionA: z.coerce.number().int().min(1),
  versionB: z.coerce.number().int().min(1),
});

export const revisionOverlayRoutes: FastifyPluginAsync = async (fastify) => {
  // Get version pair metadata for comparison
  fastify.get("/documents/:documentId/compare", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const { versionA, versionB } = compareQuerySchema.parse(request.query);
    const tenantId = request.tenantId;

    // Verify document belongs to tenant
    const doc = await fastify.prisma.document.findFirst({
      where: { id: documentId, tenantId },
      select: { id: true, name: true },
    });

    if (!doc) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    // Fetch both versions in parallel
    const [verA, verB] = await Promise.all([
      fastify.prisma.documentVersion.findUnique({
        where: {
          documentId_versionNumber: { documentId, versionNumber: versionA },
        },
        include: {
          uploader: { select: { id: true, name: true } },
        },
      }),
      fastify.prisma.documentVersion.findUnique({
        where: {
          documentId_versionNumber: { documentId, versionNumber: versionB },
        },
        include: {
          uploader: { select: { id: true, name: true } },
        },
      }),
    ]);

    if (!verA || !verB) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "One or both versions not found",
        },
      });
    }

    return reply.send({
      success: true,
      data: {
        documentId,
        documentName: doc.name,
        versionA: {
          ...verA,
          sizeBytes: verA.sizeBytes ? Number(verA.sizeBytes) : null,
        },
        versionB: {
          ...verB,
          sizeBytes: verB.sizeBytes ? Number(verB.sizeBytes) : null,
        },
      },
    });
  });

  // List all versions for version selector
  fastify.get("/documents/:documentId/versions", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const doc = await fastify.prisma.document.findFirst({
      where: { id: documentId, tenantId },
    });

    if (!doc) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    const versions = await fastify.prisma.documentVersion.findMany({
      where: { documentId, tenantId },
      orderBy: { versionNumber: "desc" },
      select: {
        id: true,
        versionNumber: true,
        fileName: true,
        changeNotes: true,
        createdAt: true,
        uploader: { select: { id: true, name: true } },
      },
    });

    return reply.send({ success: true, data: versions });
  });
};
