import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  CreateBimModelSchema,
  UpdateBimModelSchema,
  CreateBimClashSchema,
  UpdateBimClashSchema,
  type CreateBimModelPayload,
  type UpdateBimModelPayload,
  type CreateBimClashPayload,
  type UpdateBimClashPayload,
  Role,
} from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import * as BimService from "@/modules/bim/services/bim.service.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendBadRequest,
  sendNotFound,
  sendNoContent,
} from "@/common/utils/response.util.js";
import {
  UploadSecurityError,
  sendUploadSecurityError,
} from "@/common/utils/upload-security.util.js";
import {
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
  successResponseSchema,
  paginatedResponseSchema,
} from "@/common/schemas/common.schema.js";
import { requireEntitlement } from "@/plugins/entitlement.plugin.js";

const modelClashParamsSchema = z.object({
  id: z.string().uuid("Invalid BIM model ID"),
  clashId: z.string().uuid("Invalid BIM clash ID"),
});

const bimRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireEntitlement("bim_viewer"));

  fastify.get(
    "/projects/:projectId/bim-models",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["BIM"],
        params: projectIdParamSchema,
        querystring: paginationQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const query = request.query as { page?: number; limit?: number };

      const result = await BimService.getProjectBimModels(
        projectId,
        tenantId,
        query,
      );

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.get(
    "/bim-models/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["BIM"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await BimService.getBimModelById(id, tenantId);

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "BIM model");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/bim-models",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["BIM"],
        params: projectIdParamSchema,
        body: CreateBimModelSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateBimModelPayload;

      const result = await BimService.createBimModel(
        projectId,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/bim-models/upload",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["BIM"],
        params: projectIdParamSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      if (!request.isMultipart()) {
        return sendBadRequest(
          reply,
          "MISSING_FILE",
          "BIM model file (.glb, .gltf, or .ifc) is required",
        );
      }

      const fileData = await request.file();
      if (!fileData) {
        return sendBadRequest(
          reply,
          "MISSING_FILE",
          "BIM model file (.glb, .gltf, or .ifc) is required",
        );
      }

      const fields: Record<string, string> = {};
      for (const [key, field] of Object.entries(fileData.fields)) {
        if (field && typeof field === "object" && "value" in field) {
          fields[key] = String(field.value);
        }
      }

      const parsedVersion = fields.version
        ? Number.parseInt(fields.version, 10)
        : 1;
      const version =
        Number.isFinite(parsedVersion) && parsedVersion > 0 ? parsedVersion : 1;

      let result;
      try {
        result = await BimService.uploadBimModelFile({
          projectId,
          tenantId,
          userId,
          name: fields.name,
          version,
          urn: fields.urn || null,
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

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/bim-models/:id/download",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["BIM"],
        params: idParamSchema,
        produces: ["application/octet-stream"],
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await BimService.getBimModelFileStream(id, tenantId);

      if ("error" in result) {
        if (result.error === "EXTERNAL_URL") {
          return reply.redirect(result.externalUrl);
        }
        if (result.error === "PHYSICAL_FILE_MISSING") {
          return sendNotFound(reply, "BIM Model File");
        }
        return sendNotFound(reply, "BIM model");
      }

      const { stream, filename, mimeType, sizeBytes } = result.data;
      reply.header("Content-Type", mimeType);
      reply.header(
        "Content-Disposition",
        `inline; filename="${encodeURIComponent(filename)}"`,
      );
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("Cache-Control", "private, max-age=3600");
      if (sizeBytes > 0) {
        reply.header("Content-Length", sizeBytes);
      }

      return reply.send(stream);
    },
  );

  fastify.patch(
    "/bim-models/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["BIM"],
        params: idParamSchema,
        body: UpdateBimModelSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as UpdateBimModelPayload;

      const result = await BimService.updateBimModel(
        id,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "BIM model");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/bim-models/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["BIM"],
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await BimService.deleteBimModel(id, tenantId, userId);

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "BIM model");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/bim-models/:id/clashes",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["BIM"],
        params: idParamSchema,
        body: CreateBimClashSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateBimClashPayload;

      const result = await BimService.createBimClash(
        id,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "BIM model");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/bim-models/:id/clashes/:clashId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["BIM"],
        params: modelClashParamsSchema,
        body: UpdateBimClashSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id, clashId } = request.params as {
        id: string;
        clashId: string;
      };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as UpdateBimClashPayload;

      const result = await BimService.updateBimClash(
        id,
        clashId,
        tenantId,
        userId,
        body,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "BIM clash");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/bim-models/:id/clashes/:clashId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["BIM"],
        params: modelClashParamsSchema,
      },
    },
    async (request, reply) => {
      const { id, clashId } = request.params as {
        id: string;
        clashId: string;
      };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await BimService.deleteBimClash(
        id,
        clashId,
        tenantId,
        userId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "BIM clash");
      }

      return sendNoContent(reply);
    },
  );
};

export { bimRoutes };
