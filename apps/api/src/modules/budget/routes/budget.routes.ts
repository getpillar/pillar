import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import * as BudgetService from "../services/budget.service.js";

const createBudgetItemSchema = z.object({
  projectId: z.string().uuid(),
  category: z.enum([
    "labor",
    "materials",
    "equipment",
    "permits",
    "overhead",
    "subcontractor",
    "contingency",
    "other",
  ]),
  description: z.string().min(1),
  estimatedCost: z.number().positive(),
  notes: z.string().optional(),
  dueDate: z.string().optional(),
  alertThreshold: z.number().min(0).max(100).optional(),
});

const updateBudgetItemSchema = z.object({
  description: z.string().optional(),
  estimatedCost: z.number().positive().optional(),
  actualCost: z.number().min(0).optional(),
  status: z.enum(["pending", "approved", "paid"]).optional(),
  notes: z.string().optional(),
  dueDate: z.string().optional(),
});

const updateThresholdSchema = z.object({
  alertThreshold: z.number().min(0).max(200),
});

export const budgetRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId/analytics", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await BudgetService.getBudgetAnalytics(projectId, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const query = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await BudgetService.getBudgetItems(
      projectId,
      tenantId,
      query,
    );

    return reply.send({ success: true, ...result });
  });

  fastify.get("/projects/:projectId/burndown", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await BudgetService.getBudgetBurndown(projectId, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.send({ success: true, ...result });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createBudgetItemSchema.parse(request.body);

    const result = await BudgetService.createBudgetItem({
      ...body,
      tenantId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateBudgetItemSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await BudgetService.updateBudgetItem(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Budget item not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.patch(
    "/:id/threshold",
    { preHandler: requireRoles(["owner", "admin", "manager"]) },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = request.tenantId;
      const body = updateThresholdSchema.parse(request.body);

      if (!tenantId) {
        return reply.status(400).send({
          success: false,
          error: { code: "NO_TENANT", message: "Tenant context required" },
        });
      }

      const result = await BudgetService.updateBudgetThreshold(
        id,
        tenantId,
        body.alertThreshold,
      );

      if (result.error === "NOT_FOUND") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Budget item not found" },
        });
      }

      return reply.send({ success: true, data: result.data });
    },
  );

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

    const result = await BudgetService.deleteBudgetItem(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Budget item not found" },
      });
    }

    return reply.status(204).send();
  });
};
