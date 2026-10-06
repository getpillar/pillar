import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";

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
  sendConflict,
  sendInternalError,
  sendNoContent,
} from "@/common/utils/response.util.js";
import { createConnectionSchema } from "@/modules/erp/schemas/erp.schema.js";
import { requireEntitlement } from "@/plugins/entitlement.plugin.js";

export const erpConnectionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireEntitlement("erp_sync"));

  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);

    const result = await ErpConnectionService.getConnections(tenantId);

    return sendSuccess(reply, result.data);
  });

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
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
        return sendConflict(
          reply,
          "CONNECTION_EXISTS",
          "A connection to this ERP system already exists",
        );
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
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);

      const result = await ErpConnectionService.deleteConnection(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/sync",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);

      const result = await ErpConnectionService.syncConnection(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      if (result.error) {
        return sendInternalError(
          reply,
          "SYNC_FAILED",
          "Failed to trigger sync",
        );
      }

      return sendSuccess(reply, { message: "Sync completed successfully" });
    },
  );

  fastify.get(
    "/:id/logs",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = idParamSchema.parse(request.params);

      const query = request.query as {
        status?: string;
        page?: string;
        limit?: string;
      };
      const page = query.page ? parseInt(query.page, 10) : 1;
      const limit = query.limit ? parseInt(query.limit, 10) : 25;

      const result = await ErpConnectionService.getSyncLogs(id, tenantId, {
        status: query.status,
        page,
        limit,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/sync-logs/:logId/retry",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { logId } = request.params as { logId: string };

      const result = await ErpConnectionService.retrySyncLog(logId, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Sync Log");
      }

      if (result.error) {
        return sendInternalError(
          reply,
          "RETRY_FAILED",
          result.error || "Failed to retry sync log",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );
};
