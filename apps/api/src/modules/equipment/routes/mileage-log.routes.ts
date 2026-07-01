import type { FastifyInstance } from "fastify";
import { createMileageLogSchema, updateMileageLogSchema } from "@pillar/shared";
import { z } from "zod";
import * as MileageLogService from "../services/mileage-log.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

export async function mileageLogRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/equipment/:equipmentId",
    {
      preHandler: [requireTenant],
      schema: {
        params: z.object({ equipmentId: z.string().uuid() }),
        querystring: z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          tripType: z.string().optional(),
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
        tripType?: string;
        page: number;
        limit: number;
      };
      const tenantId = request.tenantId!;

      const result = await MileageLogService.getEquipmentMileageLogs(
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

      const result = await MileageLogService.getProjectMileageLogs(
        projectId,
        tenantId,
        query,
      );

      return reply.send(result);
    },
  );

  fastify.get(
    "/summary/yearly",
    {
      preHandler: [requireTenant],
      schema: {
        querystring: z.object({
          year: z.coerce
            .number()
            .int()
            .min(2020)
            .default(new Date().getFullYear()),
        }),
      },
    },
    async (request, reply) => {
      const { year } = request.query as { year: number };
      const tenantId = request.tenantId!;

      const result = await MileageLogService.getYearlyMileageSummary(
        year,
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

      const result = await MileageLogService.getMileageLogById(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Mileage log not found" } });
      }

      return reply.send({ data: result.data });
    },
  );

  fastify.post("/", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const userId = request.userId!;
    const body = createMileageLogSchema.parse(request.body);

    const result = await MileageLogService.createMileageLog({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply
        .status(404)
        .send({ error: { message: "Equipment not found" } });
    }

    if (result.error === "INVALID_MILEAGE") {
      return reply.status(400).send({
        error: { message: "odometerEnd must be greater than odometerStart" },
      });
    }

    return reply.status(201).send({ data: result.data });
  });

  fastify.patch(
    "/:id",
    { preHandler: [requireTenant], schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;
      const body = updateMileageLogSchema.parse(request.body);

      const result = await MileageLogService.updateMileageLog(
        id,
        tenantId,
        body,
      );

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Mileage log not found" } });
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

      const result = await MileageLogService.deleteMileageLog(id, tenantId);

      if (result.error === "NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: { message: "Mileage log not found" } });
      }

      return reply.status(204).send();
    },
  );
}
