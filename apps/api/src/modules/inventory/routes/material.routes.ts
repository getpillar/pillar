import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import {
  Role,
  materialItemSchema,
  createMaterialItemSchema,
  updateMaterialItemSchema,
  createMaterialTransactionSchema,
  CreateMaterialItemInput,
  UpdateMaterialItemInput,
  CreateMaterialTransactionInput,
} from "@pillar/shared";
import * as MaterialService from "@/modules/inventory/services/material.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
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
  sendNoContent,
} from "@/common/utils/response.util.js";

const qrCodeParamSchema = z.object({
  qrCode: z.string().trim().min(1, "QR code is required").max(255),
});

export const materialStatusSchema = materialItemSchema.shape.status;
export type MaterialStatus = z.infer<typeof materialStatusSchema>;

export const materialListQuerySchema = paginationQuerySchema.extend({
  category: z.string().trim().min(1).max(100).optional(),
  status: materialStatusSchema.optional(),
});
export type MaterialListQuery = z.infer<typeof materialListQuerySchema>;

const materialTags = ["Inventory", "Materials"];

export const materialRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        tags: materialTags,
        summary: "List project materials with pagination and filters",
        params: projectIdParamSchema,
        querystring: materialListQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const query = materialListQuerySchema.parse(request.query ?? {});
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getProjectMaterials(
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
    "/projects/:projectId/summary",
    {
      preHandler: [requireTenant],
      schema: {
        tags: materialTags,
        summary: "Get inventory summary for a project",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getInventorySummary(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/reorder-alerts",
    {
      preHandler: [requireTenant],
      schema: {
        tags: materialTags,
        summary: "Get reorder alerts for a project",
        params: projectIdParamSchema,
        querystring: paginationQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const query = paginationQuerySchema.parse(request.query ?? {});
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getReorderAlerts(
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
    "/scan/:qrCode",
    {
      preHandler: [requireTenant],
      schema: {
        tags: materialTags,
        summary: "Get material by QR code",
        params: qrCodeParamSchema,
      },
    },
    async (request, reply) => {
      const { qrCode } = qrCodeParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getMaterialByQrCode(
        qrCode,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Material");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/:id",
    {
      preHandler: [requireTenant],
      schema: {
        tags: materialTags,
        summary: "Get material details by ID",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getMaterialById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Material");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post<{ Body: CreateMaterialItemInput }>(
    "/",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: materialTags,
        summary: "Create a new material item",
        body: createMaterialItemSchema,
      },
    },
    async (request, reply) => {
      const data = createMaterialItemSchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const createdBy = requireUserId(request);

      try {
        const result = await MaterialService.createMaterial({
          ...data,
          tenantId,
          createdBy,
        });

        return sendCreated(reply, result.data);
      } catch (error) {
        request.log.error(
          {
            err: error,
            tenantId,
            createdBy,
            projectId: data.projectId,
            sku: data.sku,
            name: data.name,
          },
          "Failed to create material item",
        );
        throw error;
      }
    },
  );

  fastify.patch<{ Body: UpdateMaterialItemInput }>(
    "/:id",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: materialTags,
        summary: "Update a material item",
        params: idParamSchema,
        body: updateMaterialItemSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const data = updateMaterialItemSchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      try {
        const result = await MaterialService.updateMaterial(
          id,
          tenantId,
          data,
          userId,
        );

        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Material");
        }

        return sendSuccess(reply, result.data);
      } catch (error) {
        request.log.error(
          {
            err: error,
            materialId: id,
            tenantId,
            userId,
          },
          "Failed to update material item",
        );
        throw error;
      }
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
        tags: materialTags,
        summary: "Delete a material item",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      try {
        const result = await MaterialService.deleteMaterial(
          id,
          tenantId,
          userId,
        );

        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Material");
        }

        return sendNoContent(reply);
      } catch (error) {
        request.log.error(
          {
            err: error,
            materialId: id,
            tenantId,
            userId,
          },
          "Failed to delete material item",
        );
        throw error;
      }
    },
  );

  fastify.post<{
    Body: CreateMaterialTransactionInput;
  }>(
    "/:id/transactions",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: materialTags,
        summary: "Log a material transaction",
        params: idParamSchema,
        body: createMaterialTransactionSchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const body = createMaterialTransactionSchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      try {
        const result = await MaterialService.logMaterialTransaction(
          id,
          tenantId,
          userId,
          body,
        );

        if (result.error === "NOT_FOUND") {
          return sendNotFound(reply, "Material");
        }

        return sendCreated(reply, result.data);
      } catch (error) {
        request.log.error(
          {
            err: error,
            materialId: id,
            tenantId,
            userId,
            transactionType: body.transactionType,
            quantity: body.quantity,
          },
          "Failed to log material transaction",
        );
        throw error;
      }
    },
  );

  fastify.get(
    "/:id/transactions",
    {
      preHandler: [requireTenant],
      schema: {
        tags: materialTags,
        summary: "Get transactions for a material item",
        params: idParamSchema,
        querystring: paginationQuerySchema,
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const query = paginationQuerySchema.parse(request.query ?? {});
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getMaterialTransactions(
        id,
        tenantId,
        query,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Material");
      }

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    },
  );
};
