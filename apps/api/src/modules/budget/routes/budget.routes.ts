import {
  Role,
  Permission,
  createCostCodeSchema,
  updateCostCodeSchema,
  createBudgetTransferSchema,
  rejectBudgetTransferSchema,
} from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import { requireRoles, requirePermissions } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import * as BudgetService from "@/modules/budget/services/budget.service.js";
import * as CostCodeService from "@/modules/budget/services/cost-code.service.js";
import * as BudgetTransferService from "@/modules/budget/services/budget-transfer.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendAccepted,
  sendNoContent,
  sendBadRequest,
} from "@/common/utils/response.util.js";
import { bulkImportsQueue } from "@/common/queues.js";

export const createBudgetItemSchema = z.object({
  projectId: z.string().uuid(),
  costCodeId: z.string().uuid().optional().nullable(),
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
export type CreateBudgetItemPayload = z.infer<typeof createBudgetItemSchema>;

export const updateBudgetItemSchema = z.object({
  costCodeId: z.string().uuid().optional().nullable(),
  description: z.string().optional(),
  estimatedCost: z.number().positive().optional(),
  actualCost: z.number().min(0).optional(),
  status: z.enum(["pending", "approved", "paid"]).optional(),
  notes: z.string().optional(),
  dueDate: z.string().optional(),
});
export type UpdateBudgetItemPayload = z.infer<typeof updateBudgetItemSchema>;

export const updateThresholdSchema = z.object({
  alertThreshold: z.number().min(0).max(200),
});
export type UpdateThresholdPayload = z.infer<typeof updateThresholdSchema>;

export const getBudgetItemsQuerySchema = paginationQuerySchema.extend({
  category: z
    .enum([
      "labor",
      "materials",
      "equipment",
      "permits",
      "overhead",
      "subcontractor",
      "contingency",
      "other",
    ])
    .optional(),
  status: z.enum(["pending", "approved", "paid"]).optional(),
});
export type GetBudgetItemsQuery = z.infer<typeof getBudgetItemsQuerySchema>;

export const getBudgetTransfersQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});
export type GetBudgetTransfersQuery = z.infer<
  typeof getBudgetTransfersQuerySchema
>;

export const budgetRoutes: FastifyPluginAsync = async (fastify) => {
  // --- COST CODES ---
  fastify.get(
    "/cost-codes",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const result = await CostCodeService.getCostCodes(tenantId);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/cost-codes",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        body: createCostCodeSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const body = request.body as z.infer<typeof createCostCodeSchema>;

      const result = await CostCodeService.createCostCode({
        ...body,
        tenantId,
      });

      if (result.error === "CODE_EXISTS") {
        return sendBadRequest(
          reply,
          "CODE_EXISTS",
          "A cost code with this code already exists.",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch(
    "/cost-codes/:id",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin]),
      ],
      schema: {
        params: idParamSchema,
        body: updateCostCodeSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = request.body as z.infer<typeof updateCostCodeSchema>;

      const result = await CostCodeService.updateCostCode(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Cost code");
      }

      if (result.error === "CODE_EXISTS") {
        return sendBadRequest(
          reply,
          "CODE_EXISTS",
          "A cost code with this code already exists.",
        );
      }

      if (result.error === "INVALID_PARENT") {
        return sendBadRequest(
          reply,
          "INVALID_PARENT",
          "A cost code cannot be its own parent.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/cost-codes/:id",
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

      const result = await CostCodeService.deleteCostCode(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Cost code");
      }

      if (result.error === "IN_USE" || result.error === "HAS_CHILDREN") {
        return sendBadRequest(
          reply,
          result.error,
          result.message ?? "Cost code cannot be deleted.",
        );
      }

      return sendNoContent(reply);
    },
  );

  // --- BUDGET TRANSFERS ---
  fastify.get(
    "/projects/:projectId/transfers",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
        querystring: getBudgetTransfersQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const query = request.query as GetBudgetTransfersQuery;

      const result = await BudgetTransferService.getProjectBudgetTransfers(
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

  fastify.post(
    "/transfers",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_BUDGET]),
        fastify.requireIdempotency,
      ],
      schema: {
        body: createBudgetTransferSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as z.infer<typeof createBudgetTransferSchema>;

      const result = await BudgetTransferService.createBudgetTransfer({
        ...body,
        tenantId,
        userId,
      });

      if (result.error === "SAME_LINE_ITEM") {
        return sendBadRequest(
          reply,
          "SAME_LINE_ITEM",
          "Source and destination line items must be different.",
        );
      }

      if (result.error === "BUDGET_ITEM_NOT_FOUND") {
        return sendNotFound(reply, "Budget item");
      }

      if (result.error === "INSUFFICIENT_FUNDS") {
        return sendBadRequest(
          reply,
          "INSUFFICIENT_FUNDS",
          "Insufficient funds in source budget line item.",
        );
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/transfers/:id/approve",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_BUDGET]),
      ],
      schema: {
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await BudgetTransferService.approveBudgetTransfer(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Budget transfer");
      }

      if (result.error === "INSUFFICIENT_FUNDS") {
        return sendBadRequest(
          reply,
          "INSUFFICIENT_FUNDS",
          "Insufficient funds in source budget line item.",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/transfers/:id/reject",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_BUDGET]),
      ],
      schema: {
        params: idParamSchema,
        body: rejectBudgetTransferSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = request.body as z.infer<typeof rejectBudgetTransferSchema>;

      const result = await BudgetTransferService.rejectBudgetTransfer(
        id,
        tenantId,
        userId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Budget transfer");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // --- BUDGET ITEMS & ANALYTICS ---
  fastify.get(
    "/projects/:projectId/analytics",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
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
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
        querystring: getBudgetItemsQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);
      const query = request.query as GetBudgetItemsQuery;

      const result = await BudgetService.getBudgetItems(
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
    "/projects/:projectId/burndown",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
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
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_BUDGET]),
        fastify.requireIdempotency,
      ],
      schema: {
        body: z.array(createBudgetItemSchema),
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = request.body as Array<
        z.infer<typeof createBudgetItemSchema>
      >;

      const firstItem = body[0];
      if (!firstItem) {
        return sendCreated(reply, { count: 0 });
      }
      const projectId = firstItem.projectId;

      // Dispatch to background queue for asynchronous processing
      const job = await bulkImportsQueue.add(
        "bulk-import-budget",
        {
          tenantId,
          projectId,
          items: body,
        },
        {
          removeOnComplete: true,
          removeOnFail: { count: 100 },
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
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_BUDGET]),
        fastify.requireIdempotency,
      ],
      schema: {
        body: createBudgetItemSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const body = request.body as z.infer<typeof createBudgetItemSchema>;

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
    {
      preHandler: [
        requireTenant,
        requireUser,
        requirePermissions([Permission.MANAGE_BUDGET]),
      ],
      schema: {
        params: idParamSchema,
        body: updateBudgetItemSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = request.body as z.infer<typeof updateBudgetItemSchema>;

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
        requireUser,
        requirePermissions([Permission.MANAGE_BUDGET]),
      ],
      schema: {
        params: idParamSchema,
        body: updateThresholdSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);
      const body = request.body as z.infer<typeof updateThresholdSchema>;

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

      const result = await BudgetService.deleteBudgetItem(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Budget item");
      }

      return sendNoContent(reply);
    },
  );
};
