import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";
import {
  createShiftAssignmentSchema,
  updateShiftAssignmentSchema,
  bulkCreateShiftSchema,
} from "@buildtrack/shared";

// Helper function to check if two time ranges overlap
// times are in HH:MM format
function timesOverlap(start1: string, end1: string, start2: string, end2: string) {
  return start1 < end2 && end1 > start2;
}

export const shiftRoutes: FastifyPluginAsync = async (fastify) => {
  // List shifts for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const query = request.query as { startDate?: string; endDate?: string };
    
    const where: Record<string, unknown> = { projectId, tenantId };
    
    if (query.startDate || query.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (query.startDate) dateFilter.gte = new Date(query.startDate);
      if (query.endDate) dateFilter.lte = new Date(query.endDate);
      where.shiftDate = dateFilter;
    }

    const shifts = await fastify.prisma.shiftAssignment.findMany({
      where,
      include: {
        worker: {
          select: {
            id: true,
            name: true,
            role: true,
            trade: true,
          }
        }
      },
      orderBy: [{ shiftDate: "asc" }, { startTime: "asc" }],
    });

    return reply.send({ success: true, data: shifts });
  });

  // List shifts for a worker
  fastify.get("/workers/:workerId", async (request, reply) => {
    const { workerId } = request.params as { workerId: string };
    const tenantId = request.tenantId;

    const query = request.query as { startDate?: string; endDate?: string };
    
    const where: Record<string, unknown> = { workerId, tenantId };
    
    if (query.startDate || query.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (query.startDate) dateFilter.gte = new Date(query.startDate);
      if (query.endDate) dateFilter.lte = new Date(query.endDate);
      where.shiftDate = dateFilter;
    }

    const shifts = await fastify.prisma.shiftAssignment.findMany({
      where,
      include: {
        project: {
          select: {
            id: true,
            name: true,
          }
        }
      },
      orderBy: [{ shiftDate: "asc" }, { startTime: "asc" }],
    });

    return reply.send({ success: true, data: shifts });
  });

  // Create shift assignment
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createShiftAssignmentSchema.parse(request.body);

    // Conflict detection
    const existing = await fastify.prisma.shiftAssignment.findFirst({
      where: {
        workerId: body.workerId,
        shiftDate: new Date(body.shiftDate),
        status: { notIn: ["cancelled"] },
      },
    });

    if (existing) {
      if (timesOverlap(existing.startTime, existing.endTime, body.startTime, body.endTime)) {
        return reply.status(409).send({
          success: false,
          error: { code: "CONFLICT", message: "Worker already assigned during this time" },
        });
      }
    }

    const shift = await fastify.prisma.shiftAssignment.create({
      data: {
        tenantId,
        workerId: body.workerId,
        projectId: body.projectId,
        shiftDate: new Date(body.shiftDate),
        startTime: body.startTime,
        endTime: body.endTime,
        hoursScheduled: body.hoursScheduled,
        shiftType: body.shiftType,
        taskDescription: body.taskDescription,
        status: body.status,
        notes: body.notes,
        createdBy: userId,
      },
      include: {
        worker: true,
        project: { select: { id: true, name: true } },
      }
    });

    return reply.status(201).send({ success: true, data: shift });
  });

  // Update shift
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateShiftAssignmentSchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };
    if (body.shiftDate) {
      updateData.shiftDate = new Date(body.shiftDate);
    }

    // Optional: add conflict detection on update if times changed

    const result = await fastify.prisma.shiftAssignment.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Shift not found" },
      });
    }

    const updated = await fastify.prisma.shiftAssignment.findFirst({
      where: { id },
      include: {
        worker: true,
        project: { select: { id: true, name: true } },
      }
    });
    return reply.send({ success: true, data: updated });
  });

  // Delete shift
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.shiftAssignment.updateMany({
      where: { id, tenantId },
      data: { status: "cancelled" },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Shift not found" },
      });
    }

    return reply.status(204).send();
  });

  // Bulk create
  fastify.post("/bulk", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;
    
    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = bulkCreateShiftSchema.parse(request.body);
    const shiftsToCreate = [];

    for (const workerId of body.workerIds) {
      // Basic conflict detection (skip if conflict)
      const existing = await fastify.prisma.shiftAssignment.findFirst({
        where: {
          workerId,
          shiftDate: new Date(body.shiftDate),
          status: { notIn: ["cancelled"] },
        },
      });

      let skip = false;
      if (existing) {
        if (timesOverlap(existing.startTime, existing.endTime, body.startTime, body.endTime)) {
          skip = true;
        }
      }

      if (!skip) {
        shiftsToCreate.push({
          tenantId,
          workerId,
          projectId: body.projectId,
          shiftDate: new Date(body.shiftDate),
          startTime: body.startTime,
          endTime: body.endTime,
          hoursScheduled: body.hoursScheduled,
          shiftType: body.shiftType,
          taskDescription: body.taskDescription,
          createdBy: userId,
          status: "scheduled",
        });
      }
    }

    if (shiftsToCreate.length > 0) {
      await fastify.prisma.shiftAssignment.createMany({
        data: shiftsToCreate,
      });
    }

    return reply.status(201).send({ success: true, data: { created: shiftsToCreate.length, requested: body.workerIds.length } });
  });
};
