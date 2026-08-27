import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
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

const createExpenseSchema = z.object({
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

const updateExpenseSchema = z.object({
  budgetItemId: z.string().uuid().optional().nullable(),
  amount: z.number().positive().optional(),
  vendor: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  receiptUrl: z.string().url().optional(),
  expenseDate: z.string().optional(),
});

export const expenseRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const {
        category,
        status,
        startDate,
        endDate,
        page: rawPage = "1",
        limit: rawLimit = "20",
      } = request.query as Record<string, string>;

      const parsedPage = Number(rawPage);
      const parsedLimit = Number(rawLimit);

      if (!Number.isFinite(parsedPage) || !Number.isFinite(parsedLimit)) {
        return sendBadRequest(
          reply,
          "INVALID_PARAMS",
          "page and limit must be valid numbers",
        );
      }

      const page = Math.max(Math.floor(parsedPage), 1);
      const limit = Math.min(Math.max(Math.floor(parsedLimit), 1), 100);

      const result = await ExpenseService.getExpenses(projectId, tenantId, {
        category,
        status,
        startDate,
        endDate,
        page,
        limit,
      });

      return sendSuccess(reply, result);
    },
  );

  fastify.post(
    "/",
    { preHandler: [requireTenant, requireUser, fastify.requireIdempotency] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createExpenseSchema.parse(request.body);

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

  fastify.patch(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateExpenseSchema.parse(request.body);

      const result = await ExpenseService.updateExpense(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ExpenseService.deleteExpense(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense");
      }

      return sendNoContent(reply);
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
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ExpenseService.approveExpense(id, tenantId, userId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense or already processed");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/:id/reject",
    {
      preHandler: [
        requireTenant,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ExpenseService.rejectExpense(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Expense or already processed");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
