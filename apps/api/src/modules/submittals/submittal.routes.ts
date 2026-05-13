import type { FastifyPluginAsync } from "fastify";

import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";
import {
  createSubmittalSchema,
  updateSubmittalSchema,
} from "@buildtrack/shared";

export const submittalRoutes: FastifyPluginAsync = async (fastify) => {
  // List submittals for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const submittals = await fastify.prisma.submittal.findMany({
      where: {
        projectId,
        tenantId,
      },
      include: {
        assignedTo: { select: { id: true, name: true, avatarUrl: true } },
        creator: { select: { id: true, name: true, avatarUrl: true } },
        reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
        attachments: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return reply.send({
      success: true,
      data: submittals,
    });
  });

  // Get single submittal
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const submittal = await fastify.prisma.submittal.findFirst({
      where: { id, tenantId },
      include: {
        project: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true, avatarUrl: true } },
        creator: { select: { id: true, name: true, avatarUrl: true } },
        reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
        attachments: {
          include: {
            uploader: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!submittal) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Submittal not found" },
      });
    }

    return reply.send({ success: true, data: submittal });
  });

  // Create submittal
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = createSubmittalSchema.parse(request.body);

    // Verify project access
    const project = await fastify.prisma.project.findFirst({
      where: { id: body.projectId, tenantId },
    });

    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    // Auto-generate submittal number (e.g. SUB-001)
    const count = await fastify.prisma.submittal.count({
      where: { projectId: body.projectId },
    });
    const submittalNumber = `SUB-${(count + 1).toString().padStart(3, "0")}`;

    const submittal = await fastify.prisma.submittal.create({
      data: {
        tenantId,
        projectId: body.projectId,
        submittalNumber,
        title: body.title,
        description: body.description,
        type: body.type,
        specSection: body.specSection,
        priority: body.priority,
        assignedToId: body.assignedToId,
        dueDate: body.dueDate,
        dateSubmitted: new Date(),
        createdBy: userId,
      },
      include: {
        assignedTo: { select: { id: true, name: true, avatarUrl: true } },
        creator: { select: { id: true, name: true, avatarUrl: true } },
        reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
        attachments: true,
      },
    });

    return reply.status(201).send({ success: true, data: submittal });
  });

  // Update submittal
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    const body = updateSubmittalSchema.parse(request.body);

    const existing = await fastify.prisma.submittal.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Submittal not found" },
      });
    }

    // Build update payload — only include fields explicitly provided
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateData: Record<string, any> = {};
    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.type !== undefined) updateData.type = body.type;
    if (body.specSection !== undefined) updateData.specSection = body.specSection;
    if (body.status !== undefined) updateData.status = body.status;
    if (body.priority !== undefined) updateData.priority = body.priority;
    if (body.assignedToId !== undefined) updateData.assignedToId = body.assignedToId;
    if (body.ballInCourt !== undefined) updateData.ballInCourt = body.ballInCourt;
    if (body.dueDate !== undefined) updateData.dueDate = body.dueDate;
    if (body.officialResponse !== undefined) updateData.officialResponse = body.officialResponse;

    // Auto-set review metadata when status transitions to a terminal state
    if (body.status && body.status !== existing.status) {
      const reviewStatuses = ["approved", "approved_as_noted", "rejected", "revise_and_resubmit", "closed"];
      if (reviewStatuses.includes(body.status)) {
        updateData.dateReviewed = new Date();
        updateData.reviewedById = userId;
      }
      if (body.status === "closed") {
        updateData.dateClosed = new Date();
      }
    }

    const updated = await fastify.prisma.submittal.update({
      where: { id },
      data: updateData,
      include: {
        assignedTo: { select: { id: true, name: true, avatarUrl: true } },
        creator: { select: { id: true, name: true, avatarUrl: true } },
        reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
        attachments: true,
      },
    });

    return reply.send({ success: true, data: updated });
  });

  // Delete submittal
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const target = await fastify.prisma.submittal.findFirst({
      where: { id, tenantId },
    });

    if (!target) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Submittal not found" },
      });
    }

    await fastify.prisma.submittal.delete({
      where: { id },
    });

    return reply.status(204).send();
  });
};
