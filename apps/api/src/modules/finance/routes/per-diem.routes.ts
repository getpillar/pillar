import type { FastifyPluginAsync } from "fastify";
import {
  CalculatePerDiemSchema,
  CreatePerDiemRecordSchema,
} from "@pillar/shared";
import * as PerDiemService from "../services/per-diem.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

export const perDiemRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/rates/:zipCode", async (request, reply) => {
    const { zipCode } = request.params as { zipCode: string };
    const result = await PerDiemService.getGsaRates(zipCode);
    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/calculate", async (request, reply) => {
    const data = CalculatePerDiemSchema.parse(request.body);

    const result = await PerDiemService.calculatePerDiem(data);

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "BAD_REQUEST",
          message: "End date must be after start date",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/project/:projectId", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PerDiemService.getProjectPerDiemRecords(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = CreatePerDiemRecordSchema.parse(request.body);

    const result = await PerDiemService.createPerDiemRecord({
      ...body,
      tenantId,
      userId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/submit", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PerDiemService.submitPerDiemRecord(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Per diem record not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/approve", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const result = await PerDiemService.approvePerDiemRecord(
      id,
      tenantId,
      userId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Per diem record not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PerDiemService.deletePerDiemRecord(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Per diem record not found" },
      });
    }

    return reply.status(204).send();
  });
};
