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
  sendNotFound,
  sendNoContent,
} from "@/common/utils/response.util.js";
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
