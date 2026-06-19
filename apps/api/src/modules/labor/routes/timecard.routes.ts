import type { FastifyPluginAsync } from "fastify";
import { projectIdParamSchema } from "../../../common/schemas/common.schema.js";
import { clockInSchema, clockOutSchema } from "@pillar/shared";
import * as TimecardService from "../services/timecard.service.js";

export const timecardRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post("/clock-in", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = clockInSchema.parse(request.body);

    const result = await TimecardService.clockIn({
      ...body,
      tenantId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: { code: "BAD_REQUEST", message: "Already clocked in" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/clock-out/:entryId", async (request, reply) => {
    const { entryId } = request.params as { entryId: string };
    const body = clockOutSchema.parse(request.body);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimecardService.clockOut({
      ...body,
      entryId,
      tenantId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Entry not found" },
      });
    }

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: { code: "BAD_REQUEST", message: "Already clocked out" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimecardService.getProjectTimecards(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/summary/weekly", async (request, reply) => {
    const tenantId = request.tenantId;
    const query = request.query as { projectId?: string };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await TimecardService.getWeeklySummary(tenantId, query);

    return reply.send({ success: true, data: result.data });
  });
};
