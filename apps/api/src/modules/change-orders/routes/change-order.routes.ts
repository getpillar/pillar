import { Role, Permission } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import * as ChangeOrderService from "@/modules/change-orders/services/change-order.service.js";
import {
  createChangeOrderSchema,
  updateChangeOrderSchema,
  addItemSchema,
  rejectSchema,
  approveSchema,
  listProjectChangeOrdersQuerySchema,
  changeOrderItemParamSchema,
  getChangeOrderQuerySchema,
  getChangeOrderItemsQuerySchema,
} from "@/modules/change-orders/schemas/change-order.schema.js";
import { requireRoles, requirePermissions } from "@/plugins/rbac.plugin.js";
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
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

export const changeOrderRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = listProjectChangeOrdersQuerySchema.parse(
        request.query ?? {},
      );

      const result = await ChangeOrderService.getProjectChangeOrders(
        projectId,
        tenantId,
        query,
      );

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );

  fastify.get(
    "/projects/:projectId/budget-variance",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ChangeOrderService.getProjectBudgetVariance(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = getChangeOrderQuerySchema.parse(request.query || {});

      const result = await ChangeOrderService.getChangeOrderById(
        id,
        tenantId,
        query,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Change order");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id/items",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = getChangeOrderItemsQuerySchema.parse(request.query || {});

      const result = await ChangeOrderService.getChangeOrderItems(
        id,
        tenantId,
        query,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Change order");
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
        requirePermissions([Permission.MANAGE_CHANGE_ORDERS]),
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createChangeOrderSchema.parse(request.body);

      const result = await ChangeOrderService.createChangeOrder({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      if (result.error === "INVALID_BUDGET_ITEM") {
        return sendBadRequest(
          reply,
          "INVALID_BUDGET_ITEM",
          "Each linked budget item must belong to this project",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requirePermissions([Permission.MANAGE_CHANGE_ORDERS]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateChangeOrderSchema.parse(request.body);

      const result = await ChangeOrderService.updateChangeOrder(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Change order");
      }

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Only draft or submitted change orders can be edited",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/submit",
    {
      preHandler: [
        requireTenant,
        requirePermissions([Permission.MANAGE_CHANGE_ORDERS]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ChangeOrderService.submitChangeOrder(id, tenantId);

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Change order not found or not in draft status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/approve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_CHANGE_ORDERS]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = approveSchema.parse(request.body ?? {});

      const result = await ChangeOrderService.approveChangeOrder(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Change order not found or not in a reviewable status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/reject",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_CHANGE_ORDERS]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = rejectSchema.parse(request.body);

      const result = await ChangeOrderService.rejectChangeOrder(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Change order not found or not in a reviewable status",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/items",
    {
      preHandler: [
        requireTenant,
        requirePermissions([Permission.MANAGE_CHANGE_ORDERS]),
        fastify.requireIdempotency,
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const body = addItemSchema.parse(request.body);

      const result = await ChangeOrderService.addChangeOrderItem(
        id,
        tenantId,
        body,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Change order not found or cannot be modified",
        );
      }

      if (result.error === "INVALID_BUDGET_ITEM") {
        return sendBadRequest(
          reply,
          "INVALID_BUDGET_ITEM",
          "Budget item must belong to this project",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/items/:itemId",
    { preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])] },
    async (request, reply) => {
      const { id, itemId } = changeOrderItemParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ChangeOrderService.removeChangeOrderItem(
        id,
        itemId,
        tenantId,
      );

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Change order not found or cannot be modified",
        );
      }

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Item");
      }

      return sendNoContent(reply);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ChangeOrderService.deleteChangeOrder(id, tenantId);

      if (result.error === "INVALID_STATE") {
        return sendBadRequest(
          reply,
          "INVALID_STATE",
          "Change order not found or not in draft status",
        );
      }

      return sendNoContent(reply);
    },
  );
};
