import { FastifyPluginAsync } from "fastify";
import {
  createMaterialItemSchema,
  updateMaterialItemSchema,
  createMaterialTransactionSchema,
  CreateMaterialItemInput,
  UpdateMaterialItemInput,
  CreateMaterialTransactionInput,
} from "@pillar/shared";
import * as MaterialService from "../services/material.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

export const materialRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{
    Params: { projectId: string };
    Querystring: { category?: string; status?: string };
  }>("/projects/:projectId", async (request, reply) => {
    const { projectId } = request.params;
    const { category, status } = request.query;
    const tenantId = request.tenantId as string;

    const result = await MaterialService.getProjectMaterials(
      projectId,
      tenantId,
      { category, status },
    );

    return reply.send({ data: result.data });
  });

  fastify.get<{ Params: { projectId: string } }>(
    "/projects/:projectId/summary",
    async (request, reply) => {
      const { projectId } = request.params;
      const tenantId = request.tenantId as string;

      const result = await MaterialService.getInventorySummary(
        projectId,
        tenantId,
      );

      return reply.send({ data: result.data });
    },
  );

  fastify.get<{ Params: { projectId: string } }>(
    "/projects/:projectId/reorder-alerts",
    async (request, reply) => {
      const { projectId } = request.params;
      const tenantId = request.tenantId as string;

      const result = await MaterialService.getReorderAlerts(
        projectId,
        tenantId,
      );

      return reply.send({ data: result.data });
    },
  );

  fastify.get<{ Params: { qrCode: string } }>(
    "/scan/:qrCode",
    async (request, reply) => {
      const { qrCode } = request.params;
      const tenantId = request.tenantId as string;

      const result = await MaterialService.getMaterialByQrCode(
        qrCode,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Material not found" } });
      }

      return reply.send({ data: result.data });
    },
  );

  fastify.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const { id } = request.params;
    const tenantId = request.tenantId as string;

    const result = await MaterialService.getMaterialById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply
        .status(404)
        .send({ error: { message: "Material not found" } });
    }

    return reply.send({ data: result.data });
  });

  fastify.post<{ Body: CreateMaterialItemInput }>(
    "/",
    async (request, reply) => {
      const data = createMaterialItemSchema.parse(request.body);
      const tenantId = request.tenantId as string;
      const createdBy = request.userId as string;

      const result = await MaterialService.createMaterial({
        ...data,
        tenantId,
        createdBy,
      });

      return reply.status(201).send({ data: result.data });
    },
  );

  fastify.patch<{ Params: { id: string }; Body: UpdateMaterialItemInput }>(
    "/:id",
    async (request, reply) => {
      const { id } = request.params;
      const data = updateMaterialItemSchema.parse(request.body);
      const tenantId = request.tenantId as string;

      const result = await MaterialService.updateMaterial(id, tenantId, data);

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Material not found" } });
      }

      return reply.send({ data: result.data });
    },
  );

  fastify.delete<{ Params: { id: string } }>(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
      const { id } = request.params;
      const tenantId = request.tenantId as string;

      const result = await MaterialService.deleteMaterial(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Material not found" } });
      }

      return reply.status(204).send();
    },
  );

  fastify.post<{
    Params: { id: string };
    Body: CreateMaterialTransactionInput;
  }>("/:id/transactions", async (request, reply) => {
    const { id } = request.params;
    const body = createMaterialTransactionSchema.parse(request.body);
    const tenantId = request.tenantId as string;
    const userId = request.userId as string;

    const result = await MaterialService.logMaterialTransaction(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply
        .status(404)
        .send({ error: { message: "Material not found" } });
    }

    return reply.status(201).send({ data: result.data });
  });

  fastify.get<{ Params: { id: string } }>(
    "/:id/transactions",
    async (request, reply) => {
      const { id } = request.params;
      const tenantId = request.tenantId as string;

      const result = await MaterialService.getMaterialTransactions(
        id,
        tenantId,
      );

      return reply.send({ data: result.data });
    },
  );
};
