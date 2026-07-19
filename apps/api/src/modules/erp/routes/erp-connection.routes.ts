import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import * as ErpConnectionService from "@/modules/erp/services/erp-connection.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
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
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);

    const result = await ErpConnectionService.getConnections(tenantId);

    return sendSuccess(reply, result.data);
  });

  fastify.post(
    "/",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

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

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);

      const result = await ErpConnectionService.getConnectionById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);

      const result = await ErpConnectionService.deleteConnection(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      return reply.status(204).send();
    },
  );

  fastify.post(
    "/:id/sync",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);

      const result = await ErpConnectionService.syncConnection(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      if (result.error) {
        return reply.status(500).send({
          success: false,
          error: { message: result.error },
        });
      }

      return sendSuccess(reply, { message: "Sync completed successfully" });
    },
  );
};
