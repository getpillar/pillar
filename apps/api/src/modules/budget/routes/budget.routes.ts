import { Role, Permission } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
  successResponseSchema,
  paginatedResponseSchema,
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
import {
  createBudgetItemSchema,
  updateBudgetItemSchema,
  updateThresholdSchema,
  createCostCodeSchema,
  updateCostCodeSchema,
  createBudgetTransferSchema,
  rejectBudgetTransferSchema,
  getBudgetItemsQuerySchema,
  getBudgetTransfersQuerySchema,
  type CreateBudgetItemPayload,
  type UpdateBudgetItemPayload,
  type UpdateThresholdPayload,
  type GetBudgetItemsQuery,
  type GetBudgetTransfersQuery,
} from "@/modules/budget/schemas/budget.schema.js";

export {
  createBudgetItemSchema,
  updateBudgetItemSchema,
  updateThresholdSchema,
  getBudgetItemsQuerySchema,
  getBudgetTransfersQuerySchema,
  type CreateBudgetItemPayload,
  type UpdateBudgetItemPayload,
  type UpdateThresholdPayload,
  type GetBudgetItemsQuery,
  type GetBudgetTransfersQuery,
};

export const budgetRoutes: FastifyPluginAsync = async (fastify) => {
  // --- COST CODES ---
  fastify.get(
    "/cost-codes",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Budget"],
        response: {
          200: successResponseSchema(),
        },
      },
    },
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
        tags: ["Budget"],
        body: createCostCodeSchema,
        response: {
          201: successResponseSchema(),
        },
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
        tags: ["Budget"],
        params: idParamSchema,
        body: updateCostCodeSchema,
        response: {
          200: successResponseSchema(),
        },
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
        tags: ["Budget"],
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
        tags: ["Budget"],
        params: projectIdParamSchema,
        querystring: getBudgetTransfersQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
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
        tags: ["Budget"],
        body: createBudgetTransferSchema,
        response: {
          201: successResponseSchema(),
        },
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
        tags: ["Budget"],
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
        tags: ["Budget"],
        params: idParamSchema,
        body: rejectBudgetTransferSchema,
        response: {
          200: successResponseSchema(),
        },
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
        tags: ["Budget"],
        params: projectIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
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
        tags: ["Budget"],
        params: projectIdParamSchema,
        querystring: getBudgetItemsQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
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
        tags: ["Budget"],
        params: projectIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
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

  fastify.get(
    "/projects/:projectId/summary",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Budget"],
        params: projectIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const result = await BudgetService.getBudgetSummary(projectId, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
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
        tags: ["Budget"],
        body: z.array(createBudgetItemSchema),
        response: {
          201: successResponseSchema(),
          202: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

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
          userId,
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
        tags: ["Budget"],
        body: createBudgetItemSchema,
        response: {
          201: successResponseSchema(),
        },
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

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Budget"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = requireTenantId(request);

      const result = await BudgetService.getBudgetItemById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Budget item");
      }

      return sendSuccess(reply, result.data);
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
        tags: ["Budget"],
        params: idParamSchema,
        body: updateBudgetItemSchema,
        response: {
          200: successResponseSchema(),
        },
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
        tags: ["Budget"],
        params: idParamSchema,
        body: updateThresholdSchema,
        response: {
          200: successResponseSchema(),
        },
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
        tags: ["Budget"],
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
