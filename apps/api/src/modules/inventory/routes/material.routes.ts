import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";
import {
  Role,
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

const materialListQuerySchema = paginationQuerySchema.extend({
  category: z.string().optional(),
  status: z.string().optional(),
});

export const materialRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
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
    { preHandler: [requireTenant] },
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
    { preHandler: [requireTenant] },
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
    { preHandler: [requireTenant] },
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
    { preHandler: [requireTenant] },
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
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const data = createMaterialItemSchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const createdBy = requireUserId(request);

      const result = await MaterialService.createMaterial({
        ...data,
        tenantId,
        createdBy,
      });

      return sendCreated(reply, result.data);
    },
  );

  fastify.patch<{ Body: UpdateMaterialItemInput }>(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const data = updateMaterialItemSchema.parse(request.body);
      const tenantId = requireTenantId(request);

      const result = await MaterialService.updateMaterial(id, tenantId, data);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Material");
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

      const result = await MaterialService.deleteMaterial(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Material");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post<{
    Body: CreateMaterialTransactionInput;
  }>(
    "/:id/transactions",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const body = createMaterialTransactionSchema.parse(request.body);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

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
    },
  );

  fastify.get(
    "/:id/transactions",
    { preHandler: [requireTenant] },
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
