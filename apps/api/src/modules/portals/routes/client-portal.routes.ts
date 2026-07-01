import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { projectIdParamSchema } from "../../../common/schemas/common.schema.js";
import * as ClientPortalService from "../services/client-portal.service.js";
import { requireTenant } from "../../../plugins/tenant.plugin.js";

const tokenParamSchema = z.object({
  token: z.string().min(1, "Token is required"),
});

export const clientPortalRoutes: FastifyPluginAsync = async (fastify) => {
  const authHook = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
    }
  };

  fastify.post(
    "/projects/:projectId/enable",
    { preHandler: [authHook, requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const result = await ClientPortalService.enableClientAccess(
        projectId,
        tenantId!,
      );

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Project not found" },
        });
      }

      return reply.send({ success: true, data: result.data });
    },
  );

  fastify.post(
    "/projects/:projectId/disable",
    { preHandler: [authHook, requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      await ClientPortalService.disableClientAccess(projectId, tenantId!);

      return reply.send({ success: true, message: "Client access disabled" });
    },
  );

  fastify.post(
    "/projects/:projectId/regenerate",
    { preHandler: [authHook, requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = request.tenantId!;

      const result = await ClientPortalService.regenerateAccessToken(
        projectId,
        tenantId!,
      );

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: "Project not found or client access is not enabled",
          },
        });
      }

      return reply.send({
        success: true,
        data: result.data,
      });
    },
  );

  fastify.get("/view/:token", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);

    const result = await ClientPortalService.getProjectOverview(token);

    if (result.error === "INVALID_TOKEN") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "INVALID_TOKEN",
          message: "Invalid or expired access link",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/view/:token/progress", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);

    const result = await ClientPortalService.getProjectProgress(token);

    if (result.error === "INVALID_TOKEN") {
      return reply.status(404).send({
        success: false,
        error: { code: "INVALID_TOKEN", message: "Invalid access link" },
      });
    }

    return reply.send({
      success: true,
      data: result.data,
    });
  });

  fastify.get("/view/:token/photos", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);
    const { category, limit: rawLimit = "20" } = request.query as Record<
      string,
      string
    >;

    const parsedLimit = parseInt(rawLimit, 10);

    const result = await ClientPortalService.getProjectPhotos(
      token,
      category,
      parsedLimit,
    );

    if (result.error === "INVALID_TOKEN") {
      return reply.status(404).send({
        success: false,
        error: { code: "INVALID_TOKEN", message: "Invalid access link" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/view/:token/timeline", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);

    const result = await ClientPortalService.getProjectTimeline(token);

    if (result.error === "INVALID_TOKEN") {
      return reply.status(404).send({
        success: false,
        error: { code: "INVALID_TOKEN", message: "Invalid access link" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/view/:token/updates", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);
    const { limit = "20" } = request.query as Record<string, string>;

    const result = await ClientPortalService.getProjectUpdates(
      token,
      parseInt(limit, 10),
    );

    if (result.error === "INVALID_TOKEN") {
      return reply.status(404).send({
        success: false,
        error: { code: "INVALID_TOKEN", message: "Invalid access link" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/view/:token/budget", async (request, reply) => {
    const { token } = tokenParamSchema.parse(request.params);

    const result = await ClientPortalService.getProjectBudget(token);

    if (result.error === "INVALID_TOKEN") {
      return reply.status(404).send({
        success: false,
        error: { code: "INVALID_TOKEN", message: "Invalid access link" },
      });
    }

    return reply.send({
      success: true,
      data: result.data,
    });
  });
};
