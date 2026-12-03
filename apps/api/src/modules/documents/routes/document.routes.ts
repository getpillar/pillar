import { Role, updateDocumentSchema } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
  successResponseSchema,
  paginatedResponseSchema,
} from "@/common/schemas/common.schema.js";
import * as DocumentService from "@/modules/documents/services/document.service.js";
import {
  requireRoles,
  verifyUserProjectAccess,
} from "@/plugins/rbac.plugin.js";
import {
  UploadSecurityError,
  sendUploadSecurityError,
} from "@/common/utils/upload-security.util.js";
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
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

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

const listDocumentsQuerySchema = z.object({
  folderId: z.string().uuid("Invalid folder ID").optional().or(z.literal("")),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const documentVersionDownloadParamsSchema = z.object({
  id: z.string().uuid("Invalid resource ID"),
  versionNumber: z.coerce.number().int(),
});

export const documentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Documents"],
        summary: "List documents in a project",
        params: projectIdParamSchema,
        querystring: listDocumentsQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = listDocumentsQuerySchema.parse(request.query || {});

      const result = await DocumentService.getDocuments({
        projectId,
        tenantId,
        folderId: query.folderId ? query.folderId : undefined,
        page: query.page,
        limit: query.limit,
      });

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Documents"],
        summary: "Get document by ID",
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DocumentService.getDocumentById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Documents"],
        summary: "Create document metadata",
        body: createDocumentSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createDocumentSchema.parse(request.body);

      const result = await DocumentService.createDocument({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      if (result.error === "INVALID_FOLDER") {
        return sendBadRequest(
          reply,
          "INVALID_FOLDER",
          "Parent folder is invalid",
        );
      }

      request.log.info(
        {
          tenantId,
          userId,
          documentId: result.data?.id,
          projectId: body.projectId,
          name: body.name,
        },
        "[Documents] Document metadata created",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Documents"],
        summary: "Update document metadata",
        params: idParamSchema,
        body: updateDocumentSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateDocumentSchema.parse(request.body);

      const result = await DocumentService.updateDocument(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          documentId: id,
        },
        "[Documents] Document metadata updated",
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/upload",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Documents"],
        summary: "Upload document file with metadata",
        consumes: ["multipart/form-data"],
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      if (!request.isMultipart()) {
        return sendBadRequest(
          reply,
          "MISSING_FILE",
          "File is required for upload",
        );
      }

      const fileData = await request.file();
      if (!fileData) {
        return sendBadRequest(
          reply,
          "MISSING_FILE",
          "File is required for upload",
        );
      }

      const fields: Record<string, string> = {};
      for (const [key, field] of Object.entries(fileData.fields)) {
        if (field && typeof field === "object" && "value" in field) {
          fields[key] = String(field.value);
        }
      }

      const projectId = fields.projectId;
      if (!projectId || !z.string().uuid().safeParse(projectId).success) {
        return sendBadRequest(
          reply,
          "MISSING_PROJECT_ID",
          "Valid projectId UUID field is required",
        );
      }

      const hasProjectAccess = await verifyUserProjectAccess(
        request,
        reply,
        projectId,
      );
      if (!hasProjectAccess) {
        return;
      }

      const name = fields.name || fileData.filename;
      const type = fields.type || "file";
      const folderId = fields.folderId || null;
      const tags = fields.tags
        ? fields.tags.split(",").map((t) => t.trim())
        : [];

      let result;
      try {
        result = await DocumentService.uploadDocumentFile({
          tenantId,
          userId,
          projectId,
          folderId,
          name,
          type,
          tags,
          filename: fileData.filename,
          mimetype: fileData.mimetype,
          stream: fileData.file,
        });
      } catch (err) {
        if (err instanceof UploadSecurityError) {
          return sendUploadSecurityError(reply, err);
        }
        throw err;
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }
      if (result.error === "INVALID_FOLDER") {
        return sendBadRequest(
          reply,
          "INVALID_FOLDER",
          "Parent folder is invalid",
        );
      }

      request.log.info(
        {
          tenantId,
          userId,
          documentId: result.data?.id,
          projectId,
          filename: fileData.filename,
        },
        "[Documents] Document uploaded",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/versions",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Documents"],
        summary: "Upload a new version file for a document",
        params: idParamSchema,
        consumes: ["multipart/form-data"],
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      if (!request.isMultipart()) {
        return sendBadRequest(
          reply,
          "MISSING_FILE",
          "New file version is required",
        );
      }

      const fileData = await request.file();
      if (!fileData) {
        return sendBadRequest(
          reply,
          "MISSING_FILE",
          "New file version is required",
        );
      }

      const fields: Record<string, string> = {};
      for (const [key, field] of Object.entries(fileData.fields)) {
        if (field && typeof field === "object" && "value" in field) {
          fields[key] = String(field.value);
        }
      }

      const changeNotes = fields.changeNotes;

      let result;
      try {
        result = await DocumentService.uploadDocumentVersion({
          documentId: id,
          tenantId,
          userId,
          changeNotes,
          filename: fileData.filename,
          mimetype: fileData.mimetype,
          stream: fileData.file,
        });
      } catch (err) {
        if (err instanceof UploadSecurityError) {
          return sendUploadSecurityError(reply, err);
        }
        throw err;
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      request.log.info(
        {
          tenantId,
          userId,
          documentId: id,
          versionNumber: (result.data as { versionNumber?: number })
            ?.versionNumber,
          filename: fileData.filename,
        },
        "[Documents] Document version uploaded",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/:id/download",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Documents"],
        summary: "Download current document file",
        params: idParamSchema,
        produces: ["application/octet-stream"],
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DocumentService.getDocumentFileStream({
        id,
        tenantId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }
      if (
        result.error === "PHYSICAL_FILE_MISSING" ||
        result.error === "FILE_NO_STORAGE_PATH"
      ) {
        return sendNotFound(reply, "Physical File");
      }

      if (!result.data) {
        return sendNotFound(reply, "Document");
      }

      const { stream, filename, mimeType, sizeBytes } = result.data;

      reply.header("Content-Type", mimeType);
      reply.header(
        "Content-Disposition",
        `attachment; filename="${encodeURIComponent(filename)}"`,
      );
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("X-Frame-Options", "DENY");
      reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
      reply.header("Cache-Control", "private, max-age=3600");
      if (sizeBytes > 0) {
        reply.header("Content-Length", sizeBytes);
      }

      return reply.send(stream);
    },
  );

  fastify.get(
    "/:id/versions/:versionNumber/download",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Documents"],
        summary: "Download specific document version file",
        params: documentVersionDownloadParamsSchema,
        produces: ["application/octet-stream"],
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const { versionNumber } = z
        .object({ versionNumber: z.coerce.number().int() })
        .parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DocumentService.getDocumentFileStream({
        id,
        tenantId,
        versionNumber,
      });

      if (
        result.error === "NOT_FOUND" ||
        result.error === "VERSION_NOT_FOUND"
      ) {
        return sendNotFound(reply, "Document Version");
      }
      if (
        result.error === "PHYSICAL_FILE_MISSING" ||
        result.error === "FILE_NO_STORAGE_PATH"
      ) {
        return sendNotFound(reply, "Physical File");
      }

      if (!result.data) {
        return sendNotFound(reply, "Document Version");
      }

      const { stream, filename, mimeType, sizeBytes } = result.data;

      reply.header("Content-Type", mimeType);
      reply.header(
        "Content-Disposition",
        `attachment; filename="${encodeURIComponent(filename)}"`,
      );
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("X-Frame-Options", "DENY");
      reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
      reply.header("Cache-Control", "private, max-age=3600");
      if (sizeBytes > 0) {
        reply.header("Content-Length", sizeBytes);
      }

      return reply.send(stream);
    },
  );

  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: ["Documents"],
        summary: "Soft delete document",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await DocumentService.deleteDocument(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Document");
      }

      request.log.info(
        {
          tenantId,
          userId: request.userId,
          documentId: id,
        },
        "[Documents] Document deleted",
      );

      return sendNoContent(reply);
    },
  );
};
