import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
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
  sendNoContent,
} from "@/common/utils/response.util.js";

export const createExpenseSchema = z.object({
  projectId: z.string().uuid(),
  budgetItemId: z.string().uuid().optional(),
  amount: z.number().positive(),
  currency: z.string().length(3).optional(),
  vendor: z.string().optional(),
  description: z.string().min(1),
  category: z.enum([
    "labor",
    "materials",
    "equipment",
    "permits",
    "overhead",
    "subcontractor",
    "travel",
    "other",
  ]),
  receiptUrl: z.string().url().optional(),
  expenseDate: z.string(),
});
export type CreateExpensePayload = z.infer<typeof createExpenseSchema>;

export const updateExpenseSchema = z.object({
  budgetItemId: z.string().uuid().optional().nullable(),
  amount: z.number().positive().optional(),
  vendor: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  receiptUrl: z.string().url().optional(),
  expenseDate: z.string().optional(),
});
export type UpdateExpensePayload = z.infer<typeof updateExpenseSchema>;

export const transitionStatusSchema = z.object({
  status: z.enum(["approved", "rejected", "pending"]),
});
export type TransitionStatusPayload = z.infer<typeof transitionStatusSchema>;

export const getExpensesQuerySchema = paginationQuerySchema.extend({
  projectId: z.string().uuid().optional(),
  category: z.string().optional(),
  status: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});
export type GetExpensesQuery = z.infer<typeof getExpensesQuerySchema>;

export const getProjectExpensesQuerySchema = paginationQuerySchema.extend({
  category: z.string().optional(),
  status: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});
export type GetProjectExpensesQuery = z.infer<
  typeof getProjectExpensesQuerySchema
>;

export const expenseRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. List expenses across tenant (with optional projectId filter)
  fastify.get(
    "/",
    {
      preHandler: [requireTenant],
      schema: {
        querystring: getExpensesQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as GetExpensesQuery;

      const result = await ExpenseService.getExpenses(
        query.projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  // 1b. List expenses specifically for a project
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
        querystring: getProjectExpensesQuerySchema,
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
        params: idParamSchema,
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
        body: createExpenseSchema,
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
        params: idParamSchema,
        body: updateExpenseSchema,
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
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ExpenseService.approveExpense(id, tenantId, userId);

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
        params: idParamSchema,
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
        params: idParamSchema,
        body: transitionStatusSchema,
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

      return sendSuccess(reply, result.data);
    },
  );
};
