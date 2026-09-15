import type { FastifyPluginAsync } from "fastify";
import {
  Role,
  CreateCheckRunSchema,
  AddCheckRunItemSchema,
} from "@pillar/shared";
import * as CheckRunService from "@/modules/finance/services/check-run.service.js";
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
} from "@/common/utils/response.util.js";

export const checkRunRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = requireTenantId(request);
    const query = (request.query as { page?: number; limit?: number }) || {};

    const result = await CheckRunService.getCheckRuns(tenantId, query);

    return sendSuccess(reply, result.data);
  });

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await CheckRunService.getCheckRunById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Check run");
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
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = CreateCheckRunSchema.parse(request.body);

      const result = await CheckRunService.createCheckRun({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "ACTIVE_DRAFT_EXISTS") {
        return sendConflict(
          reply,
          "ACTIVE_DRAFT_EXISTS",
          result.message || "An active draft check run already exists.",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/items",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const body = AddCheckRunItemSchema.parse(request.body);

      const result = await CheckRunService.addCheckRunItem(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Check run");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/:id/approve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await CheckRunService.approveCheckRun(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Check run");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/process",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await CheckRunService.processCheckRun(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Check run");
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Check run must be in approved status to be processed.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/items/:itemId/clear",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id, itemId } = request.params as { id: string; itemId: string };
      const tenantId = requireTenantId(request);

      const result = await CheckRunService.clearCheckRunItem(
        id,
        itemId,
        tenantId,
      );

      if ("error" in result) {
        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Check run");
        }
        if (result.error === "ITEM_NOT_FOUND") {
          return sendNotFound(reply, "Check run item");
        }
        return sendBadRequest(
          reply,
          "ALREADY_CLEARED",
          result.message || "Check item is already cleared.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/clear-all",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await CheckRunService.clearAllCheckRunItems(id, tenantId);

      if ("error" in result) {
        return sendNotFound(reply, "Check run");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/items/:itemId",
    { preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])] },
    async (request, reply) => {
      const { id, itemId } = request.params as { id: string; itemId: string };
      const tenantId = requireTenantId(request);

      const result = await CheckRunService.deleteCheckRunItem(
        id,
        itemId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Check run or item");
      }

      return sendSuccess(reply, null);
    },
  );

  fastify.get(
    "/pending-payables",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await CheckRunService.getPendingPayables(tenantId);

      return sendSuccess(reply, result.data);
    },
  );
};
