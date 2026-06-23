import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import {
  createShiftAssignmentSchema,
  updateShiftAssignmentSchema,
  bulkCreateShiftSchema,
} from "@pillar/shared";
import * as ShiftService from "../services/shift.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

export const shiftRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const query = request.query as { startDate?: string; endDate?: string };

    const result = await ShiftService.getProjectShifts(
      projectId,
      tenantId,
      query,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/workers/:workerId", async (request, reply) => {
    const { workerId } = request.params as { workerId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const query = request.query as { startDate?: string; endDate?: string };

    const result = await ShiftService.getWorkerShifts(
      workerId,
      tenantId,
      query,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = createShiftAssignmentSchema.parse(request.body);

    const result = await ShiftService.createShiftAssignment({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "CONFLICT") {
      return reply.status(409).send({
        success: false,
        error: {
          code: "CONFLICT",
          message: "Worker already assigned during this time",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateShiftAssignmentSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ShiftService.updateShiftAssignment(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Shift not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ShiftService.deleteShiftAssignment(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Shift not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/bulk", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = bulkCreateShiftSchema.parse(request.body);

    const result = await ShiftService.bulkCreateShifts({
      ...body,
      tenantId,
      userId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });
};
