import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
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
  sendForbidden,
  sendConflict,
  sendBadRequest,
} from "@/common/utils/response.util.js";
import {
  idParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";

const checkRunTags = ["Finance", "Check Runs"];

const checkRunItemParamSchema = z.object({
  id: z.string().uuid("Invalid check run ID"),
  itemId: z.string().uuid("Invalid check run item ID"),
});

export const checkRunRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: checkRunTags,
        summary: "Get Check Runs",
        querystring: paginationQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = paginationQuerySchema.parse(request.query ?? {});

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await CheckRunService.getCheckRuns(tenantId, query)
        : await CheckRunService.getCheckRuns(tenantId, query, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/pending-payables",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: checkRunTags,
        summary: "Get Pending Payables for Check Runs",
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await CheckRunService.getPendingPayables(tenantId)
        : await CheckRunService.getPendingPayables(tenantId, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: checkRunTags,
        summary: "Get a Check Run by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await CheckRunService.getCheckRunById(id, tenantId)
        : await CheckRunService.getCheckRunById(id, tenantId, {
            userId: request.userId,
            userRole: request.userRole,
          });

      if (result.error === "FORBIDDEN") {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          "You do not have access to this check run",
        );
      }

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
      schema: {
        tags: checkRunTags,
        summary: "Create a Check Run",
        body: CreateCheckRunSchema,
      },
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

      if (result.error === "CLOSED_PERIOD") {
        return sendConflict(
          reply,
          "ACCOUNTING_PERIOD_CLOSED",
          result.message || "Accounting period is closed.",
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
      schema: {
        tags: checkRunTags,
        summary: "Add an Item to a Check Run",
        params: idParamSchema,
        body: AddCheckRunItemSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const body = AddCheckRunItemSchema.parse(request.body);

      const result = await CheckRunService.addCheckRunItem(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Check run");
      }

      if (result.error === "INVALID_STATE") {
        return sendConflict(
          reply,
          "INVALID_STATE",
          result.message || "Items can only be added to a draft check run.",
        );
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
      schema: {
        tags: checkRunTags,
        summary: "Approve a Check Run",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await CheckRunService.approveCheckRun(
        id,
        tenantId,
        userId,
        request.userRole,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Check run");
      }

      if (result.error === "INVALID_STATE") {
        return sendConflict(
          reply,
          "INVALID_STATE",
          "Check run must be in draft or review status to be approved.",
        );
      }

      if (
        result.error === "SOD_VIOLATION" ||
        result.error === "APPROVAL_ROLE_REQUIRED"
      ) {
        return sendForbidden(
          reply,
          result.error,
          result.message ||
            "Segregation of duties violation: creator cannot approve their own check run.",
        );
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
      schema: {
        tags: checkRunTags,
        summary: "Process a Check Run",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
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

      if (result.error === "CLOSED_PERIOD") {
        return sendConflict(
          reply,
          "ACCOUNTING_PERIOD_CLOSED",
          result.message || "Accounting period is closed.",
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
      schema: {
        tags: checkRunTags,
        summary: "Clear an Individual Check Run Item",
        params: checkRunItemParamSchema,
      },
    },
    async (request, reply) => {
      const { id, itemId } = checkRunItemParamSchema.parse(request.params);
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
        if (result.error === "CLOSED_PERIOD") {
          return sendConflict(
            reply,
            "ACCOUNTING_PERIOD_CLOSED",
            result.message || "Accounting period is closed.",
          );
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
      schema: {
        tags: checkRunTags,
        summary: "Clear All Items in a Check Run",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await CheckRunService.clearAllCheckRunItems(id, tenantId);

      if ("error" in result) {
        if (result.error === "CLOSED_PERIOD") {
          return sendConflict(
            reply,
            "ACCOUNTING_PERIOD_CLOSED",
            result.message || "Accounting period is closed.",
          );
        }
        return sendNotFound(reply, "Check run");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/items/:itemId",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: checkRunTags,
        summary: "Delete an Item from a Check Run",
        params: checkRunItemParamSchema,
      },
    },
    async (request, reply) => {
      const { id, itemId } = checkRunItemParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await CheckRunService.deleteCheckRunItem(
        id,
        itemId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Check run or item");
      }

      if (result.error === "INVALID_STATE") {
        return sendConflict(
          reply,
          "INVALID_STATE",
          result.message || "Items can only be removed from a draft check run.",
        );
      }

      return sendSuccess(reply, null);
    },
  );
};
