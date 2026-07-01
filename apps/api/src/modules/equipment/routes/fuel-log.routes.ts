import type { FastifyInstance } from "fastify";
import { createFuelLogSchema, updateFuelLogSchema } from "@pillar/shared";
import { z } from "zod";
import * as FuelLogService from "../services/fuel-log.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

export async function fuelLogRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/equipment/:equipmentId",
    {
      preHandler: [requireTenant],
      schema: {
        params: z.object({ equipmentId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          fuelType: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(20),
        }),
      },
    },
    async (request, reply) => {
      const { equipmentId } = request.params as { equipmentId: string };
      const query = request.query as {
        from?: string;
        to?: string;
        fuelType?: string;
        page: number;
        limit: number;
      };
      const tenantId = request.tenantId!;

      const result = await FuelLogService.getEquipmentFuelLogs(
        equipmentId,
        tenantId,
        query,
      );

      return reply.send(result);
    },
  );

  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        params: z.object({ projectId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const query = request.query as {
        from?: string;
        to?: string;
        page: number;
        limit: number;
      };
      const tenantId = request.tenantId!;

      const result = await FuelLogService.getProjectFuelLogs(
        projectId,
        tenantId,
        query,
      );

      return reply.send(result);
    },
  );

  fastify.get(
    "/summary/equipment/:equipmentId",
    {
      preHandler: [requireTenant],
      schema: { params: z.object({ equipmentId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { equipmentId } = request.params as { equipmentId: string };
      const tenantId = request.tenantId!;

      const result = await FuelLogService.getEquipmentFuelSummary(
        equipmentId,
        tenantId,
      );

      return reply.send(result);
    },
  );

  fastify.get(
    "/summary/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: { params: z.object({ projectId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = request.tenantId!;

      const result = await FuelLogService.getProjectFuelSummary(
        projectId,
        tenantId,
      );

      return reply.send(result);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [requireTenant], schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;

      const result = await FuelLogService.getFuelLogById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Fuel log not found" } });
      }

      return reply.send({ data: result.data });
    },
  );

  fastify.post("/", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const userId = request.userId!;
    const body = createFuelLogSchema.parse(request.body);

    const result = await FuelLogService.createFuelLog({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply
        .status(404)
        .send({ error: { message: "Equipment not found" } });
    }

    return reply.status(201).send({ data: result.data });
  });

  fastify.patch(
    "/:id",
    { preHandler: [requireTenant], schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;
      const body = updateFuelLogSchema.parse(request.body);

      const result = await FuelLogService.updateFuelLog(id, tenantId, body);

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Fuel log not found" } });
      }

      return reply.send({ data: result.data });
    },
  );

  fastify.delete(
    "/:id",
    {
      schema: { params: z.object({ id: z.string().uuid() }) },
      preHandler: [requireTenant, requireRoles(["owner", "admin"])],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;

      const result = await FuelLogService.deleteFuelLog(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Fuel log not found" } });
      }

      return reply.status(204).send();
    },
  );
}
