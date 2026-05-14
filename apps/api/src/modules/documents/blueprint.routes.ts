import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  createBlueprintPinSchema,
  updateBlueprintPinSchema,
} from "@buildtrack/shared";

const projectIdParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
});

const documentVersionIdParamSchema = z.object({
  documentVersionId: z.string().uuid("Invalid document version ID"),
});

const pinIdParamSchema = z.object({
  id: z.string().uuid("Invalid pin ID"),
});

export const blueprintRoutes: FastifyPluginAsync = async (fastify) => {
  // Get all approved blueprints for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const approvedVersions = await fastify.prisma.documentVersion.findMany({
      where: {
        tenantId,
        document: {
          projectId,
          approvals: {
            some: {
              status: "approved",
              stampLabel: {
                contains: "Approved",
                mode: "insensitive",
              },
            },
          },
        },
      },
      include: {
        document: {
          select: {
            name: true,
            project: { select: { name: true } },
            approvals: {
              where: {
                status: "approved",
                stampLabel: {
                  contains: "Approved",
                  mode: "insensitive",
                },
              },
              orderBy: {
                reviewedAt: "desc",
              },
              take: 1,
            },
          },
        },
      },
      orderBy: {
        versionNumber: "desc",
      },
    });

    const formatted = approvedVersions.map((v) => ({
      id: v.id,
      documentId: v.documentId,
      documentVersionId: v.id,
      versionNumber: v.versionNumber,
      fileName: v.fileName,
      storagePath: v.storagePath,
      mimeType: v.mimeType,
      sizeBytes: v.sizeBytes ? Number(v.sizeBytes) : null,
      stampLabel: v.document.approvals[0]?.stampLabel || null,
      projectId,
      projectName: v.document.project?.name || "",
      approvedAt: v.document.approvals[0]?.reviewedAt || null,
    }));

    return reply.send({ success: true, data: formatted });
  });

  // Get all pins for a document version
  fastify.get("/pins/:documentVersionId", async (request, reply) => {
    const { documentVersionId } = documentVersionIdParamSchema.parse(
      request.params,
    );
    const tenantId = request.tenantId;

    const pins = await fastify.prisma.blueprintPin.findMany({
      where: {
        tenantId,
        documentVersionId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return reply.send({ success: true, data: pins });
  });

  // Create a pin
  fastify.post("/pins", async (request, reply) => {
    const tenantId = request.tenantId!;
    const userId = request.userId!;
    const data = createBlueprintPinSchema.parse(request.body);

    const pin = await fastify.prisma.blueprintPin.create({
      data: {
        tenantId,
        createdBy: userId,
        ...data,
      },
    });

    return reply.status(201).send({ success: true, data: pin });
  });

  // Update a pin
  fastify.patch("/pins/:id", async (request, reply) => {
    const { id } = pinIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const data = updateBlueprintPinSchema.parse(request.body);

    const pin = await fastify.prisma.blueprintPin.update({
      where: { id, tenantId },
      data,
    });

    return reply.send({ success: true, data: pin });
  });

  // Delete a pin
  fastify.delete("/pins/:id", async (request, reply) => {
    const { id } = pinIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    await fastify.prisma.blueprintPin.delete({
      where: { id, tenantId },
    });

    return reply.send({ success: true });
  });
};
