import type { FastifyPluginAsync } from "fastify";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import {
  workerSkillParamsSchema,
  listWorkersQuerySchema,
} from "@/modules/labor/schemas/labor.schema.js";
import {
  Role,
  createWorkerSchema,
  updateWorkerSchema,
  createWorkerSkillSchema,
} from "@pillar/shared";
import * as WorkerService from "@/modules/labor/services/worker.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendNoContent,
} from "@/common/utils/response.util.js";

export const workerRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);
    const query = listWorkersQuerySchema.parse(request.query ?? {});

    const result = await WorkerService.getWorkers(tenantId, query);

    return reply.status(200).send({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  });

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WorkerService.getWorkerById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Worker");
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
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = createWorkerSchema.parse(request.body);

      const result = await WorkerService.createWorker({
        ...body,
        tenantId,
      });

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateWorkerSchema.parse(request.body);

      const result = await WorkerService.updateWorker(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Worker");
      }

      return sendSuccess(reply, result.data);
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
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WorkerService.deleteWorker(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Worker");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/skills",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = createWorkerSkillSchema.parse(request.body);

      const result = await WorkerService.createWorkerSkill(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Worker");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/skills/:skillId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const { id, skillId } = workerSkillParamsSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await WorkerService.deleteWorkerSkill(
        id,
        skillId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Worker");
      }

      return sendNoContent(reply);
    },
  );
};
