import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  createBlueprintPinSchema,
  updateBlueprintPinSchema,
} from "@pillar/shared";
import * as BlueprintService from "../services/blueprint.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const projectIdParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
});

const documentVersionIdParamSchema = z.object({
  documentVersionId: z.string().uuid("Invalid document version ID"),
});

const pinIdParamSchema = z.object({
  id: z.string().uuid("Invalid pin ID"),
});

export const blueprintRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await BlueprintService.getApprovedBlueprints(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/pins/:documentVersionId", async (request, reply) => {
    const { documentVersionId } = documentVersionIdParamSchema.parse(
      request.params,
    );
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await BlueprintService.getBlueprintPins(
      documentVersionId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/pins", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const data = createBlueprintPinSchema.parse(request.body);

    const result = await BlueprintService.createBlueprintPin({
      ...data,
      tenantId,
      userId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/pins/:id", async (request, reply) => {
    const { id } = pinIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const data = updateBlueprintPinSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await BlueprintService.updateBlueprintPin(
      id,
      tenantId,
      data,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/pins/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = pinIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    await BlueprintService.deleteBlueprintPin(id, tenantId);

    return reply.send({ success: true });
  });
};
