import type { FastifyPluginAsync } from "fastify";

import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import { createSubmittalSchema, updateSubmittalSchema } from "@pillar/shared";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import * as SubmittalService from "../services/submittal.service.js";

export const submittalRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SubmittalService.getSubmittals(projectId, tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SubmittalService.getSubmittalById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Submittal not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = createSubmittalSchema.parse(request.body);

    const result = await SubmittalService.createSubmittal({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = updateSubmittalSchema.parse(request.body);

    const result = await SubmittalService.updateSubmittal(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Submittal not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await SubmittalService.deleteSubmittal(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Submittal not found" },
      });
    }

    return reply.status(204).send();
  });
};
