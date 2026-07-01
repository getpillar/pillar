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
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

export const shiftRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", { preHandler: [requireTenant] }, async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const query = request.query as { startDate?: string; endDate?: string };

    const result = await ShiftService.getProjectShifts(
      projectId,
      tenantId,
      query,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/workers/:workerId", { preHandler: [requireTenant] }, async (request, reply) => {
    const { workerId } = request.params as { workerId: string };
    const tenantId = request.tenantId!;

    const query = request.query as { startDate?: string; endDate?: string };

    const result = await ShiftService.getWorkerShifts(
      workerId,
      tenantId,
      query,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const userId = request.userId!;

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

  fastify.patch("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const body = updateShiftAssignmentSchema.parse(request.body);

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
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await ShiftService.deleteShiftAssignment(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Shift not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/bulk", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const userId = request.userId!;

    const body = bulkCreateShiftSchema.parse(request.body);

    const result = await ShiftService.bulkCreateShifts({
      ...body,
      tenantId,
      userId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });
};
