import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";

// Validation schemas
const attendeeSchema = z.object({
  name: z.string(),
  company: z.string().optional(),
  role: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  isPresent: z.boolean().default(true),
});

const createMeetingSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1),
  meetingType: z.enum([
    "oac",
    "progress",
    "safety",
    "preconstruction",
    "coordination",
    "other",
  ]),
  date: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "Invalid date string",
  }),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  location: z.string().optional(),
  attendees: z.array(attendeeSchema).optional(),
  agenda: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(["draft", "published", "approved"]).default("draft"),
});

const updateMeetingSchema = createMeetingSchema
  .partial()
  .omit({ projectId: true });

const createActionItemSchema = z.object({
  description: z.string().min(1),
  assignedTo: z.string().uuid().optional(),
  assigneeName: z.string().optional(),
  dueDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "Invalid date string",
    })
    .optional(),
  status: z
    .enum(["open", "in_progress", "completed", "cancelled"])
    .default("open"),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  notes: z.string().optional(),
});

const updateActionItemSchema = createActionItemSchema.partial();

const meetingActionIdParamSchema = z.object({
  id: z.string().uuid(),
  actionId: z.string().uuid(),
});

export const meetingMinutesRoutes: FastifyPluginAsync = async (fastify) => {
  // List meetings for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const meetings = await fastify.prisma.meetingMinutes.findMany({
      where: { projectId, tenantId },
      include: {
        creator: { select: { id: true, name: true, avatarUrl: true } },
        _count: {
          select: { actionItems: true },
        },
        actionItems: {
          where: { status: { notIn: ["completed", "cancelled"] } },
          select: { id: true }, // We just need the count of open action items roughly, or fetch all to count on frontend
        },
      },
      orderBy: { date: "desc" },
    });

    return reply.send({ success: true, data: meetings });
  });

  // Get single meeting
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const meeting = await fastify.prisma.meetingMinutes.findFirst({
      where: { id, tenantId },
      include: {
        project: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true, avatarUrl: true } },
        actionItems: {
          include: {
            assignee: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!meeting) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Meeting not found" },
      });
    }

    return reply.send({ success: true, data: meeting });
  });

  // Create meeting
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createMeetingSchema.parse(request.body);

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

    // Generate meetingNumber safely in a transaction
    const meeting = await fastify.prisma.$transaction(async (tx) => {
      // Find the count of existing meetings for this project to determine the next number
      const count = await tx.meetingMinutes.count({
        where: { projectId: body.projectId, tenantId },
      });
      
      const nextNumber = count + 1;
      const meetingNumber = `MTG-${nextNumber.toString().padStart(3, "0")}`;

      // Attendees is stored as JSON
      const attendeesInput = body.attendees
        ? JSON.stringify(body.attendees)
        : null;

      return tx.meetingMinutes.create({
        data: {
          projectId: body.projectId,
          tenantId,
          meetingNumber,
          title: body.title,
          meetingType: body.meetingType,
          date: new Date(body.date),
          startTime: body.startTime,
          endTime: body.endTime,
          location: body.location,
          attendees: attendeesInput ? JSON.parse(attendeesInput) : null,
          agenda: body.agenda,
          notes: body.notes,
          status: body.status,
          createdBy: userId,
        },
        include: {
          creator: { select: { id: true, name: true } },
          actionItems: true,
        },
      });
    });

    return reply.status(201).send({ success: true, data: meeting });
  });

  // Update meeting
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateMeetingSchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };
    if (body.date) updateData.date = new Date(body.date);
    if (body.attendees) updateData.attendees = JSON.parse(JSON.stringify(body.attendees));

    const result = await fastify.prisma.meetingMinutes.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Meeting not found" },
      });
    }

    const updated = await fastify.prisma.meetingMinutes.findFirst({
      where: { id, tenantId },
      include: {
        creator: { select: { id: true, name: true } },
        actionItems: {
          include: {
            assignee: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    return reply.send({ success: true, data: updated });
  });

  // Delete meeting
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.meetingMinutes.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Meeting not found" },
      });
    }

    return reply.status(204).send();
  });

  // Publish meeting (change status from draft to published)
  fastify.post("/:id/publish", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.meetingMinutes.updateMany({
      where: { id, tenantId, status: "draft" },
      data: { status: "published" },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Meeting not found or already published",
        },
      });
    }

    const updated = await fastify.prisma.meetingMinutes.findFirst({
      where: { id, tenantId },
    });
    return reply.send({ success: true, data: updated });
  });

  // ==========================================
  // ACTION ITEMS
  // ==========================================

  // Create action item
  fastify.post("/:id/actions", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = createActionItemSchema.parse(request.body);

    // Verify meeting exists and belongs to tenant
    const meeting = await fastify.prisma.meetingMinutes.findFirst({
      where: { id, tenantId },
    });

    if (!meeting) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Meeting not found" },
      });
    }

    const actionItem = await fastify.prisma.meetingActionItem.create({
      data: {
        ...body,
        meetingId: id,
        dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
        completedAt: body.status === "completed" ? new Date() : undefined,
      },
      include: {
        assignee: { select: { id: true, name: true } },
      },
    });

    return reply.status(201).send({ success: true, data: actionItem });
  });

  // Update action item
  fastify.patch("/:id/actions/:actionId", async (request, reply) => {
    const { id, actionId } = meetingActionIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateActionItemSchema.parse(request.body);

    // Verify meeting exists and belongs to tenant
    const meeting = await fastify.prisma.meetingMinutes.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });

    if (!meeting) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Meeting not found" },
      });
    }

    const updateData: Record<string, unknown> = { ...body };
    if (body.dueDate) updateData.dueDate = new Date(body.dueDate);
    
    // Automatically set completedAt if status changes to completed
    if (body.status === "completed") {
      updateData.completedAt = new Date();
    } else if (body.status) {
      updateData.completedAt = null;
    }

    try {
      const updated = await fastify.prisma.meetingActionItem.update({
        where: { id: actionId, meetingId: id },
        data: updateData,
        include: {
          assignee: { select: { id: true, name: true } },
        },
      });
      return reply.send({ success: true, data: updated });
    } catch (e) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Action item not found" },
      });
    }
  });

  // Delete action item
  fastify.delete("/:id/actions/:actionId", async (request, reply) => {
    const { id, actionId } = meetingActionIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    // Verify meeting exists and belongs to tenant
    const meeting = await fastify.prisma.meetingMinutes.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });

    if (!meeting) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Meeting not found" },
      });
    }

    try {
      await fastify.prisma.meetingActionItem.delete({
        where: { id: actionId, meetingId: id },
      });
      return reply.status(204).send();
    } catch (e) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Action item not found" },
      });
    }
  });
};
