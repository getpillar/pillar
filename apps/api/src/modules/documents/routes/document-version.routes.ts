import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import {
  createDocumentVersionSchema,
  createDocumentApprovalSchema,
  updateDocumentApprovalSchema,
} from "@pillar/shared";
import * as DocumentVersionService from "../services/document-version.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const documentIdParamSchema = z.object({
  documentId: z.string().uuid("Invalid document ID"),
});

export const documentVersionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/versions/documents/:documentId", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await DocumentVersionService.getVersions(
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

    const result = await DocumentVersionService.createVersion({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    if (result.error === "LOCKED") {
      return reply.status(409).send({
        success: false,
        error: {
          code: "LOCKED",
          message: "Document is checked out by another user",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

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

    const result = await DocumentVersionService.checkoutDocument(
      documentId,
      tenantId,
      userId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    if (result.error === "LOCKED") {
      return reply.status(409).send({
        success: false,
        error: {
          code: "LOCKED",
          message: `Document is already checked out by ${result.lockedBy}`,
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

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

    const result = await DocumentVersionService.checkinDocument(
      documentId,
      tenantId,
      userId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    if (result.error === "LOCKED") {
      return reply.status(409).send({
        success: false,
        error: {
          code: "LOCKED",
          message: "Document is checked out by another user",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/versions/:id",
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

    const result = await DocumentVersionService.deleteVersion(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Version not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.get("/approvals/documents/:documentId", async (request, reply) => {
    const { documentId } = documentIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const result = await DocumentVersionService.getApprovals(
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

    const result = await DocumentVersionService.requestApproval({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Document not found" },
      });
    }

    if (result.error === "VERSION_NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: `Version ${body.versionNumber} not found for this document`,
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/approvals/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = updateDocumentApprovalSchema.parse(request.body);

    const result = await DocumentVersionService.updateApproval(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Approval not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
