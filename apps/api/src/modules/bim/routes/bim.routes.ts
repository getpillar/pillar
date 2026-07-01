import type { FastifyPluginAsync } from "fastify";
import { CreateBimModelSchema, CreateBimClashSchema } from "@pillar/shared";
import * as BimService from "../services/bim.service.js";
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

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
      const tenantId = request.tenantId!;

      const result = await BimService.getProjectBimModels(projectId, tenantId);

      return reply.send(result.data);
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
        return reply.status(404).send({ error: "BIM model not found" });
      }

      return reply.send(result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/bim-models",
    {
      preHandler: [requireTenant, requireUser],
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
      const tenantId = request.tenantId!;
      const userId = request.userId!;

      const parsed = CreateBimModelSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .status(400)
          .send({ error: "Invalid payload", details: parsed.error });
      }

      const result = await BimService.createBimModel(
        projectId,
        tenantId,
        userId,
        parsed.data,
      );

      return reply.status(201).send(result.data);
    },
  );

  fastify.post(
    "/bim-models/:id/clashes",
    {
      preHandler: [requireTenant, requireUser],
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
      const userId = request.userId!;

      const parsed = CreateBimClashSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .status(400)
          .send({ error: "Invalid payload", details: parsed.error });
      }

      const result = await BimService.createBimClash(id, userId, parsed.data);

      return reply.status(201).send(result.data);
    },
  );
};

export { bimRoutes };
