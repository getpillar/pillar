import { z } from "zod";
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
  sendBadRequest,
  sendInternalError,
  sendNoContent,
} from "@/common/utils/response.util.js";
import {
  createConnectionSchema,
  updateConnectionSchema,
  erpConnectionsQuerySchema,
  erpSyncLogsQuerySchema,
  resolveConflictSchema,
  createEntityMappingSchema,
  entityMappingsQuerySchema,
  type CreateConnectionDTO,
  type UpdateConnectionDTO,
  type ErpConnectionsQueryDTO,
  type ErpSyncLogsQueryDTO,
  type ResolveConflictDTO,
  type CreateEntityMappingDTO,
  type EntityMappingsQueryDTO,
} from "@/modules/erp/schemas/erp.schema.js";
import { requireEntitlement } from "@/plugins/entitlement.plugin.js";

const logIdParamSchema = z.object({
  logId: z.string().uuid(),
});

const mappingIdParamSchema = z.object({
  mappingId: z.string().uuid(),
});

export const erpConnectionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireEntitlement("erp_sync"));

  fastify.get(
    "/",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["ERP Connections"],
        summary: "List ERP connections with filtering and pagination",
        querystring: erpConnectionsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as ErpConnectionsQueryDTO;

      const result = await ErpConnectionService.getConnections(tenantId, query);

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["ERP Connections"],
        summary: "Create a new ERP connection",
        body: createConnectionSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateConnectionDTO;

      const result = await ErpConnectionService.createConnection(
        tenantId,
        userId,
        body,
      );

      if (result.error === "ALREADY_CONNECTED") {
        return sendConflict(
          reply,
          "CONNECTION_EXISTS",
          "A connection to this ERP system already exists",
        );
      }

      if (result.error === "PROVIDER_NOT_SUPPORTED") {
        return sendBadRequest(
          reply,
          "PROVIDER_NOT_SUPPORTED",
          result.message || "Provider is not currently supported",
        );
      }

      if (result.error === "INVALID_CREDENTIALS") {
        return sendBadRequest(
          reply,
          "INVALID_CREDENTIALS",
          result.message || "Invalid ERP connection credentials",
        );
      }

      request.log.info(
        {
          tenantId,
          userId,
          connectionId: result.data?.id,
          provider: body.provider,
        },
        "ERP connection created successfully",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.get(
    "/providers",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["ERP Connections"],
        summary: "List supported ERP providers and integration status",
      },
    },
    async (_request, reply) => {
      const providers = ErpConnectionService.getSupportedProviders();
      return sendSuccess(reply, providers);
    },
  );

  // Sync log operations (declared prior to parameterized /:id route)
  fastify.get(
    "/sync-logs/:logId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["ERP Connections"],
        summary: "Get ERP sync log details with payload snapshot",
        params: logIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { logId } = request.params as { logId: string };

      const result = await ErpConnectionService.getSyncLogById(logId, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Sync Log");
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
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["ERP Connections"],
        summary: "Retry failed sync log operation",
        params: logIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { logId } = request.params as { logId: string };

      const result = await ErpConnectionService.retrySyncLog(
        logId,
        tenantId,
        userId,
      );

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

      request.log.info(
        { tenantId, userId, logId },
        "ERP sync log retried successfully",
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/sync-logs/:logId/resolve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["ERP Connections"],
        summary: "Resolve sync log conflict",
        params: logIdParamSchema,
        body: resolveConflictSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { logId } = request.params as { logId: string };
      const body = request.body as ResolveConflictDTO;

      const result = await ErpConnectionService.resolveSyncConflict(
        logId,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Sync Log");
      }

      if (result.error === "NOT_A_CONFLICT") {
        return sendBadRequest(reply, "NOT_A_CONFLICT", result.message);
      }

      request.log.info(
        { tenantId, userId, logId, resolutionAction: body.resolutionAction },
        "ERP sync log conflict resolved",
      );

      return sendSuccess(reply, result.data);
    },
  );

  // Mappings delete route (declared prior to parameterized /:id route)
  fastify.delete(
    "/mappings/:mappingId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["ERP Connections"],
        summary: "Delete an ERP entity mapping",
        params: mappingIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { mappingId } = request.params as { mappingId: string };

      const result = await ErpConnectionService.deleteEntityMapping(
        mappingId,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Entity Mapping");
      }

      request.log.info(
        { tenantId, userId, mappingId },
        "ERP entity mapping deleted",
      );

      return sendNoContent(reply);
    },
  );

  // Parameterized connection routes (/:id)
  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["ERP Connections"],
        summary: "Get ERP connection by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = request.params as { id: string };

      const result = await ErpConnectionService.getConnectionById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["ERP Connections"],
        summary: "Update ERP connection configuration and credentials",
        params: idParamSchema,
        body: updateConnectionSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = request.params as { id: string };
      const body = request.body as UpdateConnectionDTO;

      const result = await ErpConnectionService.updateConnection(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      if (result.error === "INVALID_CREDENTIALS") {
        return sendBadRequest(
          reply,
          "INVALID_CREDENTIALS",
          result.message || "Invalid ERP connection credentials",
        );
      }

      request.log.info(
        { tenantId, userId, connectionId: id },
        "ERP connection updated successfully",
      );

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
      schema: {
        tags: ["ERP Connections"],
        summary: "Soft delete ERP connection",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = request.params as { id: string };

      const result = await ErpConnectionService.deleteConnection(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      request.log.info(
        { tenantId, userId, connectionId: id },
        "ERP connection soft-deleted successfully",
      );

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/:id/test",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["ERP Connections"],
        summary: "Test ERP connection connectivity and credentials",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = request.params as { id: string };

      const result = await ErpConnectionService.testConnection(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      if (result.error === "PROVIDER_NOT_SUPPORTED") {
        return sendBadRequest(
          reply,
          "PROVIDER_NOT_SUPPORTED",
          result.message || "Provider is not currently supported",
        );
      }

      if (result.error === "CONNECTION_FAILED") {
        return sendBadRequest(reply, "CONNECTION_FAILED", result.message);
      }

      request.log.info(
        {
          tenantId,
          userId,
          connectionId: id,
          connected: result.data.connected,
        },
        "ERP connection test completed",
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/sync",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["ERP Connections"],
        summary: "Trigger manual ERP sync",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = request.params as { id: string };

      const result = await ErpConnectionService.syncConnection(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      if (result.error === "PROVIDER_NOT_SUPPORTED") {
        return sendBadRequest(
          reply,
          "PROVIDER_NOT_SUPPORTED",
          result.message || "Provider is not currently supported",
        );
      }

      if (result.error) {
        return sendInternalError(
          reply,
          "SYNC_FAILED",
          "Failed to trigger sync",
        );
      }

      request.log.info(
        { tenantId, userId, connectionId: id },
        "ERP manual sync triggered successfully",
      );

      return sendSuccess(reply, { message: "Sync completed successfully" });
    },
  );

  fastify.get(
    "/:id/logs",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["ERP Connections"],
        summary: "Get sync logs for connection with filtering",
        params: idParamSchema,
        querystring: erpSyncLogsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = request.params as { id: string };
      const query = request.query as ErpSyncLogsQueryDTO;

      const result = await ErpConnectionService.getSyncLogs(
        id,
        tenantId,
        query,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/mappings",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["ERP Connections"],
        summary: "List entity mappings for connection",
        params: idParamSchema,
        querystring: entityMappingsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = request.params as { id: string };
      const query = request.query as EntityMappingsQueryDTO;

      const result = await ErpConnectionService.getEntityMappings(
        id,
        tenantId,
        query,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.post(
    "/:id/mappings",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["ERP Connections"],
        summary: "Create entity mapping for connection",
        params: idParamSchema,
        body: createEntityMappingSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = request.params as { id: string };
      const body = request.body as CreateEntityMappingDTO;

      const result = await ErpConnectionService.createEntityMapping(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Connection");
      }

      if (result.error === "DUPLICATE_MAPPING") {
        return sendConflict(reply, "DUPLICATE_MAPPING", result.message);
      }

      request.log.info(
        {
          tenantId,
          userId,
          connectionId: id,
          mappingId: result.data?.id,
          entityType: body.entityType,
        },
        "ERP entity mapping created successfully",
      );

      return sendCreated(reply, result.data);
    },
  );
};
