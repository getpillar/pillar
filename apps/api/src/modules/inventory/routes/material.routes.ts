import { FastifyPluginAsync } from "fastify";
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

export const materialRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{
    Params: { projectId: string };
    Querystring: { category?: string; status?: string };
  }>(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params;
      const { category, status } = request.query;
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getProjectMaterials(
        projectId,
        tenantId,
        { category, status },
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get<{ Params: { projectId: string } }>(
    "/projects/:projectId/summary",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params;
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getInventorySummary(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get<{ Params: { projectId: string } }>(
    "/projects/:projectId/reorder-alerts",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params;
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getReorderAlerts(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get<{ Params: { qrCode: string } }>(
    "/scan/:qrCode",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { qrCode } = request.params;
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

  fastify.get<{ Params: { id: string } }>(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params;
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

  fastify.patch<{ Params: { id: string }; Body: UpdateMaterialItemInput }>(
    "/:id",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params;
      const data = updateMaterialItemSchema.parse(request.body);
      const tenantId = requireTenantId(request);

      const result = await MaterialService.updateMaterial(id, tenantId, data);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Material");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete<{ Params: { id: string } }>(
    "/:id",
    { preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])] },
    async (request, reply) => {
      const { id } = request.params;
      const tenantId = requireTenantId(request);

      const result = await MaterialService.deleteMaterial(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Material");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post<{
    Params: { id: string };
    Body: CreateMaterialTransactionInput;
  }>(
    "/:id/transactions",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const { id } = request.params;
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

  fastify.get<{ Params: { id: string } }>(
    "/:id/transactions",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { id } = request.params;
      const tenantId = requireTenantId(request);

      const result = await MaterialService.getMaterialTransactions(
        id,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );
};
