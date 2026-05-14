import type { FastifyPluginAsync } from "fastify";

import { idParamSchema } from "../../common/schemas/common.schema.js";
import {
  createDocumentVersionSchema,
  createDocumentApprovalSchema,
  updateDocumentApprovalSchema,
} from "@buildtrack/shared";
import { z } from "zod";

const documentIdParamSchema = z.object({
  documentId: z.string().uuid("Invalid document ID"),
});

export const documentVersionRoutes: FastifyPluginAsync = async (fastify) => {
  // ─── VERSIONS ────────────────────────────────────────────────────────────

  // List all versions for a document
  fastify.get("/versions/documents/:documentId", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    // Verify document belongs to tenant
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
      include: {
        uploader: { select: { id: true, name: true, avatarUrl: true } },
      },
    });

    // Convert BigInt sizeBytes for JSON serialization
    const serialized = versions.map((v) => ({
      ...v,
      sizeBytes: v.sizeBytes ? Number(v.sizeBytes) : null,
    }));

    return reply.send({ success: true, data: serialized });
  });

  // Create a new version (check-in) — auto-increments versionNumber, unlocks the document
  fastify.post("/versions", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = createDocumentVersionSchema.parse(request.body);

    // Verify document belongs to tenant
    const doc = await fastify.prisma.document.findFirst({
      where: { id: body.documentId, tenantId },
    });

    if (!doc) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    // If locked by another user, reject
    if (doc.lockedById && doc.lockedById !== userId) {
      return reply.status(409).send({
        success: false,
        error: {
          code: "LOCKED",
          message: "Document is checked out by another user",
        },
      });
    }

    const nextVersion = doc.version + 1;

    // Transaction: create version + update document counter + unlock
    const [version] = await fastify.prisma.$transaction([
      fastify.prisma.documentVersion.create({
        data: {
          tenantId,
          documentId: body.documentId,
          versionNumber: nextVersion,
          fileName: body.fileName,
          storagePath: body.storagePath ?? null,
          mimeType: body.mimeType ?? null,
          sizeBytes: body.sizeBytes ?? null,
          changeNotes: body.changeNotes ?? null,
          annotations: body.annotations ?? [],
          uploadedBy: userId,
        },
        include: {
          uploader: { select: { id: true, name: true, avatarUrl: true } },
        },
      }),
      fastify.prisma.document.update({
        where: { id: body.documentId },
        data: {
          version: nextVersion,
          lockedById: null,
          lockedAt: null,
        },
      }),
    ]);

    const serialized = {
      ...version,
      sizeBytes: version.sizeBytes ? Number(version.sizeBytes) : null,
    };

    return reply.status(201).send({ success: true, data: serialized });
  });

  // Check-out (lock) a document for editing
  fastify.post("/versions/checkout/:documentId", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const doc = await fastify.prisma.document.findFirst({
      where: { id: documentId, tenantId },
      include: {
        lockedBy: { select: { id: true, name: true } },
      },
    });

    if (!doc) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    // Already locked by another user
    if (doc.lockedById && doc.lockedById !== userId) {
      return reply.status(409).send({
        success: false,
        error: {
          code: "LOCKED",
          message: `Document is already checked out by ${doc.lockedBy?.name ?? "another user"}`,
        },
      });
    }

    // Already locked by same user — idempotent
    if (doc.lockedById === userId) {
      return reply.send({
        success: true,
        data: { documentId, lockedById: userId, lockedAt: doc.lockedAt },
      });
    }

    const updated = await fastify.prisma.document.update({
      where: { id: documentId },
      data: { lockedById: userId, lockedAt: new Date() },
      select: { id: true, lockedById: true, lockedAt: true },
    });

    return reply.send({ success: true, data: updated });
  });

  // Check-in (unlock) without uploading a new version
  fastify.post("/versions/checkin/:documentId", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const doc = await fastify.prisma.document.findFirst({
      where: { id: documentId, tenantId },
    });

    if (!doc) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    // Only the person who locked it (or if unlocked) can check in
    if (doc.lockedById && doc.lockedById !== userId) {
      return reply.status(409).send({
        success: false,
        error: {
          code: "LOCKED",
          message: "Document is checked out by another user",
        },
      });
    }

    await fastify.prisma.document.update({
      where: { id: documentId },
      data: { lockedById: null, lockedAt: null },
    });

    return reply.send({ success: true, data: { documentId, lockedById: null, lockedAt: null } });
  });

  // Delete a specific version (admin)
  fastify.delete("/versions/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const version = await fastify.prisma.documentVersion.findFirst({
      where: { id, tenantId },
    });

    if (!version) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Version not found" },
      });
    }

    await fastify.prisma.documentVersion.delete({ where: { id } });
    return reply.status(204).send();
  });

  // ─── APPROVALS ───────────────────────────────────────────────────────────

  // List approvals for a document
  fastify.get("/approvals/documents/:documentId", async (request, reply) => {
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

    const approvals = await fastify.prisma.documentApproval.findMany({
      where: { documentId, tenantId },
      orderBy: { createdAt: "desc" },
      include: {
        reviewer: { select: { id: true, name: true, avatarUrl: true } },
        requester: { select: { id: true, name: true, avatarUrl: true } },
      },
    });

    return reply.send({ success: true, data: approvals });
  });

  // Request an approval for a specific version
  fastify.post("/approvals", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = createDocumentApprovalSchema.parse(request.body);

    // Verify document belongs to tenant
    const doc = await fastify.prisma.document.findFirst({
      where: { id: body.documentId, tenantId },
    });

    if (!doc) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    // Verify the version exists
    const version = await fastify.prisma.documentVersion.findUnique({
      where: {
        documentId_versionNumber: {
          documentId: body.documentId,
          versionNumber: body.versionNumber,
        },
      },
    });

    if (!version) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: `Version ${body.versionNumber} not found for this document`,
        },
      });
    }

    const approval = await fastify.prisma.documentApproval.create({
      data: {
        tenantId,
        documentId: body.documentId,
        versionNumber: body.versionNumber,
        reviewerId: body.reviewerId ?? null,
        reviewerRole: body.reviewerRole ?? null,
        requestedBy: userId,
      },
      include: {
        reviewer: { select: { id: true, name: true, avatarUrl: true } },
        requester: { select: { id: true, name: true, avatarUrl: true } },
      },
    });

    return reply.status(201).send({ success: true, data: approval });
  });

  // Reviewer updates approval (approve/reject/revise)
  fastify.patch("/approvals/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    const body = updateDocumentApprovalSchema.parse(request.body);

    const existing = await fastify.prisma.documentApproval.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Approval not found" },
      });
    }

    // Build update payload
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateData: Record<string, any> = {
      status: body.status,
    };

    if (body.comments !== undefined) updateData.comments = body.comments;
    if (body.stampLabel !== undefined) updateData.stampLabel = body.stampLabel;

    // Set review metadata on terminal statuses
    if (["approved", "rejected", "revise"].includes(body.status)) {
      updateData.reviewedAt = new Date();
      updateData.reviewerId = userId;
    }

    const updated = await fastify.prisma.documentApproval.update({
      where: { id },
      data: updateData,
      include: {
        reviewer: { select: { id: true, name: true, avatarUrl: true } },
        requester: { select: { id: true, name: true, avatarUrl: true } },
      },
    });

    return reply.send({ success: true, data: updated });
  });
};
