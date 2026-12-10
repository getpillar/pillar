import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
  successResponseSchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import * as ExpenseService from "@/modules/budget/services/expense.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendConflict,
  sendForbidden,
  sendNoContent,
} from "@/common/utils/response.util.js";
import {
  createExpenseSchema,
  updateExpenseSchema,
  transitionStatusSchema,
  getExpensesQuerySchema,
  getProjectExpensesQuerySchema,
  type CreateExpensePayload,
  type UpdateExpensePayload,
  type TransitionStatusPayload,
  type GetExpensesQuery,
  type GetProjectExpensesQuery,
} from "@/modules/budget/schemas/expense.schema.js";

export {
  createExpenseSchema,
  updateExpenseSchema,
  transitionStatusSchema,
  getExpensesQuerySchema,
  getProjectExpensesQuerySchema,
  type CreateExpensePayload,
  type UpdateExpensePayload,
  type TransitionStatusPayload,
  type GetExpensesQuery,
  type GetProjectExpensesQuery,
};

export const expenseRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. List expenses across tenant (with optional projectId filter)
  fastify.get(
    "/",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Expenses"],
        querystring: getExpensesQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as GetExpensesQuery;

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await ExpenseService.getExpenses(query.projectId, tenantId, query)
        : await ExpenseService.getExpenses(query.projectId, tenantId, query, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );

  // 1b. List expenses specifically for a project
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Expenses"],
        params: projectIdParamSchema,
        querystring: getProjectExpensesQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const query = request.query as GetProjectExpensesQuery;

      const result = await ExpenseService.getExpenses(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  // 2. Get single expense
  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Expenses"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await ExpenseService.getExpenseById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 3. Create an expense (defaults to 'pending' status)
  fastify.post(
    "/",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
        fastify.requireIdempotency,
      ],
      schema: {
        tags: ["Expenses"],
        body: createExpenseSchema,
        response: {
          201: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as CreateExpensePayload;

      const result = await ExpenseService.createExpense({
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
          "Budget item does not belong to this project",
        );
      }

      if (result.error === "CLOSED_PERIOD") {
        return sendConflict(
          reply,
          "ACCOUNTING_PERIOD_CLOSED",
          result.message || "Accounting period is closed",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  // 4. Update an expense (only allowed if status is 'pending')
  fastify.patch(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager, Role.Member]),
      ],
      schema: {
        tags: ["Expenses"],
        params: idParamSchema,
        body: updateExpenseSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = request.body as UpdateExpensePayload;

      const result = await ExpenseService.updateExpense(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense");
      }

      if (result.error === "IMMUTABLE_EXPENSE") {
        return sendBadRequest(
          reply,
          "IMMUTABLE_EXPENSE",
          result.message ||
            "Cannot modify an expense that has already been approved or rejected",
        );
      }

      if (result.error === "INVALID_BUDGET_ITEM") {
        return sendBadRequest(
          reply,
          "INVALID_BUDGET_ITEM",
          "Budget item does not belong to this project",
        );
      }

      if (result.error === "CLOSED_PERIOD") {
        return sendConflict(
          reply,
          "ACCOUNTING_PERIOD_CLOSED",
          result.message || "Accounting period is closed",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 5. Delete an expense
  fastify.delete(
    "/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        tags: ["Expenses"],
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await ExpenseService.deleteExpense(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense");
      }

      return sendNoContent(reply);
    },
  );

  // 6. Approve an expense (pending -> approved with audit trail)
  fastify.post(
    "/:id/approve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["Expenses"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ExpenseService.approveExpense(
        id,
        tenantId,
        userId,
        request.userRole,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense");
      }

      if (result.error === "INVALID_TRANSITION") {
        return sendBadRequest(
          reply,
          "INVALID_TRANSITION",
          result.message || "Invalid status transition for expense",
        );
      }

      if (result.error === "BUDGET_ITEM_DELETED") {
        return sendBadRequest(
          reply,
          "BUDGET_ITEM_DELETED",
          result.message ||
            "Cannot approve expense: assigned budget item was deleted",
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
            "Segregation of duties violation: creator cannot approve their own expense.",
        );
      }

      if (result.error === "CLOSED_PERIOD") {
        return sendConflict(
          reply,
          "ACCOUNTING_PERIOD_CLOSED",
          result.message || "Accounting period is closed",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 7. Reject an expense (pending -> rejected)
  fastify.post(
    "/:id/reject",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["Expenses"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ExpenseService.rejectExpense(id, tenantId, userId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense");
      }

      if (result.error === "INVALID_TRANSITION") {
        return sendBadRequest(
          reply,
          "INVALID_TRANSITION",
          result.message || "Invalid status transition for expense",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 8. General status transition endpoint
  fastify.post(
    "/:id/status",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: ["Expenses"],
        params: idParamSchema,
        body: transitionStatusSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { status } = request.body as TransitionStatusPayload;

      const result = await ExpenseService.transitionExpenseStatus(
        id,
        tenantId,
        status,
        userId,
        request.userRole,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense");
      }

      if (result.error === "INVALID_TRANSITION") {
        return sendBadRequest(
          reply,
          "INVALID_TRANSITION",
          result.message || "Invalid status transition",
        );
      }

      if (result.error === "BUDGET_ITEM_DELETED") {
        return sendBadRequest(
          reply,
          "BUDGET_ITEM_DELETED",
          result.message ||
            "Cannot approve expense: assigned budget item was deleted",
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
            "Segregation of duties violation: creator cannot approve their own expense.",
        );
      }

      if (result.error === "CLOSED_PERIOD") {
        return sendConflict(
          reply,
          "ACCOUNTING_PERIOD_CLOSED",
          result.message || "Accounting period is closed",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );
};
