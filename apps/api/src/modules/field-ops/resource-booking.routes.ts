import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";
import {
  CreateResourceBookingSchema,
  UpdateResourceBookingSchema,
} from "@buildtrack/shared";

export const resourceBookingRoutes: FastifyPluginAsync = async (fastify) => {
  // Get all bookings for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const bookings = await fastify.prisma.resourceBooking.findMany({
      where: { projectId, tenantId },
      include: {
        requestedBy: { select: { id: true, name: true } },
        subcontractor: { select: { id: true, companyName: true } },
      },
      orderBy: { startTime: "asc" },
    });

    return reply.send({ success: true, data: bookings });
  });

  // Create a booking
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = CreateResourceBookingSchema.parse(request.body);

    const project = await fastify.prisma.project.findFirst({
      where: { id: body.projectId, tenantId },
    });
    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    // Default status is 'pending'
    const booking = await fastify.prisma.resourceBooking.create({
      data: {
        tenantId,
        projectId: body.projectId,
        resourceType: body.resourceType,
        title: body.title,
        description: body.description,
        startTime: new Date(body.startTime),
        endTime: new Date(body.endTime),
        status: "pending",
        requestedById: userId,
        subcontractorId: body.subcontractorId,
      },
      include: {
        requestedBy: { select: { id: true, name: true } },
        subcontractor: { select: { id: true, companyName: true } },
      },
    });

    return reply.status(201).send({ success: true, data: booking });
  });

  // Update a booking
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = UpdateResourceBookingSchema.parse(request.body);

    const updateData: Record<string, unknown> = {};
    if (body.resourceType !== undefined) updateData.resourceType = body.resourceType;
    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.status !== undefined) updateData.status = body.status;
    if (body.subcontractorId !== undefined) updateData.subcontractorId = body.subcontractorId;
    if (body.startTime !== undefined) updateData.startTime = new Date(body.startTime);
    if (body.endTime !== undefined) updateData.endTime = new Date(body.endTime);

    const result = await fastify.prisma.resourceBooking.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Booking not found" },
      });
    }

    const updated = await fastify.prisma.resourceBooking.findFirst({
      where: { id },
      include: {
        requestedBy: { select: { id: true, name: true } },
        subcontractor: { select: { id: true, companyName: true } },
      },
    });

    return reply.send({ success: true, data: updated });
  });

  // Delete a booking
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.resourceBooking.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Booking not found" },
      });
    }

    return reply.status(204).send();
  });
};
