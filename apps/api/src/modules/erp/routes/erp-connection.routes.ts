import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import * as ErpConnectionService from "../services/erp-connection.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const createConnectionSchema = z.object({
  provider: z.enum([
    "quickbooks_online",
    "sage_300",
    "procore",
    "xero",
    "custom",
  ]),
  displayName: z.string().min(1),
});

export const erpConnectionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { message: "Tenant required" },
      });
    }

    const result = await ErpConnectionService.getConnections(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { message: "Tenant required" },
      });
    }

    const body = createConnectionSchema.parse(request.body);

    const result = await ErpConnectionService.createConnection(
      tenantId,
      userId!,
      body,
    );

    if (result.error === "ALREADY_CONNECTED") {
      return reply.status(409).send({
        success: false,
        error: { message: "Provider already connected" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const tenantId = request.tenantId;
    const { id } = idParamSchema.parse(request.params);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { message: "Tenant required" },
      });
    }

    const result = await ErpConnectionService.getConnectionById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { message: "Connection not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const tenantId = request.tenantId;
    const { id } = idParamSchema.parse(request.params);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { message: "Tenant required" },
      });
    }

    const result = await ErpConnectionService.deleteConnection(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { message: "Connection not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/:id/sync", async (request, reply) => {
    const tenantId = request.tenantId;
    const { id } = idParamSchema.parse(request.params);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { message: "Tenant required" },
      });
    }

    const result = await ErpConnectionService.syncConnection(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { message: "Connection not found" },
      });
    }

    if (result.error) {
      return reply.status(500).send({
        success: false,
        error: { message: result.error },
      });
    }

    return reply.send({
      success: true,
      message: "Sync completed successfully",
    });
  });
};
