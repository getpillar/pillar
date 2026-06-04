import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";
import { TOOL_BOX_TALK_TEMPLATES } from "./tool-box-talk-templates.js";

const topicEnum = z.enum([
  "fall_protection",
  "scaffolding",
  "trenching",
  "electrical_safety",
  "ppe",
  "heat_illness",
  "cold_stress",
  "crane_safety",
  "confined_space",
  "fire_prevention",
  "housekeeping",
  "ladder_safety",
  "hand_tool_safety",
  "power_tool_safety",
  "hazard_communication",
  "lockout_tagout",
  "silica_exposure",
  "noise_exposure",
  "back_injury_prevention",
  "struck_by_hazards",
  "caught_in_between",
  "custom",
]);

const createTalkSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1),
  topic: topicEnum,
  content: z.string().min(1),
  durationMins: z.number().int().min(1).max(120).optional(),
  scheduledDate: z.string(),
  scheduledTime: z.string().optional(),
  location: z.string().optional(),
  conductedBy: z.string().uuid().optional(),
  conductorName: z.string().optional(),
  notes: z.string().optional(),
});

const updateTalkSchema = createTalkSchema.partial().omit({ projectId: true });

const addAttendeeSchema = z.object({
  workerId: z.string().uuid().optional(),
  attendeeName: z.string().min(1),
  company: z.string().optional(),
  trade: z.string().optional(),
  signatureData: z.string().optional(),
  acknowledged: z.boolean().optional(),
});

const bulkAttendeeSchema = z.object({
  attendees: z.array(addAttendeeSchema).min(1).max(200),
});

/**
 * Generates the next sequential talk number for a project.
 */
async function getNextTalkNumber(
  prisma: typeof import("@buildtrack/database").prisma,
  projectId: string,
): Promise<string> {
  const lastTalk = await prisma.toolBoxTalk.findFirst({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    select: { talkNumber: true },
  });

  if (!lastTalk) return "TBT-001";

  const lastNum = parseInt(lastTalk.talkNumber.replace("TBT-", ""), 10);
  return `TBT-${String(lastNum + 1).padStart(3, "0")}`;
}

export const toolBoxTalkRoutes: FastifyPluginAsync = async (fastify) => {
  // List pre-loaded talk templates
  fastify.get("/templates", async (_request, reply) => {
    return reply.send({ success: true, data: TOOL_BOX_TALK_TEMPLATES });
  });

  // List talks for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { status, topic } = request.query as Record<string, string>;

    const where: Record<string, unknown> = {
      projectId,
      tenantId,
      isTemplate: false,
    };
    if (status) where.status = status;
    if (topic) where.topic = topic;

    const talks = await fastify.prisma.toolBoxTalk.findMany({
      where,
      include: {
        _count: { select: { attendees: true } },
      },
      orderBy: { scheduledDate: "desc" },
    });

    const enriched = talks.map((talk) => ({
      ...talk,
      attendeeCount: talk._count.attendees,
      _count: undefined,
    }));

    return reply.send({ success: true, data: enriched });
  });

  // Get single talk with attendees
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const talk = await fastify.prisma.toolBoxTalk.findFirst({
      where: { id, tenantId },
      include: {
        project: { select: { id: true, name: true } },
        attendees: {
          orderBy: { signedInAt: "asc" },
        },
      },
    });

    if (!talk) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    return reply.send({
      success: true,
      data: { ...talk, attendeeCount: talk.attendees.length },
    });
  });

  // Create/schedule a new talk
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createTalkSchema.parse(request.body);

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

    const talkNumber = await getNextTalkNumber(fastify.prisma, body.projectId);

    const talk = await fastify.prisma.toolBoxTalk.create({
      data: {
        ...body,
        tenantId,
        talkNumber,
        createdBy: request.userId!,
        scheduledDate: new Date(body.scheduledDate),
      },
    });

    return reply.status(201).send({ success: true, data: talk });
  });

  // Create a talk from template
  fastify.post("/from-template/:templateTopic", async (request, reply) => {
    const tenantId = request.tenantId;
    const { templateTopic } = request.params as { templateTopic: string };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const template = TOOL_BOX_TALK_TEMPLATES.find(
      (t) => t.topic === templateTopic,
    );
    if (!template) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Template not found" },
      });
    }

    const { projectId, scheduledDate, scheduledTime, location } =
      request.body as {
        projectId: string;
        scheduledDate: string;
        scheduledTime?: string;
        location?: string;
      };

    if (!projectId || !scheduledDate) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "MISSING_FIELDS",
          message: "projectId and scheduledDate are required",
        },
      });
    }

    // Verify project access
    const project = await fastify.prisma.project.findFirst({
      where: { id: projectId, tenantId },
    });
    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    const talkNumber = await getNextTalkNumber(fastify.prisma, projectId);

    const talk = await fastify.prisma.toolBoxTalk.create({
      data: {
        tenantId,
        projectId,
        talkNumber,
        title: template.title,
        topic: template.topic,
        content: template.content,
        durationMins: template.durationMins,
        scheduledDate: new Date(scheduledDate),
        scheduledTime,
        location,
        createdBy: request.userId!,
      },
    });

    return reply.status(201).send({ success: true, data: talk });
  });

  // Update talk details
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateTalkSchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };
    if (body.scheduledDate)
      updateData.scheduledDate = new Date(body.scheduledDate);

    const result = await fastify.prisma.toolBoxTalk.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    const updated = await fastify.prisma.toolBoxTalk.findFirst({
      where: { id },
    });
    return reply.send({ success: true, data: updated });
  });

  // Start a talk
  fastify.post("/:id/start", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.toolBoxTalk.updateMany({
      where: { id, tenantId, status: "scheduled" },
      data: { status: "in_progress" },
    });

    if (result.count === 0) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Talk not found or not in scheduled status",
        },
      });
    }

    const updated = await fastify.prisma.toolBoxTalk.findFirst({
      where: { id },
    });
    return reply.send({ success: true, data: updated });
  });

  // Complete a talk
  fastify.post("/:id/complete", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.toolBoxTalk.updateMany({
      where: { id, tenantId, status: { in: ["scheduled", "in_progress"] } },
      data: {
        status: "completed",
        conductedAt: new Date(),
        conductedBy: request.userId,
      },
    });

    if (result.count === 0) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Talk not found or already completed/cancelled",
        },
      });
    }

    const updated = await fastify.prisma.toolBoxTalk.findFirst({
      where: { id },
      include: {
        _count: { select: { attendees: true } },
      },
    });
    return reply.send({
      success: true,
      data: { ...updated, attendeeCount: updated!._count.attendees },
    });
  });

  // Delete a talk
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.toolBoxTalk.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    return reply.status(204).send();
  });

  // Add attendee / sign-in
  fastify.post("/:id/attendees", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = addAttendeeSchema.parse(request.body);

    // Verify talk exists
    const talk = await fastify.prisma.toolBoxTalk.findFirst({
      where: { id, tenantId },
    });
    if (!talk) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    // Check for duplicate
    const existing = await fastify.prisma.toolBoxTalkAttendee.findFirst({
      where: { toolBoxTalkId: id, attendeeName: body.attendeeName },
    });
    if (existing) {
      return reply.status(409).send({
        success: false,
        error: {
          code: "DUPLICATE",
          message: "Attendee already signed in",
        },
      });
    }

    const attendee = await fastify.prisma.toolBoxTalkAttendee.create({
      data: {
        ...body,
        toolBoxTalkId: id,
      },
    });

    return reply.status(201).send({ success: true, data: attendee });
  });

  // Bulk add attendees
  fastify.post("/:id/attendees/bulk", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { attendees } = bulkAttendeeSchema.parse(request.body);

    // Verify talk exists
    const talk = await fastify.prisma.toolBoxTalk.findFirst({
      where: { id, tenantId },
    });
    if (!talk) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool-box talk not found" },
      });
    }

    const created = await fastify.prisma.toolBoxTalkAttendee.createMany({
      data: attendees.map((a) => ({
        ...a,
        toolBoxTalkId: id,
      })),
      skipDuplicates: true,
    });

    return reply
      .status(201)
      .send({ success: true, data: { count: created.count } });
  });

  // Remove attendee
  fastify.delete("/:id/attendees/:attendeeId", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const { attendeeId } = z
      .object({ attendeeId: z.string().uuid() })
      .parse(request.params);

    const result = await fastify.prisma.toolBoxTalkAttendee.deleteMany({
      where: { id: attendeeId, toolBoxTalkId: id },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Attendee not found" },
      });
    }

    return reply.status(204).send();
  });
};
