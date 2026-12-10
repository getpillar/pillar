import { Role, Permission } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
  successResponseSchema,
  paginatedResponseSchema,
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
  sendConflict,
  sendForbidden,
  sendNoContent,
} from "@/common/utils/response.util.js";

export const changeOrderRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Change Orders"],
        params: projectIdParamSchema,
        querystring: listProjectChangeOrdersQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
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
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Change Orders"],
        params: projectIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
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
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Change Orders"],
        params: idParamSchema,
        querystring: getChangeOrderQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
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
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Change Orders"],
        params: idParamSchema,
        querystring: getChangeOrderItemsQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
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
      schema: {
        tags: ["Change Orders"],
        body: createChangeOrderSchema,
        response: {
          201: successResponseSchema(),
        },
      },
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

      if (result.error === "INVALID_SUBCONTRACTOR") {
        return sendBadRequest(
          reply,
          "INVALID_SUBCONTRACTOR",
          "Subcontractor not found in this organization",
        );
      }

      request.log.info(
        {
          tenantId,
          userId,
          projectId: body.projectId,
          changeOrderId: result.data?.id,
        },
        "[ChangeOrders] Change order created",
      );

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
      schema: {
        tags: ["Change Orders"],
        params: idParamSchema,
        body: updateChangeOrderSchema,
        response: {
          200: successResponseSchema(),
        },
      },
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

      if (result.error === "INVALID_SUBCONTRACTOR") {
        return sendBadRequest(
          reply,
          "INVALID_SUBCONTRACTOR",
          "Subcontractor not found in this organization",
        );
      }

      request.log.info(
        { tenantId, changeOrderId: id },
        "[ChangeOrders] Change order updated",
      );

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
      schema: {
        tags: ["Change Orders"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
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

      request.log.info(
        { tenantId, changeOrderId: id },
        "[ChangeOrders] Change order submitted for review",
      );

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
      schema: {
        tags: ["Change Orders"],
        params: idParamSchema,
        body: approveSchema,
        response: {
          200: successResponseSchema(),
        },
      },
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
        request.userRole,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Change order");
      }

      if (result.error === "CONFLICT") {
        return sendConflict(
          reply,
          "CONFLICT",
          result.message ||
            "Change order is not in a reviewable status or was already processed",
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
            "Segregation of duties violation: requester cannot approve their own change order.",
        );
      }

      request.log.info(
        { tenantId, userId, changeOrderId: id },
        "[ChangeOrders] Change order approved",
      );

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
      schema: {
        tags: ["Change Orders"],
        params: idParamSchema,
        body: rejectSchema,
        response: {
          200: successResponseSchema(),
        },
      },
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

      request.log.info(
        { tenantId, userId, changeOrderId: id, reason: body.reason },
        "[ChangeOrders] Change order rejected",
      );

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
      schema: {
        tags: ["Change Orders"],
        params: idParamSchema,
        body: addItemSchema,
        response: {
          201: successResponseSchema(),
        },
      },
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

      request.log.info(
        { tenantId, changeOrderId: id, itemId: result.data.id },
        "[ChangeOrders] Item added to change order",
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.delete(
    "/:id/items/:itemId",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: ["Change Orders"],
        params: changeOrderItemParamSchema,
      },
    },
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

      request.log.info(
        { tenantId, changeOrderId: id, itemId },
        "[ChangeOrders] Item removed from change order",
      );

      return sendNoContent(reply);
    },
  );

  fastify.delete(
    "/:id",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: ["Change Orders"],
        params: idParamSchema,
      },
    },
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

      request.log.info(
        { tenantId, changeOrderId: id },
        "[ChangeOrders] Change order deleted",
      );

      return sendNoContent(reply);
    },
  );
};
