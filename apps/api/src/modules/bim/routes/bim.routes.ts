import type { FastifyPluginAsync } from "fastify";
import {
  CreateBimModelSchema,
  CreateBimClashSchema,
  type CreateBimModelPayload,
  type CreateBimClashPayload,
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
} from "@/common/utils/response.util.js";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import { requireEntitlement } from "@/plugins/entitlement.plugin.js";

const bimRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireEntitlement("bim_viewer"));

  fastify.get(
    "/projects/:projectId/bim-models",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["BIM"],
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const result = await BimService.getProjectBimModels(projectId, tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/bim-models/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["BIM"],
        params: idParamSchema,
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
      ],
      schema: {
        tags: ["BIM"],
        params: projectIdParamSchema,
        body: CreateBimModelSchema,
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

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/bim-models/:id/clashes",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["BIM"],
        params: idParamSchema,
        body: CreateBimClashSchema,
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
};

export { bimRoutes };
