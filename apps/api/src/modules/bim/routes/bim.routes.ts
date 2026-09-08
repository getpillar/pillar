import type { FastifyPluginAsync } from "fastify";
import {
  CreateBimModelSchema,
  CreateBimClashSchema,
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
  sendBadRequest,
} from "@/common/utils/response.util.js";

const bimRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/bim-models",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["BIM"],
        params: {
          type: "object",
          properties: { projectId: { type: "string" } },
          required: ["projectId"],
        },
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
        params: {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id"],
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const result = await BimService.getBimModelById(id);

      if (result.error === "NOT_FOUND") {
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
        params: {
          type: "object",
          properties: { projectId: { type: "string" } },
          required: ["projectId"],
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const parsed = CreateBimModelSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendBadRequest(reply, "INVALID_PAYLOAD", "Invalid payload");
      }

      const result = await BimService.createBimModel(
        projectId,
        tenantId,
        userId,
        parsed.data,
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
        params: {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id"],
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const userId = requireUserId(request);

      const parsed = CreateBimClashSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendBadRequest(reply, "INVALID_PAYLOAD", "Invalid payload");
      }

      const result = await BimService.createBimClash(id, userId, parsed.data);

      return sendCreated(reply, result.data);
    },
  );
};

export { bimRoutes };
