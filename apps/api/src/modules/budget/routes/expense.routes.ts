import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import * as ExpenseService from "../services/expense.service.js";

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
  amount: z.number().positive().optional(),
  vendor: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  receiptUrl: z.string().url().optional(),
});

export const expenseRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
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
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_PARAMS",
          message: "page and limit must be valid numbers",
        },
      });
    }

    const page = Math.max(Math.floor(parsedPage), 1);
    const limit = Math.min(Math.max(Math.floor(parsedLimit), 1), 100);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ExpenseService.getExpenses(projectId, tenantId, {
      category,
      status,
      startDate,
      endDate,
      page,
      limit,
    });

    return reply.send({ success: true, ...result });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = createExpenseSchema.parse(request.body);

    const result = await ExpenseService.createExpense({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    if (result.error === "INVALID_BUDGET_ITEM") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_BUDGET_ITEM",
          message: "Budget item does not belong to this project",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateExpenseSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ExpenseService.updateExpense(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Expense not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ExpenseService.deleteExpense(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Expense not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post(
    "/:id/approve",
    { preHandler: requireRoles(["owner", "admin", "manager"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const result = await ExpenseService.approveExpense(id, tenantId, userId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Expense not found or already processed",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post(
    "/:id/reject",
    { preHandler: requireRoles(["owner", "admin", "manager"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ExpenseService.rejectExpense(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Expense not found or already processed",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
