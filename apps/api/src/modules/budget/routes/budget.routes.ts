import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import * as BudgetService from "@/modules/budget/services/budget.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendAccepted,
  sendNoContent,
} from "@/common/utils/response.util.js";
import { backgroundQueue } from "@/common/integrations/notifications.js";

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
  fastify.get(
    "/projects/:projectId/analytics",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await BudgetService.getBudgetAnalytics(
        projectId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const query = request.query as Record<string, string>;

      const result = await BudgetService.getBudgetItems(
        projectId,
        tenantId,
        query,
      );

      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/projects/:projectId/burndown",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await BudgetService.getBudgetBurndown(projectId, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result);
    },
  );
  fastify.post(
    "/bulk-import",
    { preHandler: [requireTenant, fastify.requireIdempotency] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = z.array(createBudgetItemSchema).parse(request.body);

      const firstItem = body[0];
      if (!firstItem) {
        return sendCreated(reply, { count: 0 });
      }
      const projectId = firstItem.projectId;

      // Dispatch to background queue for asynchronous processing
      const job = await backgroundQueue.add(
        "bulk-import-budget",
        {
          tenantId,
          projectId,
          items: body,
        },
        {
          removeOnComplete: true,
        },
      );

      return sendAccepted(reply, {
        message: "Bulk import queued for processing",
        jobId: job.id,
        count: body.length,
      });
    },
  );

  fastify.post(
    "/",
    { preHandler: [requireTenant, fastify.requireIdempotency] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = createBudgetItemSchema.parse(request.body);

      const result = await BudgetService.createBudgetItem({
        ...body,
        tenantId,
      });

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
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
      const body = updateBudgetItemSchema.parse(request.body);

      const result = await BudgetService.updateBudgetItem(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Budget item");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/:id/threshold",
    {
      preHandler: [
        requireTenant,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const body = updateThresholdSchema.parse(request.body);

      const result = await BudgetService.updateBudgetThreshold(
        id,
        tenantId,
        body.alertThreshold,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Budget item");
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

      const result = await BudgetService.deleteBudgetItem(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Budget item");
      }

      return sendNoContent(reply);
    },
  );
};
