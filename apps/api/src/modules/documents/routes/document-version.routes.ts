import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  successResponseSchema,
} from "@/common/schemas/common.schema.js";
import {
  Role,
  createDocumentVersionSchema,
  createDocumentApprovalSchema,
  updateDocumentApprovalSchema,
} from "@pillar/shared";
import * as DocumentVersionService from "@/modules/documents/services/document-version.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendConflict,
  sendNoContent,
} from "@/common/utils/response.util.js";

const documentIdParamSchema = z.object({
  documentId: z.string().uuid("Invalid document ID"),
});

export const documentVersionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/versions/documents/:documentId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Document Versions"],
        summary: "Get all versions for a document",
        params: documentIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { documentId } = documentIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DocumentVersionService.getVersions(
        documentId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/versions",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Document Versions"],
        summary: "Create new document version",
        body: createDocumentVersionSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createDocumentVersionSchema.parse(request.body);

      const result = await DocumentVersionService.createVersion({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      if (result.error === "LOCKED") {
        return sendConflict(
          reply,
          "LOCKED",
          "Document is checked out by another user",
        );
      }

      request.log.info(
        {
          tenantId,
          userId,
          documentId: body.documentId,
          versionId: (result.data as { id?: string })?.id,
          versionNumber: (result.data as { versionNumber?: number })
            ?.versionNumber,
        },
        "[DocumentVersions] Document version created",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/versions/checkout/:documentId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Document Versions"],
        summary: "Check out a document for editing",
        params: documentIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { documentId } = documentIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await DocumentVersionService.checkoutDocument(
        documentId,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      if (result.error === "LOCKED") {
        return sendConflict(
          reply,
          "LOCKED",
          `Document is already checked out by ${result.lockedBy}`,
        );
      }

      request.log.info(
        {
          tenantId,
          userId,
          documentId,
        },
        "[DocumentVersions] Document checked out",
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/versions/checkin/:documentId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Document Versions"],
        summary: "Check in a previously checked out document",
        params: documentIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { documentId } = documentIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await DocumentVersionService.checkinDocument(
        documentId,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      if (result.error === "LOCKED") {
        return sendConflict(
          reply,
          "LOCKED",
          "Document is checked out by another user",
        );
      }

      request.log.info(
        {
          tenantId,
          userId,
          documentId,
        },
        "[DocumentVersions] Document checked in",
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/versions/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: ["Document Versions"],
        summary: "Delete document version",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DocumentVersionService.deleteVersion(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Version");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          versionId: id,
        },
        "[DocumentVersions] Document version deleted",
      );

      return sendNoContent(reply);
    },
  );

  fastify.get(
    "/approvals/documents/:documentId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Document Approvals"],
        summary: "Get approval requests for a document",
        params: documentIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { documentId } = documentIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DocumentVersionService.getApprovals(
        documentId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/approvals",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Document Approvals"],
        summary: "Request approval for a document version",
        body: createDocumentApprovalSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createDocumentApprovalSchema.parse(request.body);

      const result = await DocumentVersionService.requestApproval({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      if (result.error === "VERSION_NOT_FOUND") {
        return sendNotFound(reply, `Version ${body.versionNumber}`);
      }

      request.log.info(
        {
          tenantId,
          userId,
          approvalId: result.data?.id,
          documentId: body.documentId,
          versionNumber: body.versionNumber,
        },
        "[DocumentApprovals] Document approval requested",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/approvals/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["Document Approvals"],
        summary: "Update document approval request status",
        params: idParamSchema,
        body: updateDocumentApprovalSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = updateDocumentApprovalSchema.parse(request.body);

      const result = await DocumentVersionService.updateApproval(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Approval");
      }

      request.log.info(
        {
          tenantId,
          userId,
          approvalId: id,
          status: body.status,
        },
        "[DocumentApprovals] Document approval status updated",
      );

      return sendSuccess(reply, result.data);
    },
  );
};
