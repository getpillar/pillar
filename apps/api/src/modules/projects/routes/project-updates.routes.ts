import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { projectIdParamSchema } from "../../../common/schemas/common.schema.js";
import * as ProjectUpdatesService from "../services/project-updates.service.js";
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

const createUpdateSchema = z.object({
  title: z.string().min(3),
  body: z.string().min(3),
  audience: z.enum(["internal", "client"]).optional(),
});

const listQuerySchema = z.object({
  audience: z.enum(["internal", "client"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const projectUpdateRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId/updates", { preHandler: [requireTenant] }, async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const query = listQuerySchema.parse(request.query);

    const result = await ProjectUpdatesService.getProjectUpdates({
      projectId,
      tenantId,
      audience: query.audience,
      limit: query.limit,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/projects/:projectId/updates", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const userId = request.userId!;

    const body = createUpdateSchema.parse(request.body);

    const result = await ProjectUpdatesService.createProjectUpdate({
      projectId,
      tenantId,
      userId,
      title: body.title,
      body: body.body,
      audience: body.audience,
    });

    if (result.error === "FORBIDDEN") {
      return reply.status(403).send({
        success: false,
        error: { code: "FORBIDDEN", message: "Insufficient permissions" },
      });
    }

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });
};
